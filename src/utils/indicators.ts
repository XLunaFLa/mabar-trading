import { Candle } from "../types/trading";

export interface LinePoint {
  time: number;
  value: number;
}

export function calcSMA(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  if (candles.length < period) return result;
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) result.push({ time: candles[i].time, value: sum / period });
  }
  return result;
}

export function calcEMAValues(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const out = new Array(values.length).fill(NaN);
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calcEMA(candles: Candle[], period: number): LinePoint[] {
  const vals = calcEMAValues(candles.map((c) => c.close), period);
  const out: LinePoint[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (!Number.isNaN(vals[i])) out.push({ time: candles[i].time, value: vals[i] });
  }
  return out;
}

export function calcWMA(candles: Candle[], period = 20): LinePoint[] {
  const out: LinePoint[] = [];
  if (candles.length < period) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += candles[i - period + 1 + j].close * (j + 1);
    }
    out.push({ time: candles[i].time, value: sum / denom });
  }
  return out;
}

export function calcDEMA(candles: Candle[], period = 20): LinePoint[] {
  const closes = candles.map((c) => c.close);
  const ema1 = calcEMAValues(closes, period);
  const valid1 = ema1.filter((v) => !Number.isNaN(v));
  const ema2 = calcEMAValues(valid1, period);
  const out: LinePoint[] = [];
  const offset = period - 1;
  for (let i = 0; i < ema2.length; i++) {
    if (!Number.isNaN(ema2[i])) {
      const cIdx = i + offset;
      if (candles[cIdx]) {
        out.push({ time: candles[cIdx].time, value: 2 * valid1[i] - ema2[i] });
      }
    }
  }
  return out;
}

export function calcTEMA(candles: Candle[], period = 20): LinePoint[] {
  const closes = candles.map((c) => c.close);
  const ema1 = calcEMAValues(closes, period);
  const v1 = ema1.filter((v) => !Number.isNaN(v));
  const ema2 = calcEMAValues(v1, period);
  const v2 = ema2.filter((v) => !Number.isNaN(v));
  const ema3 = calcEMAValues(v2, period);
  const out: LinePoint[] = [];
  const off = (period - 1) * 2;
  for (let i = 0; i < ema3.length; i++) {
    if (!Number.isNaN(ema3[i])) {
      const cIdx = i + off;
      if (candles[cIdx]) {
        out.push({
          time: candles[cIdx].time,
          value: 3 * v1[i + period - 1] - 3 * v2[i] + ema3[i],
        });
      }
    }
  }
  return out;
}

export function calcSMMA(candles: Candle[], period = 14): LinePoint[] {
  if (candles.length < period) return [];
  const out: LinePoint[] = [];
  let smma = candles.slice(0, period).reduce((a, c) => a + c.close, 0) / period;
  out.push({ time: candles[period - 1].time, value: smma });
  for (let i = period; i < candles.length; i++) {
    smma = (smma * (period - 1) + candles[i].close) / period;
    out.push({ time: candles[i].time, value: smma });
  }
  return out;
}

export function calcHMA(candles: Candle[], period = 16): LinePoint[] {
  const half = Math.max(2, Math.floor(period / 2));
  const sqrtP = Math.max(2, Math.floor(Math.sqrt(period)));
  const wHalf = calcWMA(candles, half);
  const wFull = calcWMA(candles, period);
  const mapFull = new Map(wFull.map((p) => [p.time, p.value]));
  const diffCandles: Candle[] = [];
  for (const p of wHalf) {
    const f = mapFull.get(p.time);
    if (f !== undefined) {
      const v = 2 * p.value - f;
      diffCandles.push({ time: p.time, open: v, high: v, low: v, close: v });
    }
  }
  return calcWMA(diffCandles, sqrtP);
}

