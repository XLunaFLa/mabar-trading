use chrono::Utc;
use rusqlite::{params, Connection, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Mutex;

pub struct DbState {
    pub conn: Mutex<Connection>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AccountInfo {
    pub id: i64,
    pub username: String,
    pub nickname: String,
    pub balance_idr: f64,
    pub initial_balance_idr: f64,
    pub leverage: i64,
    pub usd_idr_rate: f64,
    pub updated_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Position {
    pub id: String,
    pub symbol: String,
    pub side: String,
    pub lot: f64,
    pub open_price: f64,
    pub sl: Option<f64>,
    pub tp: Option<f64>,
    pub margin_idr: f64,
    pub opened_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PendingOrder {
    pub id: String,
    pub symbol: String,
    pub order_type: String,
    pub lot: f64,
    pub trigger_price: f64,
    pub sl: Option<f64>,
    pub tp: Option<f64>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TradeHistory {
    pub id: String,
    pub symbol: String,
    pub side: String,
    pub lot: f64,
    pub open_price: f64,
    pub close_price: f64,
    pub sl: Option<f64>,
    pub tp: Option<f64>,
    pub profit_idr: f64,
    pub opened_at: String,
    pub closed_at: String,
    pub close_reason: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WorkspaceState {
    pub drawings_json: String,
    pub indicators_json: String,
    pub timeframe: String,
    pub chart_type: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FullAccountState {
    pub account: AccountInfo,
    pub positions: Vec<Position>,
    pub pending_orders: Vec<PendingOrder>,
    pub history: Vec<TradeHistory>,
    pub workspace: WorkspaceState,
}

pub fn hash_password(username: &str, password: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(format!("mabar_salt_{}:{}", username.to_lowercase(), password));
    format!("{:x}", hasher.finalize())
}

pub fn init_db(db_path: PathBuf) -> Result<Connection> {
    let conn = Connection::open(db_path)?;
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            nickname TEXT NOT NULL,
            balance_idr REAL NOT NULL DEFAULT 10000000.0,
            initial_balance_idr REAL NOT NULL DEFAULT 10000000.0,
            leverage INTEGER NOT NULL DEFAULT 100,
            usd_idr_rate REAL NOT NULL DEFAULT 16200.0,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS user_workspace (
            user_id INTEGER PRIMARY KEY,
            drawings_json TEXT NOT NULL DEFAULT '[]',
            indicators_json TEXT NOT NULL DEFAULT '[\"EMA50\"]',
            timeframe TEXT NOT NULL DEFAULT '15m',
            chart_type TEXT NOT NULL DEFAULT 'candles'
        );
        CREATE TABLE IF NOT EXISTS positions (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL DEFAULT 1,
            symbol TEXT NOT NULL,
            side TEXT NOT NULL,
            lot REAL NOT NULL,
            open_price REAL NOT NULL,
            sl REAL,
            tp REAL,
            margin_idr REAL NOT NULL,
            opened_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pending_orders (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL DEFAULT 1,
            symbol TEXT NOT NULL,
            order_type TEXT NOT NULL,
            lot REAL NOT NULL,
            trigger_price REAL NOT NULL,
            sl REAL,
            tp REAL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS trade_history (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL DEFAULT 1,
            symbol TEXT NOT NULL,
            side TEXT NOT NULL,
            lot REAL NOT NULL,
            open_price REAL NOT NULL,
            close_price REAL NOT NULL,
            sl REAL,
            tp REAL,
            profit_idr REAL NOT NULL,
            opened_at TEXT NOT NULL,
            closed_at TEXT NOT NULL,
            close_reason TEXT NOT NULL
        );
        ",
    )?;

    // Safe migration for existing Phase 1 tables lacking user_id
    let _ = conn.execute("ALTER TABLE positions ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1", []);
    let _ = conn.execute("ALTER TABLE pending_orders ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1", []);
    let _ = conn.execute("ALTER TABLE trade_history ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1", []);

    // Create default demo user if users table is empty (username: demo, pass: 123456)
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0))?;
    if count == 0 {
        let now = Utc::now().to_rfc3339();
        let hash = hash_password("demo", "123456");
        conn.execute(
            "INSERT INTO users (id, username, password_hash, nickname, balance_idr, initial_balance_idr, leverage, usd_idr_rate, updated_at)
             VALUES (1, 'demo', ?1, 'Trader', 10000000.0, 10000000.0, 100, 16200.0, ?2)",
            params![hash, now],
        )?;
        conn.execute(
            "INSERT OR IGNORE INTO user_workspace (user_id) VALUES (1)",
            [],
        )?;
    }

    Ok(conn)
}

pub fn load_user_state(conn: &Connection, user_id: i64) -> Result<FullAccountState> {
    let account = conn.query_row(
        "SELECT id, username, nickname, balance_idr, initial_balance_idr, leverage, usd_idr_rate, updated_at FROM users WHERE id = ?1",
        params![user_id],
        |row| {
            Ok(AccountInfo {
                id: row.get(0)?,
                username: row.get(1)?,
                nickname: row.get(2)?,
                balance_idr: row.get(3)?,
                initial_balance_idr: row.get(4)?,
                leverage: row.get(5)?,
                usd_idr_rate: row.get(6)?,
                updated_at: row.get(7)?,
            })
        },
    )?;

    conn.execute(
        "INSERT OR IGNORE INTO user_workspace (user_id) VALUES (?1)",
        params![user_id],
    )?;

    let workspace = conn.query_row(
        "SELECT drawings_json, indicators_json, timeframe, chart_type FROM user_workspace WHERE user_id = ?1",
        params![user_id],
        |row| {
            Ok(WorkspaceState {
                drawings_json: row.get(0)?,
                indicators_json: row.get(1)?,
                timeframe: row.get(2)?,
                chart_type: row.get(3)?,
            })
        },
    )?;

    let mut stmt_pos = conn.prepare(
        "SELECT id, symbol, side, lot, open_price, sl, tp, margin_idr, opened_at FROM positions WHERE user_id = ?1 ORDER BY opened_at DESC",
    )?;
    let positions = stmt_pos
        .query_map(params![user_id], |row| {
            Ok(Position {
                id: row.get(0)?,
                symbol: row.get(1)?,
                side: row.get(2)?,
                lot: row.get(3)?,
                open_price: row.get(4)?,
                sl: row.get(5)?,
                tp: row.get(6)?,
                margin_idr: row.get(7)?,
                opened_at: row.get(8)?,
            })
        })?
        .collect::<Result<Vec<_>>>()?;

    let mut stmt_ord = conn.prepare(
        "SELECT id, symbol, order_type, lot, trigger_price, sl, tp, created_at FROM pending_orders WHERE user_id = ?1 ORDER BY created_at DESC",
    )?;
    let pending_orders = stmt_ord
        .query_map(params![user_id], |row| {
            Ok(PendingOrder {
                id: row.get(0)?,
                symbol: row.get(1)?,
                order_type: row.get(2)?,
                lot: row.get(3)?,
                trigger_price: row.get(4)?,
                sl: row.get(5)?,
                tp: row.get(6)?,
                created_at: row.get(7)?,
            })
        })?
        .collect::<Result<Vec<_>>>()?;

    let mut stmt_hist = conn.prepare(
        "SELECT id, symbol, side, lot, open_price, close_price, sl, tp, profit_idr, opened_at, closed_at, close_reason FROM trade_history WHERE user_id = ?1 ORDER BY closed_at DESC LIMIT 200",
    )?;
    let history = stmt_hist
        .query_map(params![user_id], |row| {
            Ok(TradeHistory {
                id: row.get(0)?,
                symbol: row.get(1)?,
                side: row.get(2)?,
                lot: row.get(3)?,
                open_price: row.get(4)?,
                close_price: row.get(5)?,
                sl: row.get(6)?,
                tp: row.get(7)?,
                profit_idr: row.get(8)?,
                opened_at: row.get(9)?,
                closed_at: row.get(10)?,
                close_reason: row.get(11)?,
            })
        })?
        .collect::<Result<Vec<_>>>()?;

    Ok(FullAccountState {
        account,
        positions,
        pending_orders,
        history,
        workspace,
    })
}
