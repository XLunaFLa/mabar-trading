mod db;

use chrono::Utc;
use db::{hash_password, init_db, load_user_state, DbState, FullAccountState, PendingOrder, Position, TradeHistory};
use rusqlite::params;
use std::fs;
use tauri::{Manager, State};

#[tauri::command]
fn register_user(
    state: State<'_, DbState>,
    username: String,
    password: String,
    nickname: String,
) -> Result<FullAccountState, String> {
    let uname = username.trim().to_lowercase();
    let nick = nickname.trim();
    if uname.len() < 3 {
        return Err("Username minimal 3 karakter".to_string());
    }
    if password.len() < 4 {
        return Err("Password minimal 4 karakter".to_string());
    }
    if nick.is_empty() {
        return Err("Nickname tidak boleh kosong".to_string());
    }

    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM users WHERE username = ?1",
            params![uname],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Err("Username sudah terdaftar".to_string());
    }

    let now = Utc::now().to_rfc3339();
    let hash = hash_password(&uname, &password);
    conn.execute(
        "INSERT INTO users (username, password_hash, nickname, balance_idr, initial_balance_idr, leverage, usd_idr_rate, updated_at)
         VALUES (?1, ?2, ?3, 10000000.0, 10000000.0, 100, 16200.0, ?4)",
        params![uname, hash, nick, now],
    )
    .map_err(|e| e.to_string())?;
    let user_id = conn.last_insert_rowid();
    conn.execute(
        "INSERT INTO user_workspace (user_id) VALUES (?1)",
        params![user_id],
    )
    .map_err(|e| e.to_string())?;

    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn login_user(
    state: State<'_, DbState>,
    username: String,
    password: String,
) -> Result<FullAccountState, String> {
    let uname = username.trim().to_lowercase();
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let row: Result<(i64, String), _> = conn.query_row(
        "SELECT id, password_hash FROM users WHERE username = ?1",
        params![uname],
        |r| Ok((r.get(0)?, r.get(1)?)),
    );

    let (user_id, stored_hash) = row.map_err(|_| "Username tidak ditemukan".to_string())?;
    let input_hash = hash_password(&uname, &password);
    if stored_hash != input_hash {
        return Err("Password salah".to_string());
    }

    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_workspace_state(
    state: State<'_, DbState>,
    user_id: i64,
    drawings_json: String,
    indicators_json: String,
    timeframe: String,
    chart_type: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO user_workspace (user_id, drawings_json, indicators_json, timeframe, chart_type)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(user_id) DO UPDATE SET
           drawings_json = excluded.drawings_json,
           indicators_json = excluded.indicators_json,
           timeframe = excluded.timeframe,
           chart_type = excluded.chart_type",
        params![user_id, drawings_json, indicators_json, timeframe, chart_type],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn update_nickname(
    state: State<'_, DbState>,
    user_id: i64,
    nickname: String,
) -> Result<FullAccountState, String> {
    let trimmed = nickname.trim();
    if trimmed.is_empty() {
        return Err("Nickname cannot be empty".to_string());
    }
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE users SET nickname = ?1, updated_at = ?2 WHERE id = ?3",
        params![trimmed, now, user_id],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn reset_demo_balance(
    state: State<'_, DbState>,
    user_id: i64,
    balance_idr: f64,
) -> Result<FullAccountState, String> {
    if balance_idr < 100_000.0 || balance_idr > 10_000_000_000.0 {
        return Err("Saldo reset harus antara Rp 100.000 dan Rp 10.000.000.000".to_string());
    }
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    conn.execute("DELETE FROM positions WHERE user_id = ?1", params![user_id])
        .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM pending_orders WHERE user_id = ?1", params![user_id])
        .map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE users SET balance_idr = ?1, initial_balance_idr = ?1, updated_at = ?2 WHERE id = ?3",
        params![balance_idr, now, user_id],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn insert_position(
    state: State<'_, DbState>,
    user_id: i64,
    position: Position,
) -> Result<FullAccountState, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO positions (id, user_id, symbol, side, lot, open_price, sl, tp, margin_idr, opened_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            position.id,
            user_id,
            position.symbol,
            position.side,
            position.lot,
            position.open_price,
            position.sl,
            position.tp,
            position.margin_idr,
            position.opened_at
        ],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn modify_position(
    state: State<'_, DbState>,
    user_id: i64,
    id: String,
    sl: Option<f64>,
    tp: Option<f64>,
) -> Result<FullAccountState, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE positions SET sl = ?1, tp = ?2 WHERE id = ?3 AND user_id = ?4",
        params![sl, tp, id, user_id],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn close_position_record(
    state: State<'_, DbState>,
    user_id: i64,
    id: String,
    history_entry: TradeHistory,
    new_balance_idr: f64,
) -> Result<FullAccountState, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "DELETE FROM positions WHERE id = ?1 AND user_id = ?2",
        params![id, user_id],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO trade_history (id, user_id, symbol, side, lot, open_price, close_price, sl, tp, profit_idr, opened_at, closed_at, close_reason)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            history_entry.id,
            user_id,
            history_entry.symbol,
            history_entry.side,
            history_entry.lot,
            history_entry.open_price,
            history_entry.close_price,
            history_entry.sl,
            history_entry.tp,
            history_entry.profit_idr,
            history_entry.opened_at,
            history_entry.closed_at,
            history_entry.close_reason
        ],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE users SET balance_idr = ?1, updated_at = ?2 WHERE id = ?3",
        params![new_balance_idr, now, user_id],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn insert_pending_order(
    state: State<'_, DbState>,
    user_id: i64,
    order: PendingOrder,
) -> Result<FullAccountState, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO pending_orders (id, user_id, symbol, order_type, lot, trigger_price, sl, tp, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            order.id,
            user_id,
            order.symbol,
            order.order_type,
            order.lot,
            order.trigger_price,
            order.sl,
            order.tp,
            order.created_at
        ],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn modify_pending_order(
    state: State<'_, DbState>,
    user_id: i64,
    id: String,
    sl: Option<f64>,
    tp: Option<f64>,
) -> Result<FullAccountState, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE pending_orders SET sl = ?1, tp = ?2 WHERE id = ?3 AND user_id = ?4",
        params![sl, tp, id, user_id],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_pending_order(
    state: State<'_, DbState>,
    user_id: i64,
    id: String,
) -> Result<FullAccountState, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "DELETE FROM pending_orders WHERE id = ?1 AND user_id = ?2",
        params![id, user_id],
    )
    .map_err(|e| e.to_string())?;
    load_user_state(&conn, user_id).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            fs::create_dir_all(&app_dir).expect("failed to create app data dir");
            let db_path = app_dir.join("mabar_trading.sqlite");
            let conn = init_db(db_path).expect("failed to initialize sqlite database");
            app.manage(DbState {
                conn: std::sync::Mutex::new(conn),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            register_user,
            login_user,
            save_workspace_state,
            update_nickname,
            reset_demo_balance,
            insert_position,
            modify_position,
            close_position_record,
            insert_pending_order,
            modify_pending_order,
            delete_pending_order
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