export function calcKAMA(candles: Candle[], period = 10): LinePoint[] {
  if (candles.length <= period) return [];
  const out: LinePoint[] = [];
  let kama = candles[period].close;
  const fastSC = 2 / (2 + 1);
  const slowSC = 2 / (30 + 1);
  for (let i = period; i < candles.length; i++) {
    const change = Math.abs(candles[i].close - candles[i - period].close);
    let vol = 0;
    for (let j = i - period + 1; j <= i; j++) {
      vol += Math.abs(candles[j].close - candles[j - 1].close);
    }
    const er = vol === 0 ? 0 : change / vol;
    const sc = Math.pow(er * (fastSC - slowSC) + slowSC, 2);
    kama = kama + sc * (candles[i].close - kama);
    out.push({ time: candles[i].time, value: kama });
  }
  return out;
}

export function calcALMA(candles: Candle[], period = 9, offset = 0.85, sigma = 6): LinePoint[] {
  if (candles.length < period) return [];
  const m = offset * (period - 1);
  const s = period / sigma;
  const weights: number[] = [];
  let wSum = 0;
  for (let i = 0; i < period; i++) {
    const w = Math.exp(-Math.pow(i - m, 2) / (2 * s * s));
    weights.push(w);
    wSum += w;
  }
  const out: LinePoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += candles[i - period + 1 + j].close * weights[j];
    }
    out.push({ time: candles[i].time, value: sum / wSum });
  }
  return out;
}

export function calcLSMA(candles: Candle[], period = 25): LinePoint[] {
  if (candles.length < period) return [];
  const out: LinePoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let j = 0; j < period; j++) {
      const y = candles[i - period + 1 + j].close;
      sumX += j;
      sumY += y;
      sumXY += j * y;
      sumX2 += j * j;
    }
    const slope = (period * sumXY - sumX * sumY) / (period * sumX2 - sumX * sumX);
    const intercept = (sumY - slope * sumX) / period;
    out.push({ time: candles[i].time, value: intercept + slope * (period - 1) });
  }
  return out;
}

export function calcMcGinley(candles: Candle[], period = 14): LinePoint[] {
  if (candles.length === 0) return [];
  const out: LinePoint[] = [];
  let md = candles[0].close;
  for (const c of candles) {
    md = md + (c.close - md) / (period * Math.pow(c.close / Math.max(0.01, md), 4));
    out.push({ time: c.time, value: md });
  }
  return out;
}

export function calcBollinger(candles: Candle[], period = 20, mult = 2) {
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  const bbw: LinePoint[] = [];
  const pctB: LinePoint[] = [];
  if (candles.length < period) return { upper, middle, lower, bbw, pctB };

  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
    const mean = sum / period;
    let sqDiff = 0;
    for (let j = i - period + 1; j <= i; j++) sqDiff += Math.pow(candles[j].close - mean, 2);
    const std = Math.sqrt(sqDiff / period);
    const u = mean + mult * std;
    const l = mean - mult * std;
    const t = candles[i].time;
    middle.push({ time: t, value: mean });
    upper.push({ time: t, value: u });
    lower.push({ time: t, value: l });
    bbw.push({ time: t, value: mean === 0 ? 0 : ((u - l) / mean) * 100 });
    pctB.push({ time: t, value: u === l ? 0.5 : (candles[i].close - l) / (u - l) });
  }
  return { upper, middle, lower, bbw, pctB };
}

export function calcDonchian(candles: Candle[], period = 20) {
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  if (candles.length < period) return { upper, middle, lower };
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const t = candles[i].time;
    upper.push({ time: t, value: hi });
    lower.push({ time: t, value: lo });
    middle.push({ time: t, value: (hi + lo) / 2 });
  }
  return { upper, middle, lower };
}

export function calcKeltner(candles: Candle[], period = 20, mult = 2) {
  const ema = calcEMA(candles, period);
  const atr = calcATR(candles, period);
  const atrMap = new Map(atr.map((p) => [p.time, p.value]));
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  for (const p of ema) {
    const a = atrMap.get(p.time);
    if (a !== undefined) {
      middle.push(p);
      upper.push({ time: p.time, value: p.value + mult * a });
      lower.push({ time: p.time, value: p.value - mult * a });
    }
  }
  return { upper, middle, lower };
}

