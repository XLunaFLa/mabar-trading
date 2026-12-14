import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart2,
  Camera,
  CameraOff,
  CandlestickChart,
  ChevronDown,
  LogOut,
  Mic,
  MicOff,
  RefreshCw,
  Search,
  TrendingUp,
  Users,
  Video,
  X,
} from "lucide-react";
import { formatIDR, formatPrice } from "../services/marketFeed";
import { calcPositionPnlIdr, useTradingStore } from "../store/useTradingStore";
import { ChartType, Timeframe } from "../types/trading";
import { INDICATOR_CATALOG, IndicatorTab } from "../utils/indicatorCatalog";

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];
const CHART_TYPE_GROUPS: {
  items: { id: ChartType; label: string; icon: React.ReactNode }[];
}[] = [
  {
    items: [
      { id: "bars", label: "Bars", icon: <BarChart2 className="w-4 h-4" /> },
      { id: "candles", label: "Candles", icon: <CandlestickChart className="w-4 h-4" /> },
      { id: "hollow", label: "Hollow candles", icon: <CandlestickChart className="w-4 h-4" /> },
      { id: "volume_candles", label: "Volume candles", icon: <CandlestickChart className="w-4 h-4" /> },
    ],
  },
  {
    items: [
      { id: "line", label: "Line", icon: <TrendingUp className="w-4 h-4" /> },
      { id: "line_markers", label: "Line with markers", icon: <TrendingUp className="w-4 h-4" /> },
      { id: "step_line", label: "Step line", icon: <TrendingUp className="w-4 h-4" /> },
    ],
  },
  {
    items: [
      { id: "area", label: "Area", icon: <Activity className="w-4 h-4" /> },
      { id: "hlc_area", label: "HLC area", icon: <Activity className="w-4 h-4" /> },
      { id: "baseline", label: "Baseline", icon: <Activity className="w-4 h-4" /> },
    ],
  },
  {
    items: [
      { id: "columns", label: "Columns", icon: <BarChart2 className="w-4 h-4" /> },
      { id: "high_low", label: "High-low", icon: <BarChart2 className="w-4 h-4" /> },
    ],
  },
  {
    items: [
      { id: "heikin_ashi", label: "Heikin Ashi", icon: <CandlestickChart className="w-4 h-4" /> },
      { id: "renko", label: "Renko", icon: <CandlestickChart className="w-4 h-4" /> },
      { id: "line_break", label: "Line break", icon: <CandlestickChart className="w-4 h-4" /> },
      { id: "kagi", label: "Kagi", icon: <TrendingUp className="w-4 h-4" /> },
    ],
  },
];
const RESET_PRESETS = [1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000];

