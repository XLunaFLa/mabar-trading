import React from "react";
import { ChevronDown, ChevronUp, Maximize2, Mic, MicOff, X } from "lucide-react";
import { formatIDR, formatPrice } from "../services/marketFeed";
import { calcPositionPnlIdr, useTradingStore } from "../store/useTradingStore";
import { Candle } from "../types/trading";

const MiniSparkline: React.FC<{ candles: Candle[]; positive: boolean }> = ({
  candles,
  positive,
}) => {
  const slice = candles.slice(-32);
  if (slice.length < 2) {
    return <div className="w-full h-9 bg-[#131722]/60 rounded" />;
  }
  const min = Math.min(...slice.map((c) => c.low));
  const max = Math.max(...slice.map((c) => c.high));
  const range = Math.max(0.01, max - min);
  const w = 136;
  const h = 34;

  const pts = slice
    .map((c, idx) => {
      const x = (idx / (slice.length - 1)) * w;
      const y = h - ((c.close - min) / range) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} className="w-full h-9 bg-[#131722] rounded">
      <polyline
        fill="none"
        stroke={positive ? "#089981" : "#f23645"}
        strokeWidth="1.5"
        points={pts}
      />
    </svg>
  );
};

export const BottomPlayersBar: React.FC = () => {
  const {
    candles,
    tick,
    account,
    positions,
    pendingOrders,
    history,
    floatingPnlIdr,
    equityIdr,
    closePosition,
    closeAllPositions,
    cancelPendingOrder,
    showBottomDrawer,
    setShowBottomDrawer,
    bottomTab,
    setBottomTab,
    selectedOrderId,
    setSelectedOrderId,
    peers,
    focusedPlayerId,
    setFocusedPlayerId,
    timeframe,
    micOn,
  } = useTradingStore();

  return (
    <footer className="flex flex-col bg-[#1e222d] border-t border-[#2a2e39] shrink-0 z-20">
      {/* Collapsible Positions / Orders / History Drawer */}
      <div className="flex items-center justify-between px-3 h-8 border-b border-[#2a2e39] bg-[#1e222d]">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setBottomTab("positions");
              setShowBottomDrawer(true);
            }}
            className={`text-xs font-semibold cursor-pointer ${
              bottomTab === "positions" && showBottomDrawer
                ? "text-[#2962ff]"
                : "text-[#787b86] hover:text-white"
            }`}
          >
            Positions ({positions.length + pendingOrders.length})
          </button>
          <button
            onClick={() => {
              setBottomTab("orders");
              setShowBottomDrawer(true);
            }}
            className={`text-xs font-semibold cursor-pointer ${
              bottomTab === "orders" && showBottomDrawer
                ? "text-[#2962ff]"
                : "text-[#787b86] hover:text-white"
            }`}
          >
            Pending Orders ({pendingOrders.length})
          </button>
          <button
            onClick={() => {
              setBottomTab("history");
              setShowBottomDrawer(true);
            }}
            className={`text-xs font-semibold cursor-pointer ${
              bottomTab === "history" && showBottomDrawer
                ? "text-[#2962ff]"
                : "text-[#787b86] hover:text-white"
            }`}
          >
            History ({history.length})
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-[#787b86]">
            Floating PnL:{" "}
            <strong className={floatingPnlIdr >= 0 ? "text-[#089981]" : "text-[#f23645]"}>
              {formatIDR(floatingPnlIdr)}
            </strong>
          </span>
          {positions.length > 0 && (
            <button
              onClick={() => void closeAllPositions()}
              className="px-2 py-0.5 rounded bg-[#f23645]/20 hover:bg-[#f23645] text-[#f23645] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
              title="Tutup Semua Posisi Terbuka"
            >
              Close All ({positions.length})
            </button>
          )}
          <button
            onClick={() => setShowBottomDrawer(!showBottomDrawer)}
            className="text-[#787b86] hover:text-white cursor-pointer"
          >
            {showBottomDrawer ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {showBottomDrawer && (
        <div className="h-32 overflow-y-auto bg-[#131722] border-b border-[#2a2e39] px-3 py-1">
          {bottomTab === "positions" && (
            <table className="w-full text-left text-xs">
              <thead className="text-[#787b86] border-b border-[#2a2e39]">
                <tr>
                  <th className="py-1">Symbol</th>
                  <th>Side</th>
                  <th>Lot</th>
                  <th>Entry</th>
                  <th>Current</th>
                  <th>SL Limit / TP Limit</th>
                  <th>Margin</th>
                  <th>PnL (IDR)</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {positions.length === 0 && pendingOrders.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-4 text-center text-[#787b86]">
                      Belum ada posisi terbuka atau pending order.
                    </td>
                  </tr>
                ) : (
                  <>
                    {positions.map((pos) => {
                      const pnl = calcPositionPnlIdr(pos, tick, account.usd_idr_rate);
                      const curr = pos.side === "BUY" ? tick.bid : tick.ask;
                      const isSel = selectedOrderId === pos.id;
                      return (
                        <tr
                          key={pos.id}
                          onClick={() => setSelectedOrderId(isSel ? null : pos.id)}
                          className={`border-b border-[#1e222d] cursor-pointer transition-colors ${
                            isSel ? "bg-[#2962ff]/20" : "hover:bg-[#1e222d]/60"
                          }`}
                        >
                          <td className="py-1.5 font-semibold text-white">{pos.symbol}</td>
                          <td
                            className={
                              pos.side === "BUY" ? "text-[#2962ff] font-bold" : "text-[#f23645] font-bold"
                            }
                          >
                            {pos.side}
                          </td>
                          <td className="font-mono">{pos.lot.toFixed(2)}</td>
                          <td className="font-mono">{formatPrice(pos.open_price)}</td>
                          <td className="font-mono">{formatPrice(curr)}</td>
                          <td className="font-mono">
                            <span className="text-[#f23645]">{pos.sl ? formatPrice(pos.sl) : "-"}</span>
                            <span className="text-[#787b86] mx-1">/</span>
                            <span className="text-[#089981]">{pos.tp ? formatPrice(pos.tp) : "-"}</span>
                          </td>
                          <td className="font-mono">{formatIDR(pos.margin_idr)}</td>
                          <td
                            className={`font-mono font-bold ${
                              pnl >= 0 ? "text-[#089981]" : "text-[#f23645]"
                            }`}
                          >
                            {formatIDR(pnl)}
                          </td>
                          <td className="text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void closePosition(pos.id, "MANUAL");
                              }}
                              className="px-2 py-0.5 rounded bg-[#2a2e39] hover:bg-[#f23645] text-white text-[11px] cursor-pointer"
                            >
                              Close
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {pendingOrders.map((ord) => {
                      const isBuy = ord.order_type.startsWith("BUY");
                      const isSel = selectedOrderId === ord.id;
                      return (
                        <tr
                          key={ord.id}
                          onClick={() => setSelectedOrderId(isSel ? null : ord.id)}
                          className={`border-b border-[#1e222d] cursor-pointer transition-colors ${
                            isSel ? "bg-amber-500/15" : "hover:bg-[#1e222d]/60 opacity-90"
                          }`}
                        >
                          <td className="py-1.5 font-semibold text-white">
                            {ord.symbol}{" "}
                            <span className="ml-1 text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold">
                              PENDING
                            </span>
                          </td>
                          <td className={isBuy ? "text-[#2962ff] font-bold" : "text-[#f23645] font-bold"}>
                            {ord.order_type.replace("_", " ")}
                          </td>
                          <td className="font-mono">{ord.lot.toFixed(2)}</td>
                          <td className="font-mono text-amber-400">{formatPrice(ord.trigger_price)}</td>
                          <td className="font-mono">{formatPrice(isBuy ? tick.ask : tick.bid)}</td>
                          <td className="font-mono">
                            <span className="text-[#f23645]">{ord.sl ? formatPrice(ord.sl) : "-"}</span>
                            <span className="text-[#787b86] mx-1">/</span>
                            <span className="text-[#089981]">{ord.tp ? formatPrice(ord.tp) : "-"}</span>
                          </td>
                          <td className="font-mono text-[#787b86]">-</td>
                          <td className="font-mono text-amber-400">Menunggu Trigger</td>
                          <td className="text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void cancelPendingOrder(ord.id);
                              }}
                              className="px-2 py-0.5 rounded bg-[#2a2e39] hover:bg-[#f23645] text-white text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </>
                )}
              </tbody>
            </table>
          )}

          {bottomTab === "orders" && (
            <table className="w-full text-left text-xs">
              <thead className="text-[#787b86] border-b border-[#2a2e39]">
                <tr>
                  <th className="py-1">Symbol</th>
                  <th>Type</th>
                  <th>Lot</th>
                  <th>Trigger Price</th>
                  <th>SL Limit / TP Limit</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-[#787b86]">
                      Tidak ada pending order.
                    </td>
                  </tr>
                ) : (
                  pendingOrders.map((ord) => (
                    <tr key={ord.id} className="border-b border-[#1e222d]">
                      <td className="py-1.5 font-semibold text-white">{ord.symbol}</td>
                      <td className="text-amber-400 font-semibold">{ord.order_type}</td>
                      <td className="font-mono">{ord.lot.toFixed(2)}</td>
                      <td className="font-mono">{formatPrice(ord.trigger_price)}</td>
                      <td className="font-mono text-[#787b86]">
                        {ord.sl ? formatPrice(ord.sl) : "-"} / {ord.tp ? formatPrice(ord.tp) : "-"}
                      </td>
                      <td className="text-right">
                        <button
                          onClick={() => void cancelPendingOrder(ord.id)}
                          className="p-1 text-[#787b86] hover:text-[#f23645] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {bottomTab === "history" && (
            <table className="w-full text-left text-xs">
              <thead className="text-[#787b86] border-b border-[#2a2e39]">
                <tr>
                  <th className="py-1">Symbol</th>
                  <th>Side</th>
                  <th>Lot</th>
                  <th>Open → Close</th>
                  <th>Reason</th>
                  <th className="text-right">Profit (IDR)</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-[#787b86]">
                      Belum ada riwayat trading.
                    </td>
                  </tr>
                ) : (
                  history.map((h) => (
                    <tr key={h.id} className="border-b border-[#1e222d]">
                      <td className="py-1.5 font-semibold text-white">{h.symbol}</td>
                      <td className={h.side === "BUY" ? "text-[#2962ff]" : "text-[#f23645]"}>
                        {h.side}
                      </td>
                      <td className="font-mono">{h.lot.toFixed(2)}</td>
                      <td className="font-mono">
                        {formatPrice(h.open_price)} → {formatPrice(h.close_price)}
                      </td>
                      <td className="text-[#787b86]">{h.close_reason}</td>
                      <td
                        className={`text-right font-mono font-bold ${
                          h.profit_idr >= 0 ? "text-[#089981]" : "text-[#f23645]"
                        }`}
                      >
                        {formatIDR(h.profit_idr)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Mabar Live Mini-Charts Strip (Bar Bawah — Klik untuk Full Size di Chart Utama) */}
      <div className="h-28 px-3 py-1.5 bg-[#1e222d] flex items-center gap-2.5 overflow-x-auto">
        {/* Local Player Card */}
        <button
          onClick={() => setFocusedPlayerId("local")}
          className={`w-56 h-full rounded p-2 flex flex-col justify-between text-left shrink-0 cursor-pointer border transition-all ${
            focusedPlayerId === "local"
              ? "bg-[#131722] border-[#2962ff]"
              : "bg-[#131722]/70 border-[#2a2e39] hover:border-[#787b86]"
          }`}
        >
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-white truncate">
              {account.nickname} (Anda)
            </span>
            <span className="flex items-center gap-1 text-[#787b86]">
              {micOn ? (
                <Mic className="w-3 h-3 text-[#089981]" />
              ) : (
                <MicOff className="w-3 h-3 text-[#787b86]" />
              )}
              <span>{timeframe}</span>
            </span>
          </div>
          <MiniSparkline candles={candles} positive={floatingPnlIdr >= 0} />
          <div className="space-y-0.5 text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-[#787b86]">Balance:</span>
              <span className="font-mono font-semibold text-white">
                {formatIDR(equityIdr)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#787b86]">{positions.length} pos · PnL:</span>
              <span
                className={`font-mono font-bold ${
                  floatingPnlIdr >= 0 ? "text-[#089981]" : "text-[#f23645]"
                }`}
              >
                {floatingPnlIdr >= 0 ? "+" : ""}{formatIDR(floatingPnlIdr)}
              </span>
            </div>
          </div>
        </button>

        {/* Peer Players Cards */}
        {peers.length === 0 ? (
          <div className="text-xs text-[#787b86] px-3">
            Mode Solo · Klik <strong className="text-[#d1d4dc]">Mabar Room</strong> di bar atas
            untuk melihat live mini-chart, Balance, dan PnL teman di sini.
          </div>
        ) : (
          peers.map((peer) => {
            const focused = focusedPlayerId === peer.id;
            const livePeerPnl =
              peer.positions.length > 0
                ? peer.positions.reduce(
                    (acc, p) => acc + calcPositionPnlIdr(p, tick, account.usd_idr_rate),
                    0
                  )
                : peer.floatingPnlIdr;
            const livePeerEquity = peer.balanceIdr + livePeerPnl;
            return (
              <button
                key={peer.id}
                onClick={() => setFocusedPlayerId(peer.id)}
                className={`w-56 h-full rounded p-2 flex flex-col justify-between text-left shrink-0 cursor-pointer border transition-all group ${
                  focused
                    ? "bg-[#131722] border-[#2962ff]"
                    : "bg-[#131722]/70 border-[#2a2e39] hover:border-[#2962ff]/70"
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-white truncate max-w-[125px]">
                    {peer.nickname}
                  </span>
                  <span className="flex items-center gap-1 text-[#787b86]">
                    <Maximize2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-[#2962ff]" />
                    {peer.micOn ? (
                      <Mic className="w-3 h-3 text-[#089981]" />
                    ) : (
                      <MicOff className="w-3 h-3 text-[#787b86]" />
                    )}
                    <span>{peer.timeframe}</span>
                  </span>
                </div>
                <MiniSparkline candles={candles} positive={livePeerPnl >= 0} />
                <div className="space-y-0.5 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#787b86]">Balance:</span>
                    <span className="font-mono font-semibold text-white">
                      {formatIDR(livePeerEquity)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#787b86]">{peer.positions.length} pos · PnL:</span>
                    <span
                      className={`font-mono font-bold ${
                        livePeerPnl >= 0 ? "text-[#089981]" : "text-[#f23645]"
                      }`}
                    >
                      {livePeerPnl >= 0 ? "+" : ""}{formatIDR(livePeerPnl)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </footer>
  );
};