export function calcEnvelope(candles: Candle[], period = 20, pct = 0.005) {
  const sma = calcSMA(candles, period);
  return {
    upper: sma.map((p) => ({ time: p.time, value: p.value * (1 + pct) })),
    middle: sma,
    lower: sma.map((p) => ({ time: p.time, value: p.value * (1 - pct) })),
  };
}

export function calcSupertrend(candles: Candle[], period = 10, mult = 3): LinePoint[] {
  const atr = calcATR(candles, period);
  if (atr.length === 0) return [];
  const atrMap = new Map(atr.map((a) => [a.time, a.value]));
  const out: LinePoint[] = [];
  let upperBand = 0, lowerBand = 0, prevST = 0, trend = 1;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const a = atrMap.get(c.time);
    if (a === undefined) continue;
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + mult * a;
    const basicLower = hl2 - mult * a;
    upperBand = basicUpper < upperBand || candles[i - 1].close > upperBand ? basicUpper : upperBand;
    lowerBand = basicLower > lowerBand || candles[i - 1].close < lowerBand ? basicLower : lowerBand;
    if (prevST === upperBand) {
      trend = c.close <= upperBand ? -1 : 1;
    } else {
      trend = c.close >= lowerBand ? 1 : -1;
    }
    const st = trend === 1 ? lowerBand : upperBand;
    prevST = st;
    out.push({ time: c.time, value: st });
  }
  return out;
}

export function calcAlligator(candles: Candle[]) {
  return {
    jaw: calcSMMA(candles, 13),
    teeth: calcSMMA(candles, 8),
    lips: calcSMMA(candles, 5),
  };
}

export function calcVWAP(candles: Candle[]): LinePoint[] {
  let cumPV = 0, cumV = 0;
  return candles.map((c) => {
    const tp = (c.high + c.low + c.close) / 3;
    const v = Math.max(0.1, c.high - c.low);
    cumPV += tp * v;
    cumV += v;
    return { time: c.time, value: cumPV / cumV };
  });
}

export function calcTWAP(candles: Candle[]): LinePoint[] {
  let sum = 0;
  return candles.map((c, idx) => {
    sum += (c.open + c.high + c.low + c.close) / 4;
    return { time: c.time, value: sum / (idx + 1) };
  });
}

export function calcZigZag(candles: Candle[], deviationPct = 0.25): LinePoint[] {
  if (candles.length < 2) return [];
  const out: LinePoint[] = [{ time: candles[0].time, value: candles[0].close }];
  let dir = 0;
  let lastExtreme = candles[0].close;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const pctDiff = ((c.close - lastExtreme) / lastExtreme) * 100;
    if (dir >= 0 && c.high > lastExtreme) {
      lastExtreme = c.high;
      out[out.length - 1] = { time: c.time, value: lastExtreme };
      dir = 1;
    } else if (dir <= 0 && c.low < lastExtreme) {
      lastExtreme = c.low;
      out[out.length - 1] = { time: c.time, value: lastExtreme };
      dir = -1;
    } else if (Math.abs(pctDiff) >= deviationPct) {
      dir = pctDiff > 0 ? 1 : -1;
      lastExtreme = dir > 0 ? c.high : c.low;
      out.push({ time: c.time, value: lastExtreme });
    }
  }
  return out;
}

export function calcParabolicSAR(candles: Candle[], step = 0.02, maxStep = 0.2): LinePoint[] {
  if (candles.length < 3) return [];
  const result: LinePoint[] = [];
  let isUp = candles[1].close >= candles[0].close;
  let af = step;
  let ep = isUp ? candles[1].high : candles[1].low;
  let sar = isUp ? candles[0].low : candles[0].high;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    sar = sar + af * (ep - sar);
    if (isUp) {
      if (c.low < sar) {
        isUp = false;
        sar = ep;
        ep = c.low;
        af = step;
      } else if (c.high > ep) {
        ep = c.high;
        af = Math.min(maxStep, af + step);
      }
    } else {
      if (c.high > sar) {
        isUp = true;
        sar = ep;
        ep = c.high;
        af = step;
      } else if (c.low < ep) {
        ep = c.low;
        af = Math.min(maxStep, af + step);
      }
    }
    result.push({ time: c.time, value: sar });
  }
  return result;
}

