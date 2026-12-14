export interface Env {
  ROOM_DO: DurableObjectNamespace;
}

interface PeerMeta {
  peerId: string;
  nickname: string;
}

export class MabarRoomDO implements DurableObject {
  private sessions = new Map<WebSocket, PeerMeta>();

  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const url = new URL(request.url);
    const peerId = url.searchParams.get("peerId") || crypto.randomUUID();
    const nickname = url.searchParams.get("nickname") || "Trader";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    server.accept();
    this.sessions.set(server, { peerId, nickname });

    // Send existing peers to the newly joined peer
    const existingPeers: PeerMeta[] = [];
    for (const [ws, meta] of this.sessions.entries()) {
      if (ws !== server) {
        existingPeers.push(meta);
        ws.send(
          JSON.stringify({
            type: "peer-joined",
            peerId,
            nickname,
          })
        );
      }
    }

    server.send(
      JSON.stringify({
        type: "room-peers",
        selfId: peerId,
        peers: existingPeers,
      })
    );

    server.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === "signal" && msg.targetId) {
          for (const [ws, meta] of this.sessions.entries()) {
            if (meta.peerId === msg.targetId) {
              ws.send(
                JSON.stringify({
                  type: "signal",
                  fromId: peerId,
                  signal: msg.signal,
                })
              );
              break;
            }
          }
        }
      } catch {
        // ignore invalid JSON
      }
    });

    const cleanup = () => {
      const removed = this.sessions.get(server);
      this.sessions.delete(server);
      if (removed) {
        for (const ws of this.sessions.keys()) {
          try {
            ws.send(
              JSON.stringify({
                type: "peer-left",
                peerId: removed.peerId,
              })
            );
          } catch {
            // ignore closed socket
          }
        }
      }
    };

    server.addEventListener("close", cleanup);
    server.addEventListener("error", cleanup);

    return new Response(null, { status: 101, webSocket: client });
  }
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const TF_MAP: Record<string, { binance: string; yahoo: string; range: string }> = {
  "1m": { binance: "1m", yahoo: "1m", range: "1d" },
  "5m": { binance: "5m", yahoo: "5m", range: "5d" },
  "15m": { binance: "15m", yahoo: "15m", range: "5d" },
  "30m": { binance: "30m", yahoo: "30m", range: "1mo" },
  "1h": { binance: "1h", yahoo: "60m", range: "1mo" },
  "4h": { binance: "4h", yahoo: "1h", range: "3mo" },
  "1d": { binance: "1d", yahoo: "1d", range: "1y" },
};

async function fetchLiveGoldCandles(tf: string) {
  const cfg = TF_MAP[tf] || TF_MAP["15m"];

  // 1. Try Binance PAXGUSDT (24/7 Spot Gold) from Cloudflare Edge
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=${cfg.binance}&limit=300`
    );
    if (res.ok) {
      const rows = (await res.json()) as any[];
      const candles = rows.map((r) => ({
        time: Math.floor(Number(r[0]) / 1000),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
      }));
      if (candles.length > 0) return { source: "binance-paxg", candles };
    }
  } catch {
    // fallback to Yahoo
  }

  // 2. Fallback: Yahoo Finance Gold Futures (GC=F)
  const yRes = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=${cfg.yahoo}&range=${cfg.range}`,
    { headers: { "User-Agent": "Mozilla/5.0" } }
  );
  if (!yRes.ok) {
    throw new Error(`Yahoo HTTP ${yRes.status}`);
  }
  const yJson = (await yRes.json()) as any;
  const result = yJson?.chart?.result?.[0];
  const timestamps: number[] = result?.timestamp || [];
  const quote = result?.indicators?.quote?.[0] || {};
  const candles = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    if (o != null && h != null && l != null && c != null) {
      candles.push({
        time: timestamps[i],
        open: Number(o.toFixed(2)),
        high: Number(h.toFixed(2)),
        low: Number(l.toFixed(2)),
        close: Number(c.toFixed(2)),
      });
    }
  }
  return { source: "yahoo-gcf", candles };
}

async function fetchLiveGoldTick() {
  try {
    const res = await fetch(
      "https://api.binance.com/api/v3/ticker/bookTicker?symbol=PAXGUSDT"
    );
    if (res.ok) {
      const d = (await res.json()) as any;
      const bid = Number(Number(d.bidPrice).toFixed(2));
      const ask = Number(Number(d.askPrice).toFixed(2));
      const mid = Number(((bid + ask) / 2).toFixed(2));
      return { source: "binance-paxg", bid, ask, mid, timestamp: Date.now() };
    }
  } catch {
    // fallback
  }

  const yRes = await fetch(
    "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1m&range=1d",
    { headers: { "User-Agent": "Mozilla/5.0" } }
  );
  const yJson = (await yRes.json()) as any;
  const meta = yJson?.chart?.result?.[0]?.meta;
  const mid = Number(Number(meta?.regularMarketPrice || 2650).toFixed(2));
  return {
    source: "yahoo-gcf",
    bid: Number((mid - 0.15).toFixed(2)),
    ask: Number((mid + 0.15).toFixed(2)),
    mid,
    timestamp: Date.now(),
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // Healthcheck
    if (url.pathname === "/" || url.pathname === "/health") {
      return new Response("Mabar Trading Signaling OK", { status: 200, headers: CORS_HEADERS });
    }

    // Live Gold Candles endpoint (consistent across all clients & restarts)
    if (url.pathname === "/market/candles") {
      const tf = url.searchParams.get("tf") || "15m";
      try {
        const data = await fetchLiveGoldCandles(tf);
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      } catch (e: any) {
        return new Response(JSON.stringify({ error: e?.message || "Market feed error" }), {
          status: 502,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }

    // Live Gold Tick endpoint
    if (url.pathname === "/market/tick") {
      try {
        const data = await fetchLiveGoldTick();
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      } catch (e: any) {
        return new Response(JSON.stringify({ error: e?.message || "Tick error" }), {
          status: 502,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }

    // Route: /room/<ROOM_CODE>?peerId=...&nickname=...
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9_-]{2,24})$/);
    if (!match) {
      return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
    }

    const roomCode = match[1].toUpperCase();
    const id = env.ROOM_DO.idFromName(roomCode);
    const stub = env.ROOM_DO.get(id);
    return stub.fetch(request);
  },
};