export const TopBar: React.FC = () => {
  const {
    isLiveFeed,
    timeframe,
    setTimeframe,
    chartType,
    setChartType,
    tick,
    account,
    equityIdr,
    floatingPnlIdr,
    marginLevelPct,
    activeIndicators,
    toggleIndicator,
    signalingUrl,
    setSignalingUrl,
    roomCode,
    roomStatus,
    roomError,
    mediaError,
    micOn,
    cameraOn,
    pttMode,
    pttActive,
    toggleMic,
    toggleCamera,
    togglePttMode,
    setPttActive,
    peers,
    localStream,
    remoteStreams,
    createOrJoinRoom,
    leaveRoom,
    resetBalance,
    updateNickname,
    logout,
    showOrderPanel,
    setShowOrderPanel,
  } = useTradingStore();

  const [showIndMenu, setShowIndMenu] = useState(false);
  const [showChartTypeMenu, setShowChartTypeMenu] = useState(false);
  const [indSearch, setIndSearch] = useState("");
  const [indCat, setIndCat] = useState<IndicatorTab>("Indicators");
  const [showResetModal, setShowResetModal] = useState(false);
  const [showRoomModal, setShowRoomModal] = useState(false);
  const [customBalance, setCustomBalance] = useState("10000000");
  const [roomInput, setRoomInput] = useState("");
  const [sigInput, setSigInput] = useState(signalingUrl);
  const [nickInput, setNickInput] = useState(account.nickname);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const chartTypeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (chartTypeMenuRef.current && !chartTypeMenuRef.current.contains(e.target as Node)) {
        setShowChartTypeMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  useEffect(() => {
    setNickInput(account.nickname);
  }, [account.nickname]);

  useEffect(() => {
    setSigInput(signalingUrl);
  }, [signalingUrl]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = cameraOn ? localStream : null;
    }
  }, [cameraOn, localStream]);

  // Hold 'V' key for Push-to-Talk when PTT mode is enabled
  useEffect(() => {
    if (!micOn || !pttMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key.toLowerCase() === "v" && !e.altKey && !e.ctrlKey) {
        setPttActive(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "v") {
        setPttActive(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [micOn, pttMode, setPttActive]);

  const activeCameraPeers = peers.filter((p) => p.cameraOn);
  const showVideoStrip = cameraOn || activeCameraPeers.length > 0;

  return (
    <>
      <header className="flex flex-col bg-[#1e222d] border-b border-[#2a2e39] shrink-0 z-20">
        {/* Tatap Muka (Video) Bar — muncul di bar atas jika ada pemain yang aktifkan kamera */}
        {showVideoStrip && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-[#131722] border-b border-[#2a2e39] overflow-x-auto">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#787b86] mr-1 shrink-0">
              <Video className="w-3.5 h-3.5 text-[#2962ff]" />
              <span>TATAP MUKA</span>
            </div>
            {cameraOn && (
              <div className="relative w-28 h-16 rounded bg-[#1e222d] border border-[#2962ff] overflow-hidden shrink-0">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <span className="absolute bottom-0.5 left-1 text-[10px] bg-black/70 px-1 rounded text-white">
                  {account.nickname} (Anda)
                </span>
              </div>
            )}
            {activeCameraPeers.map((peer) => {
              const stream = remoteStreams[peer.id];
              return (
                <div
                  key={peer.id}
                  className="relative w-28 h-16 rounded bg-[#1e222d] border border-[#2a2e39] flex items-center justify-center shrink-0 overflow-hidden"
                >
                  {stream ? (
                    <video
                      autoPlay
                      playsInline
                      ref={(el) => {
                        if (el && el.srcObject !== stream) el.srcObject = stream;
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-[#2962ff]/25 border border-[#2962ff] flex items-center justify-center text-xs font-bold text-white">
                      {peer.nickname.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute bottom-0.5 left-1 text-[10px] bg-black/70 px-1 rounded text-white truncate max-w-[96px]">
                    {peer.nickname}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Hidden Audio Elements for Remote Open Mic */}
        {peers.map((peer) => {
          const stream = remoteStreams[peer.id];
          if (!stream) return null;
          return (
            <audio
              key={`audio-${peer.id}`}
              autoPlay
              ref={(el) => {
                if (el && el.srcObject !== stream) el.srcObject = stream;
              }}
            />
          );
        })}

        {/* Main TradingView Top Toolbar */}
        <div className="h-11 px-3 flex items-center justify-between gap-2">
          {/* Left: Symbol + Timeframe + Indicators */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 pr-2 border-r border-[#2a2e39]">
              <span className="font-bold text-sm tracking-wide text-white">XAUUSD</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                  isLiveFeed
                    ? "bg-[#089981]/20 text-[#089981]"
                    : "bg-amber-500/20 text-amber-400"
                }`}
                title={isLiveFeed ? "Live Deriv Feed" : "Simulasi Lokal"}
              >
                {isLiveFeed ? "LIVE" : "SIM"}
              </span>
              <span className="text-xs font-mono text-[#d1d4dc]">
                {formatPrice(tick.mid)}
              </span>
            </div>

            {/* Timeframes */}
            <div className="flex items-center gap-0.5 pr-2 border-r border-[#2a2e39]">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-2 py-1 text-xs rounded font-medium transition-colors cursor-pointer ${
                    timeframe === tf
                      ? "bg-[#2962ff] text-white"
                      : "text-[#787b86] hover:text-white hover:bg-[#2a2e39]"
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            {/* Chart Type Dropdown (Candles / Hollow / Line / Area / Heikin Ashi / Renko / etc.) */}
            <div ref={chartTypeMenuRef} className="relative pr-2 border-r border-[#2a2e39]">
              <button
                onClick={() => setShowChartTypeMenu((v) => !v)}
                className="flex items-center gap-1 px-2 py-1 text-xs text-[#d1d4dc] hover:bg-[#2a2e39] rounded cursor-pointer"
                title="Ganti Jenis Candlestick / Chart"
              >
                <CandlestickChart className="w-3.5 h-3.5 text-[#2962ff]" />
                <span className="capitalize">
                  {CHART_TYPE_GROUPS.flatMap((g) => g.items).find((i) => i.id === chartType)?.label || "Candles"}
                </span>
                <ChevronDown className="w-3 h-3 text-[#787b86]" />
              </button>
              {showChartTypeMenu && (
                <div
                  className="absolute left-0 top-8 w-52 max-h-[75vh] overflow-y-auto bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1 z-50"
                >
                  {CHART_TYPE_GROUPS.map((group, gi) => (
                    <div key={gi} className={gi > 0 ? "mt-1 pt-1 border-t border-[#2a2e39]" : ""}>
                      {group.items.map((item) => {
                        const active = chartType === item.id;
                        return (
                          <button
                            key={item.id}
                            onClick={() => {
                              setChartType(item.id);
                              setShowChartTypeMenu(false);
                            }}
                            className={`w-full px-3 py-1.5 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                              active
                                ? "bg-[#2962ff]/20 text-[#2962ff] font-semibold"
                                : "text-[#d1d4dc] hover:bg-[#2a2e39]"
                            }`}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Indicators Button */}
            <button
              onClick={() => setShowIndMenu(true)}
              className="flex items-center gap-1 px-2 py-1 text-xs text-[#d1d4dc] hover:bg-[#2a2e39] rounded cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-[#2962ff]" />
              <span>Indicators ({activeIndicators.length})</span>
              <ChevronDown className="w-3 h-3 text-[#787b86]" />
            </button>
          </div>

          {/* Center: Voice / Video / Room Controls */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => void toggleMic()}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                micOn
                  ? pttMode && !pttActive
                    ? "bg-amber-500/20 text-amber-400 border border-amber-500/50"
                    : "bg-[#089981]/20 text-[#089981] border border-[#089981]/50"
                  : "bg-[#2a2e39] text-[#d1d4dc] hover:bg-[#363a45]"
              }`}
              title={
                micOn && pttMode
                  ? "Mode PTT aktif: Tahan tombol V untuk bicara"
                  : "Toggle Open Mic"
              }
            >
              {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>
                {micOn
                  ? pttMode
                    ? pttActive
                      ? "PTT (ON)"
                      : "PTT (Hold V)"
                    : "Open Mic"
                  : "Mic Off"}
              </span>
            </button>

            <button
              onClick={togglePttMode}
              className={`px-2 py-1 rounded text-[11px] cursor-pointer border ${
                pttMode
                  ? "border-[#2962ff] text-[#2962ff] bg-[#2962ff]/10"
                  : "border-[#2a2e39] text-[#787b86] hover:text-white"
              }`}
              title="Switch Open Mic / Push-to-Talk (Hold V)"
            >
              PTT
            </button>

            <button
              onClick={() => void toggleCamera()}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                cameraOn
                  ? "bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/50"
                  : "bg-[#2a2e39] text-[#d1d4dc] hover:bg-[#363a45]"
              }`}
              title="Toggle Kamera Tatap Muka"
            >
              {cameraOn ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
              <span>Tatap Muka</span>
            </button>

            <button
              onClick={() => setShowRoomModal(true)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                roomCode
                  ? "bg-[#2962ff] text-white"
                  : "bg-[#2a2e39] text-[#d1d4dc] hover:bg-[#363a45]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{roomCode ? `Room: ${roomCode} (${peers.length + 1})` : "Mabar Room"}</span>
            </button>
            {mediaError && (
              <span className="text-[10px] text-[#f23645] max-w-[160px] truncate" title={mediaError}>
                {mediaError}
              </span>
            )}
          </div>

          {/* Right: IDR Account Info + Reset Solo + Order Panel Toggle */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-3 text-xs border-r border-[#2a2e39] pr-2.5">
              <div>
                <span className="text-[#787b86] mr-1">Balance:</span>
                <span className="font-mono font-semibold text-white">
                  {formatIDR(account.balance_idr)}
                </span>
              </div>
              <div>
                <span className="text-[#787b86] mr-1">Equity:</span>
                <span
                  className={`font-mono font-semibold ${
                    equityIdr >= account.balance_idr ? "text-[#089981]" : "text-[#f23645]"
                  }`}
                >
                  {formatIDR(equityIdr)}
                </span>
              </div>
              {marginLevelPct > 0 && (
                <div>
                  <span className="text-[#787b86] mr-1">ML:</span>
                  <span
                    className={`font-mono font-semibold ${
                      marginLevelPct <= 50 ? "text-[#f23645]" : "text-[#d1d4dc]"
                    }`}
                  >
                    {marginLevelPct.toFixed(0)}%
                  </span>
                </div>
              )}
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2a2e39] text-[#787b86]">
                1:{account.leverage}
              </span>
            </div>

            {!roomCode && (
              <button
                onClick={() => setShowResetModal(true)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#2a2e39] hover:bg-[#363a45] text-xs text-[#d1d4dc] cursor-pointer"
                title="Reset Saldo Demo (Mode Solo)"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}

            <button
              onClick={() => setShowOrderPanel(!showOrderPanel)}
              className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                showOrderPanel
                  ? "bg-[#2962ff] text-white"
                  : "bg-[#2a2e39] text-[#d1d4dc] hover:bg-[#363a45]"
              }`}
            >
              Order
            </button>

            <button
              onClick={logout}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#2a2e39] hover:bg-[#f23645] text-xs text-[#d1d4dc] hover:text-white cursor-pointer transition-colors"
              title={`Logout (${account.username})`}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Indicators Search Modal (TradingView Technicals Style) */}
      {showIndMenu && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
          onClick={() => setShowIndMenu(false)}
        >
          <div
            className="w-[520px] max-h-[580px] bg-[#1e222d] border border-[#2a2e39] rounded-lg shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2e39]">
              <h3 className="text-sm font-bold text-white">Indicators, Metrics & Strategies</h3>
              <button
                onClick={() => setShowIndMenu(false)}
                className="text-[#787b86] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-[#2a2e39] space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#787b86] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  autoFocus
                  value={indSearch}
                  onChange={(e) => setIndSearch(e.target.value)}
                  placeholder="Search"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#131722] border border-[#2a2e39] rounded text-white focus:outline-none focus:border-[#2962ff]"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(["Indicators", "Strategies", "Profiles", "Patterns", "Options"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setIndCat(tab)}
                    className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                      indCat === tab
                        ? "bg-white text-[#131722] font-semibold"
                        : "bg-[#2a2e39] text-[#d1d4dc] hover:bg-[#363a45]"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            <div className="px-4 py-1.5 text-[10px] font-bold tracking-wider text-[#787b86] border-b border-[#2a2e39]">
              SCRIPT NAME
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {INDICATOR_CATALOG.filter(
                (i) =>
                  (indSearch.trim() ? true : i.tab === indCat) &&
                  i.label.toLowerCase().includes(indSearch.toLowerCase())
              ).map((ind) => {
                const active = activeIndicators.includes(ind.id);
                return (
                  <button
                    key={ind.id}
                    onClick={() => toggleIndicator(ind.id)}
                    className={`w-full px-3 py-2 rounded text-left flex items-center justify-between cursor-pointer transition-colors ${
                      active
                        ? "bg-[#2962ff]/15 border border-[#2962ff]/50"
                        : "hover:bg-[#2a2e39] border border-transparent"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[#d1d4dc]">{ind.label}</span>
                      {ind.badge && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-[#2a2e39] text-[#787b86] font-bold">
                          {ind.badge}
                        </span>
                      )}
                    </div>
                    {active && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#2962ff] text-white font-semibold">
                        Aktif
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Reset Balance Modal */}
      {showResetModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="w-96 bg-[#1e222d] border border-[#2a2e39] rounded-lg p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-white">Reset Saldo Demo (IDR)</h3>
              <button
                onClick={() => setShowResetModal(false)}
                className="text-[#787b86] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#787b86] mb-3">
              Semua posisi terbuka dan pending order akan ditutup saat reset saldo. Leverage tetap
              1:100.
            </p>
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              {RESET_PRESETS.map((amt) => (
                <button
                  key={amt}
                  onClick={() => setCustomBalance(String(amt))}
                  className="px-2 py-1.5 text-xs rounded bg-[#131722] border border-[#2a2e39] hover:border-[#2962ff] text-[#d1d4dc] cursor-pointer"
                >
                  {formatIDR(amt)}
                </button>
              ))}
            </div>
            <input
              type="number"
              value={customBalance}
              onChange={(e) => setCustomBalance(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#131722] border border-[#2a2e39] rounded text-white mb-4 focus:outline-none focus:border-[#2962ff]"
              placeholder="Nominal IDR"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowResetModal(false)}
                className="px-3 py-1.5 text-xs rounded bg-[#2a2e39] text-[#d1d4dc] cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  const val = Number(customBalance);
                  if (val >= 100_000) {
                    await resetBalance(val);
                    setShowResetModal(false);
                  }
                }}
                className="px-3 py-1.5 text-xs rounded bg-[#2962ff] text-white font-semibold cursor-pointer"
              >
                Reset Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mabar Room Modal */}
      {showRoomModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="w-96 bg-[#1e222d] border border-[#2a2e39] rounded-lg p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-white">Mabar Trading Room</h3>
              <button
                onClick={() => setShowRoomModal(false)}
                className="text-[#787b86] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block text-[11px] text-[#787b86] mb-1">Nickname Anda</label>
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={nickInput}
                onChange={(e) => setNickInput(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs bg-[#131722] border border-[#2a2e39] rounded text-white focus:outline-none focus:border-[#2962ff]"
              />
              <button
                onClick={() => void updateNickname(nickInput)}
                className="px-2.5 py-1.5 text-xs rounded bg-[#2a2e39] hover:bg-[#363a45] text-white cursor-pointer"
              >
                Simpan
              </button>
            </div>

            {roomCode ? (
              <div className="p-3 rounded bg-[#131722] border border-[#2a2e39] mb-3">
                <div className="flex items-center justify-between text-xs text-[#787b86]">
                  <span>Room Code:</span>
                  <span
                    className={`font-semibold ${
                      roomStatus === "connected"
                        ? "text-[#089981]"
                        : roomStatus === "connecting"
                          ? "text-amber-400"
                          : "text-[#f23645]"
                    }`}
                  >
                    {roomStatus.toUpperCase()}
                  </span>
                </div>
                <div className="text-lg font-mono font-bold text-[#2962ff] tracking-widest mt-0.5">
                  {roomCode}
                </div>
                {roomError && (
                  <div className="mt-2 text-[11px] text-[#f23645]">{roomError}</div>
                )}

                {/* Live Leaderboard Pemain di Room */}
                <div className="mt-3 pt-2.5 border-t border-[#2a2e39] space-y-1.5 max-h-44 overflow-y-auto">
                  <div className="text-[10px] font-bold tracking-wider text-[#787b86]">
                    PEMAIN LIVE ({peers.length + 1})
                  </div>
                  <div className="flex items-center justify-between text-xs py-1 px-2 rounded bg-[#1e222d]">
                    <span className="font-semibold text-white truncate">{account.nickname} (Anda)</span>
                    <div className="text-right font-mono">
                      <div className="text-white text-[11px]">{formatIDR(equityIdr)}</div>
                      <div className={`text-[10px] font-bold ${floatingPnlIdr >= 0 ? "text-[#089981]" : "text-[#f23645]"}`}>
                        {floatingPnlIdr >= 0 ? "+" : ""}{formatIDR(floatingPnlIdr)}
                      </div>
                    </div>
                  </div>
                  {peers.map((peer) => {
                    const livePnl =
                      peer.positions.length > 0
                        ? peer.positions.reduce(
                            (acc, p) => acc + calcPositionPnlIdr(p, tick, account.usd_idr_rate),
                            0
                          )
                        : peer.floatingPnlIdr;
                    const liveEq = peer.balanceIdr + livePnl;
                    return (
                      <div key={peer.id} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-[#1e222d]">
                        <span className="font-semibold text-[#d1d4dc] truncate">{peer.nickname}</span>
                        <div className="text-right font-mono">
                          <div className="text-white text-[11px]">{formatIDR(liveEq)}</div>
                          <div className={`text-[10px] font-bold ${livePnl >= 0 ? "text-[#089981]" : "text-[#f23645]"}`}>
                            {livePnl >= 0 ? "+" : ""}{formatIDR(livePnl)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  onClick={() => {
                    leaveRoom();
                    setShowRoomModal(false);
                  }}
                  className="mt-3 w-full py-1.5 text-xs rounded bg-[#f23645] text-white font-semibold cursor-pointer"
                >
                  Keluar Room (Kembali Solo)
                </button>
              </div>
            ) : (
              <>
                <label className="block text-[11px] text-[#787b86] mb-1">
                  Cloudflare Signaling URL
                </label>
                <input
                  type="text"
                  value={sigInput}
                  onChange={(e) => setSigInput(e.target.value)}
                  onBlur={() => setSignalingUrl(sigInput)}
                  placeholder="wss://mabar-trading-signaling.<akun>.workers.dev"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#131722] border border-[#2a2e39] rounded text-white mb-3 focus:outline-none focus:border-[#2962ff]"
                />
                <label className="block text-[11px] text-[#787b86] mb-1">
                  Kode Room
                </label>
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                  placeholder="Ketik kode (misal: ABC000) untuk Join"
                  className="w-full px-2.5 py-1.5 text-xs font-mono uppercase bg-[#131722] border border-[#2a2e39] rounded text-white mb-3 focus:outline-none focus:border-[#2962ff]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      const code = roomInput.trim();
                      if (!code) return;
                      createOrJoinRoom(code, sigInput);
                      setShowRoomModal(false);
                    }}
                    disabled={!roomInput.trim()}
                    className="py-1.5 text-xs rounded bg-[#089981] hover:bg-[#07826d] disabled:opacity-40 text-white font-semibold cursor-pointer"
                  >
                    Join Room
                  </button>
                  <button
                    onClick={() => {
                      const code =
                        roomInput.trim() ||
                        Math.random().toString(36).substring(2, 8).toUpperCase();
                      createOrJoinRoom(code, sigInput);
                      setShowRoomModal(false);
                    }}
                    className="py-1.5 text-xs rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-semibold cursor-pointer"
                  >
                    Buat Room Baru
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