export function calcIchimoku(candles: Candle[]) {
  const tenkan: LinePoint[] = [];
  const kijun: LinePoint[] = [];
  const spanA: LinePoint[] = [];
  const spanB: LinePoint[] = [];
  const midHL = (endIdx: number, len: number) => {
    let hi = -Infinity, lo = Infinity;
    for (let j = endIdx - len + 1; j <= endIdx; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    return (hi + lo) / 2;
  };
  for (let i = 0; i < candles.length; i++) {
    const t = candles[i].time;
    const t9 = i >= 8 ? midHL(i, 9) : null;
    const k26 = i >= 25 ? midHL(i, 26) : null;
    if (t9 !== null) tenkan.push({ time: t, value: t9 });
    if (k26 !== null) kijun.push({ time: t, value: k26 });
    if (t9 !== null && k26 !== null) spanA.push({ time: t, value: (t9 + k26) / 2 });
    if (i >= 51) spanB.push({ time: t, value: midHL(i, 52) });
  }
  return { tenkan, kijun, spanA, spanB };
}

export function calcRSI(candles: Candle[], period = 14): LinePoint[] {
  const result: LinePoint[] = [];
  if (candles.length <= period) return result;
  let gainSum = 0, lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const firstRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result.push({
    time: candles[period].time,
    value: avgLoss === 0 ? 100 : 100 - 100 / (1 + firstRs),
  });
  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    avgGain = (avgGain * (period - 1) + (diff >= 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? Math.abs(diff) : 0)) / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    result.push({
      time: candles[i].time,
      value: avgLoss === 0 ? 100 : 100 - 100 / (1 + rs),
    });
  }
  return result;
}

export function calcMACD(candles: Candle[], fast = 12, slow = 26, signalPeriod = 9) {
  const macd: LinePoint[] = [];
  const signal: LinePoint[] = [];
  const histogram: { time: number; value: number; color: string }[] = [];
  const emaFast = calcEMA(candles, fast);
  const emaSlow = calcEMA(candles, slow);
  if (emaFast.length === 0 || emaSlow.length === 0) return { macd, signal, histogram };
  const fastMap = new Map(emaFast.map((p) => [p.time, p.value]));
  for (const s of emaSlow) {
    const fVal = fastMap.get(s.time);
    if (fVal !== undefined) macd.push({ time: s.time, value: fVal - s.value });
  }
  if (macd.length >= signalPeriod) {
    const k = 2 / (signalPeriod + 1);
    let sig = macd.slice(0, signalPeriod).reduce((a, b) => a + b.value, 0) / signalPeriod;
    signal.push({ time: macd[signalPeriod - 1].time, value: sig });
    const firstH = macd[signalPeriod - 1].value - sig;
    histogram.push({ time: macd[signalPeriod - 1].time, value: firstH, color: firstH >= 0 ? "#089981" : "#f23645" });
    for (let i = signalPeriod; i < macd.length; i++) {
      sig = macd[i].value * k + sig * (1 - k);
      const h = macd[i].value - sig;
      signal.push({ time: macd[i].time, value: sig });
      histogram.push({ time: macd[i].time, value: h, color: h >= 0 ? "#089981" : "#f23645" });
    }
  }
  return { macd, signal, histogram };
}

