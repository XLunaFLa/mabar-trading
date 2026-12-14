import { Candle } from "../types/trading";

export function toHeikinAshi(candles: Candle[]): Candle[] {
  if (candles.length === 0) return [];
  const res: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = i === 0 ? (c.open + c.close) / 2 : (res[i - 1].open + res[i - 1].close) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    res.push({
      time: c.time,
      open: Number(haOpen.toFixed(2)),
      high: Number(haHigh.toFixed(2)),
      low: Number(haLow.toFixed(2)),
      close: Number(haClose.toFixed(2)),
    });
  }
  return res;
}

export function toRenko(candles: Candle[]): Candle[] {
  if (candles.length === 0) return [];
  const avgRange =
    candles.reduce((acc, c) => acc + (c.high - c.low), 0) / candles.length;
  const brick = Math.max(0.5, Number((avgRange * 0.85).toFixed(2)));
  const res: Candle[] = [];
  let base = candles[0].close;
  let lastTime = 0;

  for (const c of candles) {
    let diff = c.close - base;
    if (Math.abs(diff) >= brick) {
      const dir = diff > 0 ? 1 : -1;
      const open = base;
      const close = Number((base + dir * brick).toFixed(2));
      const t = c.time > lastTime ? c.time : lastTime + 1;
      lastTime = t;
      res.push({
        time: t,
        open,
        high: Math.max(open, close),
        low: Math.min(open, close),
        close,
      });
      base = close;
    }
  }
  return res.length > 0 ? res : candles;
}

export function toLineBreak(candles: Candle[], lines = 3): Candle[] {
  if (candles.length === 0) return [];
  const res: Candle[] = [candles[0]];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const recent = res.slice(-lines);
    const maxH = Math.max(...recent.map((r) => Math.max(r.open, r.close)));
    const minL = Math.min(...recent.map((r) => Math.min(r.open, r.close)));
    const prev = res[res.length - 1];
    if (c.close > maxH) {
      res.push({
        time: c.time,
        open: prev.close,
        high: c.close,
        low: prev.close,
        close: c.close,
      });
    } else if (c.close < minL) {
      res.push({
        time: c.time,
        open: prev.close,
        high: prev.close,
        low: c.close,
        close: c.close,
      });
    }
  }
  return res;
}

export function toKagi(candles: Candle[]): { time: number; value: number }[] {
  if (candles.length === 0) return [];
  const avgRange =
    candles.reduce((acc, c) => acc + (c.high - c.low), 0) / candles.length;
  const rev = Math.max(0.5, avgRange * 1.1);
  const pts: { time: number; value: number }[] = [{ time: candles[0].time, value: candles[0].close }];
  let dir = 0;
  let extreme = candles[0].close;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (dir === 0) {
      if (Math.abs(c.close - extreme) >= rev) {
        dir = c.close > extreme ? 1 : -1;
        extreme = c.close;
        pts.push({ time: c.time, value: extreme });
      }
    } else if (dir === 1) {
      if (c.close > extreme) {
        extreme = c.close;
        pts[pts.length - 1] = { time: c.time, value: extreme };
      } else if (extreme - c.close >= rev) {
        dir = -1;
        extreme = c.close;
        pts.push({ time: c.time, value: extreme });
      }
    } else {
      if (c.close < extreme) {
        extreme = c.close;
        pts[pts.length - 1] = { time: c.time, value: extreme };
      } else if (c.close - extreme >= rev) {
        dir = 1;
        extreme = c.close;
        pts.push({ time: c.time, value: extreme });
      }
    }
  }
  return pts;
}
