import { Candle, TickData, Timeframe } from "../types/trading";

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
};

const MARKET_API_BASE = "https://mabar-trading-signaling.polisicuy2.workers.dev";
const XAU_SPREAD = 0.3;

export function formatIDR(value: number): string {
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(Math.round(abs));
  return `${value < 0 ? "-" : ""}Rp ${formatted}`;
}

export function formatPrice(price: number): string {
  return price.toFixed(2);
}

// Deterministic PRNG seeded by Unix timestamp so offline candles are 100% consistent across restarts
function seededRand(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function generateDeterministicFallbackCandles(tf: Timeframe, count = 250): Candle[] {
  const step = TIMEFRAME_SECONDS[tf];
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = nowSec - (nowSec % step);
  const candles: Candle[] = [];

  const priceAtTime = (t: number) => {
    const wave = Math.sin(t / 18000) * 14 + Math.cos(t / 4500) * 6;
    const jitter = (seededRand(t) - 0.5) * 2.5;
    return Number((2650 + wave + jitter).toFixed(2));
  };

  for (let i = count - 1; i >= 0; i--) {
    const time = alignedEnd - i * step;
    const open = priceAtTime(time - step);
    const close = priceAtTime(time);
    const r1 = seededRand(time + 11) * 1.4;
    const r2 = seededRand(time + 29) * 1.4;
    const high = Number((Math.max(open, close) + r1).toFixed(2));
    const low = Number((Math.min(open, close) - r2).toFixed(2));
    candles.push({ time, open, high, low, close });
  }
  return candles;
}

type CandleHandler = (candles: Candle[], isLiveSource: boolean) => void;
type TickHandler = (tick: TickData, currentBarTime: number) => void;

export class XauUsdFeed {
  private pollTimer: number | null = null;
  private timeframe: Timeframe = "15m";
  private lastMid = 2650.0;
  private onCandles: CandleHandler;
  private onTick: TickHandler;
  private disposed = false;

  constructor(onCandles: CandleHandler, onTick: TickHandler) {
    this.onCandles = onCandles;
    this.onTick = onTick;
  }

  public start(tf: Timeframe) {
    this.timeframe = tf;
    this.stop();
    this.disposed = false;
    void this.loadFromCloudflare(tf);
  }

  public stop() {
    this.disposed = true;
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private emitTick(bid: number, ask: number, mid: number, tsMs: number) {
    this.lastMid = mid;
    const step = TIMEFRAME_SECONDS[this.timeframe];
    const sec = Math.floor(tsMs / 1000);
    const currentBarTime = sec - (sec % step);
    this.onTick(
      {
        symbol: "XAUUSD",
        bid,
        ask,
        mid,
        spread: Number(Math.max(0.05, ask - bid).toFixed(2)),
        timestamp: tsMs,
      },
      currentBarTime
    );
  }

  private async loadFromCloudflare(tf: Timeframe) {
    try {
      const res = await fetch(`${MARKET_API_BASE}/market/candles?tf=${encodeURIComponent(tf)}`);
      if (this.disposed) return;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = (await res.json()) as { candles: Candle[] };
      if (!data.candles || data.candles.length === 0) {
        throw new Error("Empty candles");
      }

      const step = TIMEFRAME_SECONDS[tf];
      const map = new Map<number, Candle>();
      for (const c of data.candles) {
        const t = c.time - (c.time % step);
        map.set(t, { ...c, time: t });
      }
      const sorted = Array.from(map.values()).sort((a, b) => a.time - b.time);

      this.lastMid = sorted[sorted.length - 1].close;
      this.onCandles(sorted, true);
      this.emitTick(
        Number((this.lastMid - XAU_SPREAD / 2).toFixed(2)),
        Number((this.lastMid + XAU_SPREAD / 2).toFixed(2)),
        this.lastMid,
        Date.now()
      );

      // Poll live tick from Cloudflare Edge every 1.2s
      this.pollTimer = window.setInterval(() => {
        if (this.disposed) return;
        void this.pollTick();
      }, 1200);
    } catch {
      if (!this.disposed) {
        this.startOfflineDeterministic(tf);
      }
    }
  }

  private async pollTick() {
    try {
      const res = await fetch(`${MARKET_API_BASE}/market/tick`);
      if (this.disposed || !res.ok) return;
      const d = (await res.json()) as { bid: number; ask: number; mid: number; timestamp: number };
      if (typeof d.mid === "number" && !Number.isNaN(d.mid)) {
        const bid = Number(d.bid.toFixed(2));
        const ask = Number(d.ask.toFixed(2));
        const mid = Number(d.mid.toFixed(2));
        this.emitTick(bid, ask, mid, d.timestamp || Date.now());
      }
    } catch {
      // ignore transient poll error
    }
  }

  private startOfflineDeterministic(tf: Timeframe) {
    if (this.disposed || this.pollTimer !== null) return;
    const candles = generateDeterministicFallbackCandles(tf, 250);
    this.lastMid = candles[candles.length - 1].close;
    this.onCandles(candles, false);

    this.pollTimer = window.setInterval(() => {
      if (this.disposed) return;
      const sec = Math.floor(Date.now() / 1000);
      const jitter = (seededRand(sec) - 0.5) * 0.4;
      const nextMid = Number((this.lastMid + jitter * 0.25).toFixed(2));
      this.emitTick(
        Number((nextMid - XAU_SPREAD / 2).toFixed(2)),
        Number((nextMid + XAU_SPREAD / 2).toFixed(2)),
        nextMid,
        Date.now()
      );
    }, 1000);
  }
}