export function calcStochastic(candles: Candle[], kPeriod = 14, dPeriod = 3) {
  const kLine: LinePoint[] = [];
  const dLine: LinePoint[] = [];
  if (candles.length < kPeriod) return { kLine, dLine };
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    const denom = hi - lo;
    kLine.push({ time: candles[i].time, value: denom === 0 ? 50 : ((candles[i].close - lo) / denom) * 100 });
  }
  for (let i = dPeriod - 1; i < kLine.length; i++) {
    const sum = kLine.slice(i - dPeriod + 1, i + 1).reduce((a, b) => a + b.value, 0);
    dLine.push({ time: kLine[i].time, value: sum / dPeriod });
  }
  return { kLine, dLine };
}

export function calcStochRSI(candles: Candle[], period = 14) {
  const rsi = calcRSI(candles, period);
  const rsiCandles: Candle[] = rsi.map((p) => ({ time: p.time, open: p.value, high: p.value, low: p.value, close: p.value }));
  return calcStochastic(rsiCandles, period, 3);
}

export function calcATR(candles: Candle[], period = 14): LinePoint[] {
  if (candles.length <= period) return [];
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  const result: LinePoint[] = [];
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push({ time: candles[period].time, value: atr });
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result.push({ time: candles[i + 1].time, value: atr });
  }
  return result;
}

export function calcCCI(candles: Candle[], period = 20): LinePoint[] {
  const result: LinePoint[] = [];
  if (candles.length < period) return result;
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3);
  for (let i = period - 1; i < candles.length; i++) {
    const slice = tp.slice(i - period + 1, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const md = slice.reduce((a, b) => a + Math.abs(b - mean), 0) / period;
    result.push({ time: candles[i].time, value: md === 0 ? 0 : (tp[i] - mean) / (0.015 * md) });
  }
  return result;
}

export function calcADX(candles: Candle[], period = 14) {
  const adx: LinePoint[] = [];
  const plusDI: LinePoint[] = [];
  const minusDI: LinePoint[] = [];
  if (candles.length <= period * 2) return { adx, plusDI, minusDI };

  const dxArr: { time: number; dx: number }[] = [];
  for (let i = period; i < candles.length; i++) {
    let trSum = 0, pdmSum = 0, ndmSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const h = candles[j].high, l = candles[j].low, pc = candles[j - 1].close;
      trSum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      const up = h - candles[j - 1].high;
      const dn = candles[j - 1].low - l;
      pdmSum += up > dn && up > 0 ? up : 0;
      ndmSum += dn > up && dn > 0 ? dn : 0;
    }
    const pdi = trSum === 0 ? 0 : (pdmSum / trSum) * 100;
    const ndi = trSum === 0 ? 0 : (ndmSum / trSum) * 100;
    plusDI.push({ time: candles[i].time, value: pdi });
    minusDI.push({ time: candles[i].time, value: ndi });
    const dx = pdi + ndi === 0 ? 0 : (Math.abs(pdi - ndi) / (pdi + ndi)) * 100;
    dxArr.push({ time: candles[i].time, dx });
  }
  for (let i = period - 1; i < dxArr.length; i++) {
    const avg = dxArr.slice(i - period + 1, i + 1).reduce((a, b) => a + b.dx, 0) / period;
    adx.push({ time: dxArr[i].time, value: avg });
  }
  return { adx, plusDI, minusDI };
}

export function calcAroon(candles: Candle[], period = 14) {
  const up: LinePoint[] = [];
  const down: LinePoint[] = [];
  const osc: LinePoint[] = [];
  if (candles.length <= period) return { up, down, osc };
  for (let i = period; i < candles.length; i++) {
    let hiIdx = 0, loIdx = 0, hi = -Infinity, lo = Infinity;
    for (let j = 0; j <= period; j++) {
      const c = candles[i - period + j];
      if (c.high >= hi) { hi = c.high; hiIdx = j; }
      if (c.low <= lo) { lo = c.low; loIdx = j; }
    }
    const aUp = (hiIdx / period) * 100;
    const aDn = (loIdx / period) * 100;
    up.push({ time: candles[i].time, value: aUp });
    down.push({ time: candles[i].time, value: aDn });
    osc.push({ time: candles[i].time, value: aUp - aDn });
  }
  return { up, down, osc };
}

