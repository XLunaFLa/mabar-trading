import React, { useEffect, useState } from "react";
import { formatIDR, formatPrice } from "../services/marketFeed";
import { calcRequiredMarginIdr, useTradingStore } from "../store/useTradingStore";
import { PendingOrderType } from "../types/trading";

export const RightOrderPanel: React.FC = () => {
  const {
    showOrderPanel,
    tick,
    account,
    freeMarginIdr,
    placeMarketOrder,
    placePendingOrder,
    pendingDraft,
    setPendingDraft,
  } = useTradingStore();

  const [mode, setMode] = useState<"MARKET" | "LIMIT" | "STOP">("MARKET");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [lot, setLot] = useState("0.10");
  const [entryPrice, setEntryPrice] = useState("");
  const [sl, setSl] = useState("");
  const [tp, setTp] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync entryPrice if user drags the pending line on the chart
  useEffect(() => {
    if (pendingDraft) {
      setEntryPrice(formatPrice(pendingDraft.triggerPrice));
    } else if (mode !== "MARKET") {
      setMode("MARKET");
    }
  }, [pendingDraft]);

  const syncPendingDraft = (
    nextMode: "MARKET" | "LIMIT" | "STOP",
    nextSide: "BUY" | "SELL",
    nextLot: number,
    nextPrice: number,
    nextSl: number | null,
    nextTp: number | null
  ) => {
    if (nextMode === "MARKET") {
      setPendingDraft(null);
      return;
    }
    const orderType: PendingOrderType =
      nextMode === "LIMIT"
        ? nextSide === "BUY"
          ? "BUY_LIMIT"
          : "SELL_LIMIT"
        : nextSide === "BUY"
          ? "BUY_STOP"
          : "SELL_STOP";
    setPendingDraft({
      orderType,
      side: nextSide,
      lot: nextLot,
      triggerPrice: Number(nextPrice.toFixed(2)),
      sl: nextSl,
      tp: nextTp,
    });
  };

  if (!showOrderPanel) return null;

  const lotNum = Math.max(0.01, Number(lot) || 0.01);
  const execPrice =
    mode === "MARKET"
      ? side === "BUY"
        ? tick.ask
        : tick.bid
      : Number(entryPrice) || tick.mid;

  const estMargin = calcRequiredMarginIdr(
    lotNum,
    execPrice,
    account.leverage,
    account.usd_idr_rate
  );

  const handleSubmit = async () => {
    setErrorMsg(null);
    const slVal = sl.trim() ? Number(sl) : null;
    const tpVal = tp.trim() ? Number(tp) : null;

    let err: string | null = null;
    if (mode === "MARKET") {
      err = await placeMarketOrder(side, lotNum, slVal, tpVal);
    } else {
      const orderType: PendingOrderType =
        mode === "LIMIT"
          ? side === "BUY"
            ? "BUY_LIMIT"
            : "SELL_LIMIT"
          : side === "BUY"
            ? "BUY_STOP"
            : "SELL_STOP";
      err = await placePendingOrder(orderType, lotNum, execPrice, slVal, tpVal);
    }
    if (err) setErrorMsg(err);
  };

  return (
    <aside className="w-72 bg-[#1e222d] border-l border-[#2a2e39] flex flex-col p-3 shrink-0 overflow-y-auto">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-bold tracking-wide text-white">ORDER TICKET · XAUUSD</span>
        <span className="text-[11px] text-[#787b86]">Spread {tick.spread.toFixed(2)}</span>
      </div>

      {/* Buy / Sell Tabs */}
      <div className="grid grid-cols-2 gap-1.5 mb-3">
        <button
          onClick={() => {
            setSide("SELL");
            if (mode !== "MARKET") {
              const p =
                mode === "LIMIT"
                  ? Number((tick.bid + 2.0).toFixed(2))
                  : Number((tick.bid - 2.0).toFixed(2));
              setEntryPrice(formatPrice(p));
              syncPendingDraft(
                mode,
                "SELL",
                lotNum,
                p,
                sl.trim() ? Number(sl) : null,
                tp.trim() ? Number(tp) : null
              );
            }
          }}
          className={`py-2 rounded text-xs font-bold cursor-pointer border transition-colors ${
            side === "SELL"
              ? "bg-[#f23645] text-white border-[#f23645]"
              : "bg-[#131722] text-[#f23645] border-[#2a2e39]"
          }`}
        >
          <div>SELL</div>
          <div className="font-mono text-[11px]">{formatPrice(tick.bid)}</div>
        </button>
        <button
          onClick={() => {
            setSide("BUY");
            if (mode !== "MARKET") {
              const p =
                mode === "LIMIT"
                  ? Number((tick.ask - 2.0).toFixed(2))
                  : Number((tick.ask + 2.0).toFixed(2));
              setEntryPrice(formatPrice(p));
              syncPendingDraft(
                mode,
                "BUY",
                lotNum,
                p,
                sl.trim() ? Number(sl) : null,
                tp.trim() ? Number(tp) : null
              );
            }
          }}
          className={`py-2 rounded text-xs font-bold cursor-pointer border transition-colors ${
            side === "BUY"
              ? "bg-[#2962ff] text-white border-[#2962ff]"
              : "bg-[#131722] text-[#2962ff] border-[#2a2e39]"
          }`}
        >
          <div>BUY</div>
          <div className="font-mono text-[11px]">{formatPrice(tick.ask)}</div>
        </button>
      </div>

      {/* Order Mode */}
      <div className="grid grid-cols-3 gap-1 bg-[#131722] p-1 rounded mb-3">
        {(["MARKET", "LIMIT", "STOP"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              if (m === "MARKET") {
                setPendingDraft(null);
                return;
              }
              const defaultP =
                m === "LIMIT"
                  ? side === "BUY"
                    ? Number((tick.ask - 2.0).toFixed(2))
                    : Number((tick.bid + 2.0).toFixed(2))
                  : side === "BUY"
                    ? Number((tick.ask + 2.0).toFixed(2))
                    : Number((tick.bid - 2.0).toFixed(2));
              setEntryPrice(formatPrice(defaultP));
              syncPendingDraft(
                m,
                side,
                lotNum,
                defaultP,
                sl.trim() ? Number(sl) : null,
                tp.trim() ? Number(tp) : null
              );
            }}
            className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
              mode === m ? "bg-[#2a2e39] text-white" : "text-[#787b86] hover:text-white"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Lot Input + Presets */}
      <label className="text-[11px] text-[#787b86] mb-1">Volume (Lot)</label>
      <input
        type="number"
        step="0.01"
        min="0.01"
        value={lot}
        onChange={(e) => setLot(e.target.value)}
        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#131722] border border-[#2a2e39] rounded text-white mb-1.5 focus:outline-none focus:border-[#2962ff]"
      />
      <div className="grid grid-cols-4 gap-1 mb-3">
        {["0.01", "0.05", "0.10", "0.50"].map((p) => (
          <button
            key={p}
            onClick={() => setLot(p)}
            className="py-1 text-[10px] font-mono bg-[#131722] border border-[#2a2e39] hover:border-[#2962ff] rounded text-[#d1d4dc] cursor-pointer"
          >
            {p}
          </button>
        ))}
      </div>

      {mode !== "MARKET" && (
        <>
          <label className="text-[11px] text-[#787b86] mb-1">Trigger Price</label>
          <input
            type="number"
            step="0.1"
            value={entryPrice}
            onChange={(e) => setEntryPrice(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#131722] border border-[#2a2e39] rounded text-white mb-3 focus:outline-none focus:border-[#2962ff]"
          />
        </>
      )}

      {/* SL & TP */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        <div>
          <label className="block text-[11px] text-[#787b86] mb-1">Stop Loss</label>
          <input
            type="number"
            step="0.1"
            placeholder="Opsional"
            value={sl}
            onChange={(e) => setSl(e.target.value)}
            className="w-full px-2 py-1.5 text-xs font-mono bg-[#131722] border border-[#2a2e39] rounded text-white focus:outline-none focus:border-[#f23645]"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#787b86] mb-1">Take Profit</label>
          <input
            type="number"
            step="0.1"
            placeholder="Opsional"
            value={tp}
            onChange={(e) => setTp(e.target.value)}
            className="w-full px-2 py-1.5 text-xs font-mono bg-[#131722] border border-[#2a2e39] rounded text-white focus:outline-none focus:border-[#089981]"
          />
        </div>
      </div>

      {/* Margin Summary */}
      <div className="p-2.5 rounded bg-[#131722] border border-[#2a2e39] text-[11px] space-y-1 mb-3">
        <div className="flex justify-between">
          <span className="text-[#787b86]">Est. Margin (1:100):</span>
          <span className="font-mono text-white">{formatIDR(estMargin)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#787b86]">Free Margin:</span>
          <span className="font-mono text-[#d1d4dc]">{formatIDR(freeMarginIdr)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#787b86]">Rate USD/IDR:</span>
          <span className="font-mono text-[#787b86]">
            {account.usd_idr_rate.toLocaleString("id-ID")}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-2 px-2 py-1.5 rounded bg-[#f23645]/15 border border-[#f23645]/40 text-[11px] text-[#f23645]">
          {errorMsg}
        </div>
      )}

      <button
        onClick={() => void handleSubmit()}
        className={`w-full py-2.5 rounded text-xs font-bold text-white cursor-pointer transition-opacity hover:opacity-90 ${
          side === "BUY" ? "bg-[#2962ff]" : "bg-[#f23645]"
        }`}
      >
        {mode === "MARKET" ? `${side} ${lotNum.toFixed(2)} LOT XAUUSD` : `PLACE ${side} ${mode}`}
      </button>
    </aside>
  );
};