export function calcAwesomeOscillator(candles: Candle[]) {
  const med = candles.map((c) => ({ ...c, close: (c.high + c.low) / 2 }));
  const sma5 = calcSMA(med, 5);
  const sma34 = calcSMA(med, 34);
  const map5 = new Map(sma5.map((p) => [p.time, p.value]));
  return sma34
    .map((p) => {
      const v5 = map5.get(p.time);
      if (v5 === undefined) return null;
      const val = v5 - p.value;
      return { time: p.time, value: val, color: val >= 0 ? "#089981" : "#f23645" };
    })
    .filter((x): x is { time: number; value: number; color: string } => x !== null);
}

export function calcMomentum(candles: Candle[], period = 10): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = period; i < candles.length; i++) {
    out.push({ time: candles[i].time, value: candles[i].close - candles[i - period].close });
  }
  return out;
}

export function calcROC(candles: Candle[], period = 9): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = period; i < candles.length; i++) {
    const prev = candles[i - period].close;
    out.push({ time: candles[i].time, value: prev === 0 ? 0 : ((candles[i].close - prev) / prev) * 100 });
  }
  return out;
}

export function calcWilliamsR(candles: Candle[], period = 14): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j].high > hi) hi = candles[j].high;
      if (candles[j].low < lo) lo = candles[j].low;
    }
    out.push({ time: candles[i].time, value: hi === lo ? -50 : ((hi - candles[i].close) / (hi - lo)) * -100 });
  }
  return out;
}

export function calcCMO(candles: Candle[], period = 9): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = period; i < candles.length; i++) {
    let up = 0, dn = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = candles[j].close - candles[j - 1].close;
      if (d > 0) up += d;
      else dn += Math.abs(d);
    }
    out.push({ time: candles[i].time, value: up + dn === 0 ? 0 : ((up - dn) / (up + dn)) * 100 });
  }
  return out;
}

export function calcChoppiness(candles: Candle[], period = 14): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = period; i < candles.length; i++) {
    let atrSum = 0, hi = -Infinity, lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      const c = candles[j], pc = candles[j - 1].close;
      atrSum += Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
      if (c.high > hi) hi = c.high;
      if (c.low < lo) lo = c.low;
    }
    const range = hi - lo;
    if (range > 0 && atrSum > 0) {
      out.push({ time: candles[i].time, value: (100 * Math.log10(atrSum / range)) / Math.log10(period) });
    }
  }
  return out;
}

export function calcVortex(candles: Candle[], period = 14) {
  const viPlus: LinePoint[] = [];
  const viMinus: LinePoint[] = [];
  for (let i = period; i < candles.length; i++) {
    let vmP = 0, vmM = 0, trSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const c = candles[j], p = candles[j - 1];
      vmP += Math.abs(c.high - p.low);
      vmM += Math.abs(c.low - p.high);
      trSum += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    }
    viPlus.push({ time: candles[i].time, value: trSum === 0 ? 1 : vmP / trSum });
    viMinus.push({ time: candles[i].time, value: trSum === 0 ? 1 : vmM / trSum });
  }
  return { viPlus, viMinus };
}

export function calcVolumeProxy(candles: Candle[]) {
  return candles.map((c) => ({
    time: c.time,
    value: Number(Math.max(0.1, (c.high - c.low) * 100).toFixed(1)),
    color: c.close >= c.open ? "rgba(8, 153, 129, 0.7)" : "rgba(242, 54, 69, 0.7)",
  }));
}

export function calcOBV(candles: Candle[]): LinePoint[] {
  let obv = 0;
  return candles.map((c, idx) => {
    const v = Math.max(1, (c.high - c.low) * 100);
    if (idx > 0) {
      if (c.close > candles[idx - 1].close) obv += v;
      else if (c.close < candles[idx - 1].close) obv -= v;
    }
    return { time: c.time, value: obv };
  });
}
