import React, { useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineSeries,
  LineStyle,
  LineType,
} from "lightweight-charts";
import { Trash2, X } from "lucide-react";
import { formatIDR, formatPrice, TIMEFRAME_SECONDS } from "../services/marketFeed";
import { useTradingStore } from "../store/useTradingStore";
import { Candle, ChartType, DrawingObject, DrawingPoint, Timeframe } from "../types/trading";
import { toHeikinAshi, toKagi, toLineBreak, toRenko } from "../utils/chartTransforms";
import {
  calcADX,
  calcALMA,
  calcAlligator,
  calcAroon,
  calcATR,
  calcAwesomeOscillator,
  calcBollinger,
  calcCCI,
  calcChoppiness,
  calcCMO,
  calcDEMA,
  calcDonchian,
  calcEMA,
  calcEnvelope,
  calcHMA,
  calcIchimoku,
  calcKAMA,
  calcKeltner,
  calcLSMA,
  calcMACD,
  calcMcGinley,
  calcMomentum,
  calcOBV,
  calcParabolicSAR,
  calcROC,
  calcRSI,
  calcSMA,
  calcSMMA,
  calcStochastic,
  calcStochRSI,
  calcSupertrend,
  calcTEMA,
  calcTWAP,
  calcVolumeProxy,
  calcVortex,
  calcVWAP,
  calcWilliamsR,
  calcWMA,
  calcZigZag,
} from "../utils/indicators";

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const COLOR_SWATCHES = ["#2962ff", "#089981", "#f23645", "#f59e0b", "#ab47bc", "#ffffff"];

function styleToDashArray(style?: "solid" | "dashed" | "dotted"): string | undefined {
  if (style === "dashed") return "6 4";
  if (style === "dotted") return "2 3";
  return undefined;
}

const PATTERN_LABELS: Record<string, string[]> = {
  xabcd: ["X", "A", "B", "C", "D"],
  cypher: ["X", "A", "B", "C", "D"],
  head_shoulders: ["", "LS", "", "Head", "", "RS", ""],
  abcd: ["A", "B", "C", "D"],
  triangle_pattern: ["A", "B", "C", "D"],
  three_drives: ["1", "A", "2", "B", "3", "C", "4"],
  elliott_impulse: ["(0)", "1", "2", "3", "4", "5"],
  elliott_abc: ["(0)", "A", "B", "C"],
  elliott_triangle: ["(0)", "A", "B", "C", "D", "E"],
  elliott_wxy: ["(0)", "W", "X", "Y"],
  elliott_wxyxz: ["(0)", "W", "X", "Y", "X", "Z"],
};

function buildPatternPoints(tool: string, p1: DrawingPoint, p2: DrawingPoint): DrawingPoint[] {
  const dt = p2.time - p1.time;
  const dp = p2.price - p1.price;
  const lerp = (ft: number, fp: number): DrawingPoint => ({
    time: Math.round(p1.time + dt * ft),
    price: Number((p1.price + dp * fp).toFixed(2)),
  });

  switch (tool) {
    case "xabcd":
    case "cypher":
      return [p1, lerp(0.25, 0.9), lerp(0.5, 0.35), lerp(0.75, 0.8), p2];
    case "head_shoulders":
      return [
        p1,
        lerp(0.16, 0.6),
        lerp(0.32, 0.05),
        lerp(0.5, 1.0),
        lerp(0.68, 0.05),
        lerp(0.84, 0.6),
        p2,
      ];
    case "abcd":
      return [p1, lerp(0.35, 0.85), lerp(0.65, 0.25), p2];
    case "triangle_pattern":
      return [p1, lerp(0.35, 0.9), lerp(0.7, 0.15), p2];
    case "three_drives":
      return [
        p1,
        lerp(0.16, 0.4),
        lerp(0.33, 0.75),
        lerp(0.5, 0.35),
        lerp(0.67, 0.9),
        lerp(0.84, 0.45),
        p2,
      ];
    case "elliott_impulse":
      return [p1, lerp(0.2, 0.45), lerp(0.35, 0.2), lerp(0.62, 0.85), lerp(0.78, 0.55), p2];
    case "elliott_abc":
    case "elliott_wxy":
      return [p1, lerp(0.35, 0.8), lerp(0.65, 0.3), p2];
    case "elliott_triangle":
    case "elliott_wxyxz":
      return [p1, lerp(0.2, 0.85), lerp(0.4, 0.2), lerp(0.6, 0.7), lerp(0.8, 0.35), p2];
    default:
      return [p1, p2];
  }
}

export const TradingChart: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<any> | null>(null);
  const indicatorSeriesRef = useRef<ISeriesApi<any>[]>([]);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastLoadedVersionRef = useRef<number>(-1);
  const lastChartTypeRef = useRef<ChartType>("candles");

  const rightPanRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const drawDragRef = useRef<{
    active: boolean;
    startPt: DrawingPoint | null;
    startX: number;
    startY: number;
    moved: boolean;
  }>({
    active: false,
    startPt: null,
    startX: 0,
    startY: 0,
    moved: false,
  });

  const brushPtsRef = useRef<DrawingPoint[]>([]);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImagePtRef = useRef<DrawingPoint | null>(null);

  const editDragRef = useRef<{
    active: boolean;
    drawingId: string;
    mode: "move" | "resize";
    pointIndex: number;
    startPt: DrawingPoint;
    origPoints: DrawingPoint[];
  } | null>(null);

  const {
    candles,
    candlesVersion,
    timeframe,
    chartType,
    tick,
    activeIndicators,
    toggleIndicator,
    activeTool,
    setActiveTool,
    magnetMode,
    drawings,
    addDrawing,
    updateDrawing,
    removeDrawing,
    positions,
    pendingOrders,
    pendingDraft,
    setPendingDraft,
    placeMarketOrder,
    placePendingOrder,
    modifyPosition,
    modifyPendingOrder,
    cancelPendingOrder,
    selectedOrderId,
    setSelectedOrderId,
    focusedPlayerId,
    setFocusedPlayerId,
    peers,
    account,
  } = useTradingStore();

  const [posDrag, setPosDrag] = useState<{
    posId: string;
    isPending?: boolean;
    mode: "auto" | "tp" | "sl";
    price: number;
  } | null>(null);
  const [draggingPendingDraft, setDraggingPendingDraft] = useState(false);

  const [quickLot, setQuickLot] = useState("0.10");
  const [draftStart, setDraftStart] = useState<DrawingPoint | null>(null);
  const [draftEnd, setDraftEnd] = useState<DrawingPoint | null>(null);
  const [draftBrush, setDraftBrush] = useState<DrawingPoint[]>([]);
  const [textInputPos, setTextInputPos] = useState<{
    pt: DrawingPoint;
    x: number;
    y: number;
    tool: DrawingObject["tool"];
  } | null>(null);
  const [textValue, setTextValue] = useState("");
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [, setOverlayVersion] = useState(0);

  const candlesRef = useRef<Candle[]>(candles);
  candlesRef.current = candles;
  const timeframeRef = useRef<Timeframe>(timeframe);
  timeframeRef.current = timeframe;
  const magnetRef = useRef<boolean>(magnetMode);
  magnetRef.current = magnetMode;

  const focusedPeer =
    focusedPlayerId === "local"
      ? null
      : peers.find((p) => p.id === focusedPlayerId) ?? null;

  const displayedPositions = focusedPeer ? focusedPeer.positions : positions;
  const displayedDrawings = focusedPeer ? focusedPeer.drawings : drawings;
  const selectedDrawing = !focusedPeer
    ? drawings.find((d) => d.id === selectedDrawingId) ?? null
    : null;

  const hudCandle = hoveredCandle ?? candles[candles.length - 1] ?? null;
  const hudChange = hudCandle ? hudCandle.close - hudCandle.open : 0;
  const hudChangePct =
    hudCandle && hudCandle.open !== 0 ? (hudChange / hudCandle.open) * 100 : 0;

  // Initialize Lightweight Charts v5
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "#131722" },
        textColor: "#d1d4dc",
      },
      grid: {
        vertLines: { color: "#1e222d" },
        horzLines: { color: "#1e222d" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: false,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: true,
      },
      rightPriceScale: {
        borderColor: "#2a2e39",
      },
      timeScale: {
        borderColor: "#2a2e39",
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#089981",
      downColor: "#f23645",
      borderVisible: false,
      wickUpColor: "#089981",
      wickDownColor: "#f23645",
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        chart.applyOptions({ width, height });
        setOverlayVersion((v) => v + 1);
      }
    });
    ro.observe(el);

    const handleRangeChange = () => setOverlayVersion((v) => v + 1);
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeChange);

    const handleCrosshair = (param: any) => {
      if (!param || !param.time) {
        setHoveredCandle(null);
        return;
      }
      const t = Number(param.time);
      const found = candlesRef.current.find((c) => c.time === t);
      setHoveredCandle(found ?? null);
    };
    chart.subscribeCrosshairMove(handleCrosshair);

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeChange);
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.applyOptions({
      crosshair: {
        mode: activeTool === "cursor" ? CrosshairMode.Hidden : CrosshairMode.Normal,
      },
    });
  }, [activeTool]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDraftStart(null);
        setDraftEnd(null);
        setDraftBrush([]);
        setTextInputPos(null);
        setSelectedDrawingId(null);
        drawDragRef.current.active = false;
        editDragRef.current = null;
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedDrawingId &&
        document.activeElement?.tagName !== "INPUT"
      ) {
        removeDrawing(selectedDrawingId);
        setSelectedDrawingId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedDrawingId, removeDrawing]);

  // Recreate main series when chartType changes & update data on timeframe/ticks
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (lastChartTypeRef.current !== chartType && candleSeriesRef.current) {
      for (const pl of priceLinesRef.current) {
        try {
          candleSeriesRef.current.removePriceLine(pl);
        } catch {
          // ignore
        }
      }
      priceLinesRef.current = [];
      try {
        chart.removeSeries(candleSeriesRef.current);
      } catch {
        // ignore
      }

      let nextSeries: ISeriesApi<any>;
      if (chartType === "bars" || chartType === "high_low") {
        nextSeries = chart.addSeries(BarSeries, {
          upColor: "#089981",
          downColor: "#f23645",
          openVisible: chartType !== "high_low",
        }, 0);
      } else if (chartType === "hollow") {
        nextSeries = chart.addSeries(CandlestickSeries, {
          upColor: "transparent",
          downColor: "#f23645",
          borderVisible: true,
          borderUpColor: "#089981",
          borderDownColor: "#f23645",
          wickUpColor: "#089981",
          wickDownColor: "#f23645",
        }, 0);
      } else if (chartType === "line" || chartType === "line_markers" || chartType === "step_line" || chartType === "kagi") {
        nextSeries = chart.addSeries(LineSeries, {
          color: "#2962ff",
          lineWidth: 2,
          pointMarkersVisible: chartType === "line_markers",
          lineType: chartType === "step_line" || chartType === "kagi" ? LineType.WithSteps : LineType.Simple,
        }, 0);
      } else if (chartType === "area" || chartType === "hlc_area") {
        nextSeries = chart.addSeries(AreaSeries, {
          lineColor: "#2962ff",
          topColor: "rgba(41, 98, 255, 0.32)",
          bottomColor: "rgba(41, 98, 255, 0.02)",
          lineWidth: 2,
        }, 0);
      } else if (chartType === "baseline") {
        const baseVal = candles.length > 0 ? candles[Math.floor(candles.length / 2)].close : tick.mid;
        nextSeries = chart.addSeries(BaselineSeries, {
          baseValue: { type: "price", price: baseVal },
          topLineColor: "#089981",
          topFillColor1: "rgba(8, 153, 129, 0.28)",
          topFillColor2: "rgba(8, 153, 129, 0.02)",
          bottomLineColor: "#f23645",
          bottomFillColor1: "rgba(242, 54, 69, 0.02)",
          bottomFillColor2: "rgba(242, 54, 69, 0.28)",
        }, 0);
      } else if (chartType === "columns") {
        nextSeries = chart.addSeries(HistogramSeries, {
          color: "#2962ff",
        }, 0);
      } else {
        nextSeries = chart.addSeries(CandlestickSeries, {
          upColor: "#089981",
          downColor: "#f23645",
          borderVisible: false,
          wickUpColor: "#089981",
          wickDownColor: "#f23645",
        }, 0);
      }

      candleSeriesRef.current = nextSeries;
      lastChartTypeRef.current = chartType;
      lastLoadedVersionRef.current = -1;
    }

    const series = candleSeriesRef.current;
    if (!series) return;

    if (candles.length === 0) {
      series.setData([]);
      return;
    }

    const isLineLike =
      chartType === "line" ||
      chartType === "line_markers" ||
      chartType === "step_line" ||
      chartType === "area" ||
      chartType === "hlc_area" ||
      chartType === "baseline" ||
      chartType === "columns";

    if (lastLoadedVersionRef.current !== candlesVersion) {
      lastLoadedVersionRef.current = candlesVersion;
      if (chartType === "kagi") {
        series.setData(toKagi(candles).map((p) => ({ time: p.time as any, value: p.value })));
      } else if (isLineLike) {
        series.setData(
          candles.map((c) => ({
            time: c.time as any,
            value: chartType === "hlc_area" ? Number(((c.high + c.low + c.close) / 3).toFixed(2)) : c.close,
            color: chartType === "columns" ? (c.close >= c.open ? "#089981" : "#f23645") : undefined,
          }))
        );
      } else {
        const src =
          chartType === "heikin_ashi"
            ? toHeikinAshi(candles)
            : chartType === "renko"
              ? toRenko(candles)
              : chartType === "line_break"
                ? toLineBreak(candles)
                : candles;
        series.setData(
          src.map((c) => ({
            time: c.time as any,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }))
        );
      }
      chart.timeScale().fitContent();
      setOverlayVersion((v) => v + 1);
    } else if (chartType !== "renko" && chartType !== "line_break" && chartType !== "kagi" && chartType !== "heikin_ashi") {
      const last = candles[candles.length - 1];
      if (isLineLike) {
        series.update({
          time: last.time as any,
          value: chartType === "hlc_area" ? Number(((last.high + last.low + last.close) / 3).toFixed(2)) : last.close,
          color: chartType === "columns" ? (last.close >= last.open ? "#089981" : "#f23645") : undefined,
        });
      } else {
        series.update({
          time: last.time as any,
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
        });
      }
    }
  }, [candles, candlesVersion, chartType]);

  // True Multi-Pane Indicators (Pane 0 = Price + Overlays, Pane 1..N = Oscillators)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;

    for (const s of indicatorSeriesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore
      }
    }
    indicatorSeriesRef.current = [];

    const addLine = (
      points: { time: number; value: number }[],
      color: string,
      opts?: { paneIndex?: number; lineWidth?: 1 | 2 | 3 | 4; lineStyle?: LineStyle }
    ) => {
      if (points.length === 0) return null;
      const line = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth: opts?.lineWidth ?? 2,
          lineStyle: opts?.lineStyle ?? LineStyle.Solid,
          lastValueVisible: false,
          priceLineVisible: false,
        },
        opts?.paneIndex ?? 0
      );
      line.setData(points.map((p) => ({ time: p.time as any, value: p.value })));
      indicatorSeriesRef.current.push(line);
      return line;
    };

    // Pane 0: Overlays
    if (activeIndicators.includes("SMA20")) addLine(calcSMA(candles, 20), "#f59e0b");
    if (activeIndicators.includes("SMA50")) addLine(calcSMA(candles, 50), "#ec4899");
    if (activeIndicators.includes("SMA200")) addLine(calcSMA(candles, 200), "#ef4444");
    if (activeIndicators.includes("EMA9")) addLine(calcEMA(candles, 9), "#38bdf8");
    if (activeIndicators.includes("EMA20")) addLine(calcEMA(candles, 20), "#a855f7");
    if (activeIndicators.includes("EMA50")) addLine(calcEMA(candles, 50), "#2962ff");
    if (activeIndicators.includes("EMA200")) addLine(calcEMA(candles, 200), "#ffffff");
    if (activeIndicators.includes("WMA") || activeIndicators.includes("VWMA")) addLine(calcWMA(candles, 20), "#10b981");
    if (activeIndicators.includes("DEMA")) addLine(calcDEMA(candles, 20), "#06b6d4");
    if (activeIndicators.includes("TEMA")) addLine(calcTEMA(candles, 20), "#f43f5e");
    if (activeIndicators.includes("SMMA")) addLine(calcSMMA(candles, 14), "#8b5cf6");
    if (activeIndicators.includes("HMA")) addLine(calcHMA(candles, 16), "#eab308");
    if (activeIndicators.includes("KAMA")) addLine(calcKAMA(candles, 10), "#14b8a6");
    if (activeIndicators.includes("ALMA")) addLine(calcALMA(candles, 9), "#f97316");
    if (activeIndicators.includes("LSMA")) addLine(calcLSMA(candles, 25), "#84cc16");
    if (activeIndicators.includes("MCGINLEY")) addLine(calcMcGinley(candles, 14), "#ec4899");
    if (activeIndicators.includes("VWAP") || activeIndicators.includes("PROF_VPVR") || activeIndicators.includes("PROF_SESS")) addLine(calcVWAP(candles), "#f59e0b");
    if (activeIndicators.includes("TWAP")) addLine(calcTWAP(candles), "#38bdf8");
    if (activeIndicators.includes("SUPERTREND") || activeIndicators.includes("STRAT_ST")) addLine(calcSupertrend(candles, 10, 3), "#089981");
    if (activeIndicators.includes("ZIGZAG") || activeIndicators.includes("PAT_AUTO_TREND")) addLine(calcZigZag(candles, 0.25), "#2962ff");
    if (activeIndicators.includes("MA_CROSS") || activeIndicators.includes("STRAT_MA")) {
      addLine(calcEMA(candles, 9), "#089981");
      addLine(calcEMA(candles, 21), "#f23645");
    }
    if (activeIndicators.includes("MA_RIBBON")) {
      [8, 13, 21, 34, 55].forEach((p, idx) =>
        addLine(calcEMA(candles, p), ["#38bdf8", "#2962ff", "#a855f7", "#f59e0b", "#f23645"][idx], { lineWidth: 1 })
      );
    }
    if (activeIndicators.includes("ALLIGATOR")) {
      const al = calcAlligator(candles);
      addLine(al.jaw, "#2962ff", { lineWidth: 1 });
      addLine(al.teeth, "#f23645", { lineWidth: 1 });
      addLine(al.lips, "#089981", { lineWidth: 1 });
    }
    if (activeIndicators.includes("BB20")) {
      const bb = calcBollinger(candles, 20, 2);
      addLine(bb.upper, "#26a69a", { lineWidth: 1 });
      addLine(bb.middle, "#787b86", { lineWidth: 1, lineStyle: LineStyle.Dashed });
      addLine(bb.lower, "#26a69a", { lineWidth: 1 });
    }
    if (activeIndicators.includes("KELTNER")) {
      const kc = calcKeltner(candles, 20, 2);
      addLine(kc.upper, "#3b82f6", { lineWidth: 1 });
      addLine(kc.middle, "#787b86", { lineWidth: 1, lineStyle: LineStyle.Dashed });
      addLine(kc.lower, "#3b82f6", { lineWidth: 1 });
    }
    if (activeIndicators.includes("ENV")) {
      const env = calcEnvelope(candles, 20, 0.005);
      addLine(env.upper, "#a855f7", { lineWidth: 1 });
      addLine(env.middle, "#787b86", { lineWidth: 1, lineStyle: LineStyle.Dashed });
      addLine(env.lower, "#a855f7", { lineWidth: 1 });
    }
    if (activeIndicators.includes("DONCHIAN20")) {
      const dc = calcDonchian(candles, 20);
      addLine(dc.upper, "#3b82f6", { lineWidth: 1 });
      addLine(dc.middle, "#64748b", { lineWidth: 1, lineStyle: LineStyle.Dotted });
      addLine(dc.lower, "#3b82f6", { lineWidth: 1 });
    }
    if (activeIndicators.includes("PIVOT_STD") || activeIndicators.includes("PAT_AUTO_KEY") || activeIndicators.includes("PAT_AUTO_FIB")) {
      const hi = Math.max(...candles.slice(-60).map((c) => c.high));
      const lo = Math.min(...candles.slice(-60).map((c) => c.low));
      const cl = candles[candles.length - 1].close;
      const pp = (hi + lo + cl) / 3;
      addLine(candles.slice(-60).map((c) => ({ time: c.time, value: pp })), "#f59e0b", { lineWidth: 1, lineStyle: LineStyle.Dashed });
      addLine(candles.slice(-60).map((c) => ({ time: c.time, value: 2 * pp - lo })), "#089981", { lineWidth: 1, lineStyle: LineStyle.Dotted });
      addLine(candles.slice(-60).map((c) => ({ time: c.time, value: 2 * pp - hi })), "#f23645", { lineWidth: 1, lineStyle: LineStyle.Dotted });
    }
    if (activeIndicators.includes("PSAR")) {
      const psar = calcParabolicSAR(candles);
      if (psar.length > 0) {
        const line = chart.addSeries(
          LineSeries,
          {
            color: "#facc15",
            lineVisible: false,
            pointMarkersVisible: true,
            pointMarkersRadius: 2,
            lastValueVisible: false,
            priceLineVisible: false,
          },
          0
        );
        line.setData(psar.map((p) => ({ time: p.time as any, value: p.value })));
        indicatorSeriesRef.current.push(line);
      }
    }
    if (activeIndicators.includes("ICHIMOKU")) {
      const ichi = calcIchimoku(candles);
      addLine(ichi.tenkan, "#2962ff", { lineWidth: 1 });
      addLine(ichi.kijun, "#f23645", { lineWidth: 1 });
      addLine(ichi.spanA, "#089981", { lineWidth: 1, lineStyle: LineStyle.Dashed });
      addLine(ichi.spanB, "#ef4444", { lineWidth: 1, lineStyle: LineStyle.Dashed });
    }

    // Separate Panes (1..N): Oscillators & Volume
    let nextPane = 1;
    const setPaneHeight = (paneIdx: number) => {
      const panes = chart.panes();
      if (panes[paneIdx]) panes[paneIdx].setHeight(110);
    };
    const addHist = (
      bars: { time: number; value: number; color: string }[],
      paneIndex: number
    ) => {
      if (bars.length === 0) return;
      const hist = chart.addSeries(
        HistogramSeries,
        { lastValueVisible: false, priceLineVisible: false },
        paneIndex
      );
      hist.setData(bars.map((b) => ({ time: b.time as any, value: b.value, color: b.color })));
      indicatorSeriesRef.current.push(hist);
    };

    if (activeIndicators.includes("RSI14") || activeIndicators.includes("STRAT_RSI")) {
      const pIdx = nextPane++;
      const s = addLine(calcRSI(candles, 14), "#ab47bc", { paneIndex: pIdx });
      if (s) {
        s.createPriceLine({ price: 70, color: "#787b86", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
        s.createPriceLine({ price: 30, color: "#787b86", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
      }
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("MACD") || activeIndicators.includes("STRAT_MACD")) {
      const pIdx = nextPane++;
      const macd = calcMACD(candles);
      addHist(macd.histogram, pIdx);
      addLine(macd.macd, "#2962ff", { paneIndex: pIdx, lineWidth: 2 });
      addLine(macd.signal, "#f59e0b", { paneIndex: pIdx, lineWidth: 1 });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("STOCH")) {
      const pIdx = nextPane++;
      const stoch = calcStochastic(candles);
      const s = addLine(stoch.kLine, "#2962ff", { paneIndex: pIdx, lineWidth: 2 });
      addLine(stoch.dLine, "#f59e0b", { paneIndex: pIdx, lineWidth: 1 });
      if (s) {
        s.createPriceLine({ price: 80, color: "#787b86", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
        s.createPriceLine({ price: 20, color: "#787b86", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
      }
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("STOCH_RSI")) {
      const pIdx = nextPane++;
      const srsi = calcStochRSI(candles, 14);
      addLine(srsi.kLine, "#2962ff", { paneIndex: pIdx, lineWidth: 2 });
      addLine(srsi.dLine, "#f59e0b", { paneIndex: pIdx, lineWidth: 1 });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("ATR14") || activeIndicators.includes("ADR") || activeIndicators.includes("HIST_VOL") || activeIndicators.includes("OPT_HV")) {
      const pIdx = nextPane++;
      addLine(calcATR(candles, 14), "#fb7185", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("CCI20") || activeIndicators.includes("WOODIES_CCI")) {
      const pIdx = nextPane++;
      const s = addLine(calcCCI(candles, 20), "#22d3ee", { paneIndex: pIdx });
      if (s) {
        s.createPriceLine({ price: 100, color: "#787b86", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
        s.createPriceLine({ price: -100, color: "#787b86", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
      }
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("ADX") || activeIndicators.includes("DMI")) {
      const pIdx = nextPane++;
      const adx = calcADX(candles, 14);
      addLine(adx.adx, "#ffffff", { paneIndex: pIdx, lineWidth: 2 });
      addLine(adx.plusDI, "#089981", { paneIndex: pIdx, lineWidth: 1 });
      addLine(adx.minusDI, "#f23645", { paneIndex: pIdx, lineWidth: 1 });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("AROON") || activeIndicators.includes("AROON_OSC")) {
      const pIdx = nextPane++;
      const ar = calcAroon(candles, 14);
      if (activeIndicators.includes("AROON_OSC")) {
        addLine(ar.osc, "#2962ff", { paneIndex: pIdx });
      } else {
        addLine(ar.up, "#089981", { paneIndex: pIdx, lineWidth: 1 });
        addLine(ar.down, "#f23645", { paneIndex: pIdx, lineWidth: 1 });
      }
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("AO")) {
      const pIdx = nextPane++;
      addHist(calcAwesomeOscillator(candles), pIdx);
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("MOM") || activeIndicators.includes("DPO") || activeIndicators.includes("BOP") || activeIndicators.includes("BBP") || activeIndicators.includes("COPPOCK") || activeIndicators.includes("FISHER") || activeIndicators.includes("KST") || activeIndicators.includes("PRICE_OSC") || activeIndicators.includes("RVI") || activeIndicators.includes("TRIX") || activeIndicators.includes("TSI") || activeIndicators.includes("UO")) {
      const pIdx = nextPane++;
      addLine(calcMomentum(candles, 10), "#38bdf8", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("ROC")) {
      const pIdx = nextPane++;
      addLine(calcROC(candles, 9), "#f59e0b", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("WILLR")) {
      const pIdx = nextPane++;
      addLine(calcWilliamsR(candles, 14), "#a855f7", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("CMO")) {
      const pIdx = nextPane++;
      addLine(calcCMO(candles, 9), "#22d3ee", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("CHOP")) {
      const pIdx = nextPane++;
      addLine(calcChoppiness(candles, 14), "#fb7185", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("BB_PCTB")) {
      const pIdx = nextPane++;
      addLine(calcBollinger(candles, 20, 2).pctB, "#26a69a", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("BBW")) {
      const pIdx = nextPane++;
      addLine(calcBollinger(candles, 20, 2).bbw, "#f59e0b", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("VORTEX")) {
      const pIdx = nextPane++;
      const vx = calcVortex(candles, 14);
      addLine(vx.viPlus, "#089981", { paneIndex: pIdx, lineWidth: 1 });
      addLine(vx.viMinus, "#f23645", { paneIndex: pIdx, lineWidth: 1 });
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("VOL") || activeIndicators.includes("VOL_24H") || activeIndicators.includes("PVO")) {
      const pIdx = nextPane++;
      addHist(calcVolumeProxy(candles), pIdx);
      setPaneHeight(pIdx);
    }
    if (activeIndicators.includes("OBV") || activeIndicators.includes("AD") || activeIndicators.includes("CMF") || activeIndicators.includes("CHAIKIN_OSC") || activeIndicators.includes("MFI")) {
      const pIdx = nextPane++;
      addLine(calcOBV(candles), "#2962ff", { paneIndex: pIdx });
      setPaneHeight(pIdx);
    }
  }, [candlesVersion, candles.length, activeIndicators]);

  // Entry / SL / TP PriceLines
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    for (const pl of priceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // ignore
      }
    }
    priceLinesRef.current = [];

    for (const pos of displayedPositions) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: pos.open_price,
          color: pos.side === "BUY" ? "#089981" : "#f23645",
          lineWidth: 2,
          lineStyle: 0,
          axisLabelVisible: true,
          title: `${pos.side} ${pos.lot}`,
        })
      );
      if (selectedOrderId === pos.id) {
        if (pos.sl !== null) {
          priceLinesRef.current.push(
            series.createPriceLine({
              price: pos.sl,
              color: "#f23645",
              lineWidth: 1,
              lineStyle: 2,
              axisLabelVisible: true,
              title: "SL Limit",
            })
          );
        }
        if (pos.tp !== null) {
          priceLinesRef.current.push(
            series.createPriceLine({
              price: pos.tp,
              color: "#089981",
              lineWidth: 1,
              lineStyle: 2,
              axisLabelVisible: true,
              title: "TP Limit",
            })
          );
        }
      }
    }

    if (!focusedPeer) {
      for (const ord of pendingOrders) {
        priceLinesRef.current.push(
          series.createPriceLine({
            price: ord.trigger_price,
            color: "#f59e0b",
            lineWidth: 1,
            lineStyle: 1,
            axisLabelVisible: true,
            title: `${ord.order_type.replace("_", " ")} ${ord.lot}`,
          })
        );
        if (selectedOrderId === ord.id) {
          if (ord.sl !== null) {
            priceLinesRef.current.push(
              series.createPriceLine({
                price: ord.sl,
                color: "#f23645",
                lineWidth: 1,
                lineStyle: 2,
                axisLabelVisible: true,
                title: "SL Limit",
              })
            );
          }
          if (ord.tp !== null) {
            priceLinesRef.current.push(
              series.createPriceLine({
                price: ord.tp,
                color: "#089981",
                lineWidth: 1,
                lineStyle: 2,
                axisLabelVisible: true,
                title: "TP Limit",
              })
            );
          }
        }
      }
    }
  }, [displayedPositions, pendingOrders, focusedPeer, chartType, selectedOrderId]);

  // Coordinate helpers with unlimited future/past logical extrapolation + Magnet Mode snap
  const clientToChartPoint = (
    clientX: number,
    clientY: number,
    allowSnap = true
  ): DrawingPoint | null => {
    if (!chartRef.current || !candleSeriesRef.current || !containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    let time = chartRef.current.timeScale().coordinateToTime(x);
    if (time === null) {
      const logical = chartRef.current.timeScale().coordinateToLogical(x);
      const list = candlesRef.current;
      if (logical !== null && list.length > 0) {
        const lastIdx = list.length - 1;
        const lastTime = list[lastIdx].time;
        const step = TIMEFRAME_SECONDS[timeframeRef.current];
        time = Math.round(lastTime + (logical - lastIdx) * step) as any;
      }
    }

    const rawPrice = candleSeriesRef.current.coordinateToPrice(y);
    if (time === null || rawPrice === null) return null;
    let price = Number(rawPrice);

    if (allowSnap && magnetRef.current) {
      const candle = candlesRef.current.find((c) => c.time === Number(time));
      if (candle) {
        const candidates = [candle.open, candle.high, candle.low, candle.close];
        let bestPrice = price;
        let bestDist = 30;
        for (const cp of candidates) {
          const cy = candleSeriesRef.current.priceToCoordinate(cp);
          if (cy !== null) {
            const dist = Math.abs(cy - y);
            if (dist < bestDist) {
              bestDist = dist;
              bestPrice = cp;
            }
          }
        }
        price = bestPrice;
      }
    }

    return { time: Number(time), price: Number(price) };
  };

  const toXY = (pt: DrawingPoint): { x: number; y: number } | null => {
    if (!chartRef.current || !candleSeriesRef.current) return null;
    let x = chartRef.current.timeScale().timeToCoordinate(pt.time as any);
    if (x === null) {
      const list = candlesRef.current;
      if (list.length > 0) {
        const lastIdx = list.length - 1;
        const lastTime = list[lastIdx].time;
        const step = TIMEFRAME_SECONDS[timeframeRef.current];
        const logical = lastIdx + (pt.time - lastTime) / step;
        x = chartRef.current.timeScale().logicalToCoordinate(logical as any);
      }
    }
    const y = candleSeriesRef.current.priceToCoordinate(pt.price);
    if (x === null || y === null) return null;
    return { x, y };
  };

  const findAnchorHit = (
    x: number,
    y: number
  ): { drawingId: string; pointIndex: number } | null => {
    if (!selectedDrawing) return null;
    for (let idx = 0; idx < selectedDrawing.points.length; idx++) {
      const p = toXY(selectedDrawing.points[idx]);
      if (p && Math.hypot(x - p.x, y - p.y) <= 10) {
        return { drawingId: selectedDrawing.id, pointIndex: idx };
      }
    }
    return null;
  };

  const findHitDrawing = (x: number, y: number): string | null => {
    for (let i = displayedDrawings.length - 1; i >= 0; i--) {
      const d = displayedDrawings[i];
      if ((d.tool === "hline" || d.tool === "hray" || d.tool === "crossline" || d.tool === "anchored_vwap" || d.tool === "anchored_vp" || d.tool === "arrow_up" || d.tool === "arrow_down") && d.points[0]) {
        const p = toXY(d.points[0]);
        if (d.tool === "hline" && p && Math.abs(y - p.y) <= 8) return d.id;
        if (d.tool === "hray" && p && x >= p.x - 6 && Math.abs(y - p.y) <= 8) return d.id;
        if (d.tool === "crossline" && p && (Math.abs(y - p.y) <= 8 || Math.abs(x - p.x) <= 8)) return d.id;
        if ((d.tool === "anchored_vwap" || d.tool === "anchored_vp" || d.tool === "arrow_up" || d.tool === "arrow_down") && p && Math.hypot(x - p.x, y - p.y) <= 24) return d.id;
      } else if (d.tool === "vline" && d.points[0]) {
        const p = toXY(d.points[0]);
        if (p && Math.abs(x - p.x) <= 8) return d.id;
      } else if (
        (d.tool === "text" ||
          d.tool === "note" ||
          d.tool === "price_note" ||
          d.tool === "pin" ||
          d.tool === "table" ||
          d.tool === "callout" ||
          d.tool === "comment" ||
          d.tool === "price_label" ||
          d.tool === "signpost" ||
          d.tool === "flag_mark" ||
          d.tool === "image" ||
          d.tool === "post" ||
          d.tool === "idea") &&
        d.points[0]
      ) {
        const p = toXY(d.points[0]);
        const hitW = d.tool === "image" || d.tool === "table" ? 130 : 75;
        const hitH = d.tool === "image" || d.tool === "table" ? 90 : 28;
        if (p && Math.abs(x - p.x) <= hitW && Math.abs(y - p.y) <= hitH) return d.id;
      } else if (
        (d.tool === "brush" || d.tool === "highlighter" || d.tool === "path" || d.tool === "polyline" || d.tool in PATTERN_LABELS) &&
        d.points.length >= 2
      ) {
        for (let k = 1; k < d.points.length; k++) {
          const p1 = toXY(d.points[k - 1]);
          const p2 = toXY(d.points[k]);
          if (p1 && p2 && pointToSegmentDist(x, y, p1.x, p1.y, p2.x, p2.y) <= 8) {
            return d.id;
          }
        }
      } else if (d.points.length >= 2) {
        const p1 = toXY(d.points[0]);
        const p2 = toXY(d.points[1]);
        if (!p1 || !p2) continue;
        if (
          d.tool === "trendline" ||
          d.tool === "ray" ||
          d.tool === "infoline" ||
          d.tool === "extended" ||
          d.tool === "trendangle" ||
          d.tool === "channel" ||
          d.tool === "fib" ||
          d.tool === "fib_ext" ||
          d.tool === "fib_channel" ||
          d.tool === "fib_fan" ||
          d.tool === "pitchfan" ||
          d.tool === "gann_fan"
        ) {
          if (pointToSegmentDist(x, y, p1.x, p1.y, p2.x, p2.y) <= 10) return d.id;
          if ((d.tool === "channel" || d.tool === "fib_channel") && d.points[2]) {
            const p3 = toXY(d.points[2]);
            if (p3) {
              const dy = p3.y - p1.y;
              if (pointToSegmentDist(x, y, p1.x, p1.y + dy, p2.x, p2.y + dy) <= 10) return d.id;
            }
          }
        } else {
          const minX = Math.min(p1.x, p2.x) - 6;
          const maxX = Math.max(p1.x, p2.x) + 6;
          const minY = Math.min(p1.y, p2.y) - 6;
          const maxY = Math.max(p1.y, p2.y) + 6;
          if (x >= minX && x <= maxX && y >= minY && y <= maxY) return d.id;
        }
      }
    }
    return null;
  };

  const commitTwoPointDrawing = (p1: DrawingPoint, p2: DrawingPoint) => {
    if (
      activeTool === "cursor" ||
      activeTool === "crosshair" ||
      activeTool === "hline" ||
      activeTool === "hray" ||
      activeTool === "vline" ||
      activeTool === "crossline" ||
      activeTool === "anchored_vwap" ||
      activeTool === "anchored_vp" ||
      activeTool === "arrow_up" ||
      activeTool === "arrow_down" ||
      activeTool === "pin" ||
      activeTool === "table" ||
      activeTool === "price_label" ||
      activeTool === "signpost" ||
      activeTool === "flag_mark" ||
      activeTool === "image" ||
      activeTool === "brush" ||
      activeTool === "highlighter" ||
      activeTool === "text" ||
      activeTool === "note" ||
      activeTool === "price_note" ||
      activeTool === "callout" ||
      activeTool === "comment" ||
      activeTool === "post" ||
      activeTool === "idea"
    ) {
      return;
    }
    const newId = `DRW-${Date.now()}`;
    const dt = p2.time - p1.time;
    const dp = p2.price - p1.price;
    const lerpPt = (ft: number, fp: number): DrawingPoint => ({
      time: Math.round(p1.time + dt * ft),
      price: Number((p1.price + dp * fp).toFixed(2)),
    });
    const points =
      activeTool === "channel" || activeTool === "fib_channel"
        ? [p1, p2, { time: p1.time, price: Number((p1.price + 6).toFixed(2)) }]
        : activeTool === "triangle"
          ? [p1, lerpPt(0.5, 1), { time: p2.time, price: p1.price }]
          : activeTool === "path" || activeTool === "polyline"
            ? [p1, lerpPt(0.35, 0.8), lerpPt(0.7, 0.2), p2]
            : activeTool === "arc" || activeTool === "curve"
              ? [p1, p2, lerpPt(0.5, 0.9)]
              : activeTool === "rotated_rect"
                ? [p1, p2, lerpPt(0.2, 0.85)]
                : activeTool in PATTERN_LABELS
                  ? buildPatternPoints(activeTool, p1, p2)
                  : [p1, p2];
    addDrawing({
      id: newId,
      tool: activeTool,
      points,
      color:
        activeTool === "short"
          ? "#f23645"
          : activeTool === "long"
            ? "#089981"
            : activeTool === "measure"
              ? "#f59e0b"
              : "#2962ff",
      lineWidth: 2,
      lineStyle: "solid",
      fillOpacity: 0.16,
    });
    setDraftStart(null);
    setDraftEnd(null);
    setSelectedDrawingId(newId);
    setActiveTool("crosshair");
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      rightPanRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      return;
    }

    if (e.button !== 0 || focusedPeer || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const pt = clientToChartPoint(
      e.clientX,
      e.clientY,
      activeTool !== "brush" && activeTool !== "highlighter"
    );
    if (!pt) return;

    if (activeTool === "cursor" || activeTool === "crosshair") {
      const anchorHit = findAnchorHit(x, y);
      if (anchorHit && selectedDrawing) {
        editDragRef.current = {
          active: true,
          drawingId: anchorHit.drawingId,
          mode: "resize",
          pointIndex: anchorHit.pointIndex,
          startPt: pt,
          origPoints: selectedDrawing.points.map((p) => ({ ...p })),
        };
        return;
      }

      const hitId = findHitDrawing(x, y);
      setSelectedDrawingId(hitId);
      if (hitId) {
        const target = drawings.find((d) => d.id === hitId);
        if (target) {
          editDragRef.current = {
            active: true,
            drawingId: hitId,
            mode: "move",
            pointIndex: 0,
            startPt: pt,
            origPoints: target.points.map((p) => ({ ...p })),
          };
        }
      }
      return;
    }

    if (
      activeTool === "text" ||
      activeTool === "note" ||
      activeTool === "price_note" ||
      activeTool === "callout" ||
      activeTool === "comment" ||
      activeTool === "post" ||
      activeTool === "idea"
    ) {
      setTextInputPos({ pt, x, y, tool: activeTool });
      setTextValue("");
      return;
    }

    if (activeTool === "image") {
      pendingImagePtRef.current = pt;
      imageInputRef.current?.click();
      return;
    }

    if (activeTool === "brush" || activeTool === "highlighter") {
      brushPtsRef.current = [pt];
      setDraftBrush([pt]);
      return;
    }

    if (
      activeTool === "hline" ||
      activeTool === "hray" ||
      activeTool === "vline" ||
      activeTool === "crossline" ||
      activeTool === "anchored_vwap" ||
      activeTool === "anchored_vp" ||
      activeTool === "arrow_up" ||
      activeTool === "arrow_down" ||
      activeTool === "pin" ||
      activeTool === "table" ||
      activeTool === "price_label" ||
      activeTool === "signpost" ||
      activeTool === "flag_mark"
    ) {
      const newId = `DRW-${Date.now()}`;
      addDrawing({
        id: newId,
        tool: activeTool,
        points: [pt],
        color:
          activeTool === "arrow_up"
            ? "#089981"
            : activeTool === "arrow_down"
              ? "#f23645"
              : "#2962ff",
        lineWidth: 2,
        lineStyle: "solid",
        text: activeTool === "price_label" ? formatPrice(pt.price) : undefined,
      });
      setSelectedDrawingId(newId);
      setActiveTool("crosshair");
      return;
    }

    if (draftStart) {
      commitTwoPointDrawing(draftStart, pt);
      return;
    }

    drawDragRef.current = {
      active: true,
      startPt: pt,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    setDraftStart(pt);
    setDraftEnd(pt);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingPendingDraft && pendingDraft && candleSeriesRef.current && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const rawPrice = candleSeriesRef.current.coordinateToPrice(y);
      if (rawPrice !== null) {
        setPendingDraft({
          ...pendingDraft,
          triggerPrice: Number(Number(rawPrice).toFixed(2)),
        });
      }
      return;
    }

    if (posDrag && candleSeriesRef.current && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const rawPrice = candleSeriesRef.current.coordinateToPrice(y);
      if (rawPrice !== null) {
        setPosDrag((prev) => (prev ? { ...prev, price: Number(Number(rawPrice).toFixed(2)) } : null));
      }
      return;
    }

    if (rightPanRef.current.active && chartRef.current) {
      const dx = e.clientX - rightPanRef.current.lastX;
      const dy = e.clientY - rightPanRef.current.lastY;
      rightPanRef.current.lastX = e.clientX;
      rightPanRef.current.lastY = e.clientY;

      const ts = chartRef.current.timeScale();
      const range = ts.getVisibleLogicalRange();
      if (range && containerRef.current) {
        const width = Math.max(1, containerRef.current.clientWidth - 60);
        const barsVisible = range.to - range.from;
        const deltaBars = (dx / width) * barsVisible;
        ts.setVisibleLogicalRange({
          from: range.from - deltaBars,
          to: range.to - deltaBars,
        });
      }

      if (dy !== 0 && containerRef.current) {
        const ps = chartRef.current.priceScale("right");
        const priceRange = ps.getVisibleRange();
        if (priceRange) {
          const paneHeight = Math.max(
            1,
            chartRef.current.panes()[0]?.getHeight?.() ?? containerRef.current.clientHeight
          );
          const span = priceRange.to - priceRange.from;
          const deltaPrice = (dy / paneHeight) * span;
          ps.applyOptions({ autoScale: false });
          ps.setVisibleRange({
            from: priceRange.from + deltaPrice,
            to: priceRange.to + deltaPrice,
          });
        }
      }
      setOverlayVersion((v) => v + 1);
      return;
    }

    if (editDragRef.current?.active) {
      const pt = clientToChartPoint(e.clientX, e.clientY, editDragRef.current.mode === "resize");
      if (!pt) return;
      const drag = editDragRef.current;

      if (drag.mode === "resize") {
        const nextPts = drag.origPoints.map((p, idx) =>
          idx === drag.pointIndex ? pt : p
        );
        updateDrawing(drag.drawingId, { points: nextPts });
      } else {
        const dt = pt.time - drag.startPt.time;
        const dp = pt.price - drag.startPt.price;
        const nextPts = drag.origPoints.map((p) => ({
          time: p.time + dt,
          price: p.price + dp,
        }));
        updateDrawing(drag.drawingId, { points: nextPts });
      }
      return;
    }

    if ((activeTool === "brush" || activeTool === "highlighter") && brushPtsRef.current.length > 0) {
      const pt = clientToChartPoint(e.clientX, e.clientY, false);
      if (pt) {
        brushPtsRef.current = [...brushPtsRef.current, pt];
        setDraftBrush(brushPtsRef.current);
      }
      return;
    }

    if (drawDragRef.current.active || draftStart) {
      if (
        drawDragRef.current.active &&
        Math.hypot(e.clientX - drawDragRef.current.startX, e.clientY - drawDragRef.current.startY) > 6
      ) {
        drawDragRef.current.moved = true;
      }
      const pt = clientToChartPoint(e.clientX, e.clientY, true);
      if (pt) setDraftEnd(pt);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 0 && draggingPendingDraft) {
      setDraggingPendingDraft(false);
      return;
    }

    if (e.button === 0 && posDrag) {
      if (posDrag.isPending) {
        const targetOrd = pendingOrders.find((o) => o.id === posDrag.posId);
        if (targetOrd) {
          const dragPrice = posDrag.price;
          const isBuy = targetOrd.order_type.startsWith("BUY");
          const isTp =
            posDrag.mode === "tp"
              ? true
              : posDrag.mode === "sl"
                ? false
                : isBuy
                  ? dragPrice >= targetOrd.trigger_price
                  : dragPrice <= targetOrd.trigger_price;
          const nextSl = isTp ? targetOrd.sl : dragPrice;
          const nextTp = isTp ? dragPrice : targetOrd.tp;
          void modifyPendingOrder(targetOrd.id, nextSl, nextTp);
        }
      } else {
        const targetPos = positions.find((p) => p.id === posDrag.posId);
        if (targetPos) {
          const dragPrice = posDrag.price;
          let isTp: boolean;
          if (posDrag.mode === "tp") isTp = true;
          else if (posDrag.mode === "sl") isTp = false;
          else {
            isTp =
              targetPos.side === "BUY"
                ? dragPrice >= targetPos.open_price
                : dragPrice <= targetPos.open_price;
          }
          const nextSl = isTp ? targetPos.sl : dragPrice;
          const nextTp = isTp ? dragPrice : targetPos.tp;
          void modifyPosition(targetPos.id, nextSl, nextTp);
        }
      }
      setPosDrag(null);
      return;
    }

    if (e.button === 2) {
      rightPanRef.current.active = false;
      return;
    }

    if (e.button === 0 && editDragRef.current?.active) {
      editDragRef.current = null;
      return;
    }

    if (
      e.button === 0 &&
      (activeTool === "brush" || activeTool === "highlighter") &&
      brushPtsRef.current.length > 1
    ) {
      const newId = `DRW-${Date.now()}`;
      addDrawing({
        id: newId,
        tool: activeTool,
        points: brushPtsRef.current,
        color: activeTool === "highlighter" ? "#f59e0b" : "#2962ff",
        lineWidth: activeTool === "highlighter" ? 10 : 2,
        lineStyle: "solid",
      });
      brushPtsRef.current = [];
      setDraftBrush([]);
      setSelectedDrawingId(newId);
      setActiveTool("crosshair");
      return;
    }

    if (e.button === 0 && drawDragRef.current.active) {
      const startPt = drawDragRef.current.startPt;
      const moved = drawDragRef.current.moved;
      drawDragRef.current.active = false;

      if (moved && startPt) {
        const endPt = clientToChartPoint(e.clientX, e.clientY, true) ?? draftEnd;
        if (endPt) commitTwoPointDrawing(startPt, endPt);
      }
    }
  };

  const renderDrawing = (d: DrawingObject, isDraft = false) => {
    const selected = d.id === selectedDrawingId;
    const strokeColor = d.color || "#2962ff";
    const width = d.lineWidth ?? 2;
    const dash = isDraft ? "4 3" : styleToDashArray(d.lineStyle);

    if (d.tool === "hray" && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          <line x1={p.x} x2="100%" y1={p.y} y2={p.y} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
          <circle cx={p.x} cy={p.y} r={selected ? 5 : 3} fill="#131722" stroke={selected ? "#ffffff" : strokeColor} strokeWidth={2} />
          <text x={p.x + 8} y={p.y - 4} fill={strokeColor} fontSize={10} fontWeight="bold">
            {formatPrice(d.points[0].price)}
          </text>
        </g>
      );
    }
    if (d.tool === "crossline" && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          <line x1={0} x2="100%" y1={p.y} y2={p.y} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
          <line x1={p.x} x2={p.x} y1={0} y2="100%" stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
          <circle cx={p.x} cy={p.y} r={selected ? 5 : 3} fill="#131722" stroke={selected ? "#ffffff" : strokeColor} strokeWidth={2} />
        </g>
      );
    }
    if (d.tool === "hline" && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          <line x1={0} x2="100%" y1={p.y} y2={p.y} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
          <text x={8} y={p.y - 4} fill={strokeColor} fontSize={10} fontWeight="bold">
            {formatPrice(d.points[0].price)}
          </text>
          {selected && <circle cx={80} cy={p.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />}
        </g>
      );
    }
    if (d.tool === "anchored_vwap" && d.points[0]) {
      const p0 = toXY(d.points[0]);
      if (!p0) return null;
      const slice = candlesRef.current.filter((c) => c.time >= d.points[0].time);
      let cumPV = 0;
      let cumV = 0;
      const vwapPts: string[] = [];
      for (const c of slice) {
        const tp = (c.high + c.low + c.close) / 3;
        const vol = Math.max(0.1, c.high - c.low);
        cumPV += tp * vol;
        cumV += vol;
        const xy = toXY({ time: c.time, price: cumPV / cumV });
        if (xy) vwapPts.push(`${xy.x.toFixed(1)},${xy.y.toFixed(1)}`);
      }
      return (
        <g key={d.id}>
          {vwapPts.length >= 2 && (
            <polyline fill="none" stroke={strokeColor} strokeWidth={selected ? width + 1 : width} points={vwapPts.join(" ")} />
          )}
          <circle cx={p0.x} cy={p0.y} r={5} fill="#131722" stroke={selected ? "#ffffff" : strokeColor} strokeWidth={2} />
          <text x={p0.x + 8} y={p0.y - 6} fill={strokeColor} fontSize={10} fontWeight="bold">
            AVWAP
          </text>
        </g>
      );
    }

    if (d.tool === "anchored_vp" && d.points[0]) {
      const p0 = toXY(d.points[0]);
      if (!p0) return null;
      const slice = candlesRef.current.filter((c) => c.time >= d.points[0].time);
      const lo = slice.length > 0 ? Math.min(...slice.map((c) => c.low)) : d.points[0].price - 10;
      const hi = slice.length > 0 ? Math.max(...slice.map((c) => c.high)) : d.points[0].price + 10;
      const buckets = 16;
      const counts = new Array(buckets).fill(0);
      const span = Math.max(0.1, hi - lo);
      for (const c of slice) {
        const idx = Math.min(buckets - 1, Math.max(0, Math.floor(((c.close - lo) / span) * buckets)));
        counts[idx] += Math.max(1, c.high - c.low);
      }
      const maxC = Math.max(1, ...counts);
      const yTop = toXY({ time: d.points[0].time, price: hi })?.y ?? p0.y - 80;
      const yBot = toXY({ time: d.points[0].time, price: lo })?.y ?? p0.y + 80;
      const rowH = Math.max(2, (yBot - yTop) / buckets);
      return (
        <g key={d.id}>
          <line x1={p0.x} y1={yTop} x2={p0.x} y2={yBot} stroke={strokeColor} strokeWidth={1.5} strokeDasharray="3 3" />
          {counts.map((cnt, idx) => {
            const bw = (cnt / maxC) * 90;
            const by = yBot - (idx + 1) * rowH;
            return (
              <rect key={idx} x={p0.x} y={by} width={bw} height={Math.max(1, rowH - 1)} fill={strokeColor} fillOpacity={0.55} />
            );
          })}
          <circle cx={p0.x} cy={p0.y} r={5} fill="#131722" stroke={selected ? "#ffffff" : strokeColor} strokeWidth={2} />
        </g>
      );
    }

    if (d.tool === "vline" && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          <line x1={p.x} x2={p.x} y1={0} y2="100%" stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
          {selected && <circle cx={p.x} cy={80} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />}
        </g>
      );
    }
    if (
      (d.tool === "text" ||
        d.tool === "note" ||
        d.tool === "price_note" ||
        d.tool === "callout" ||
        d.tool === "comment" ||
        d.tool === "price_label" ||
        d.tool === "post" ||
        d.tool === "idea") &&
      d.points[0]
    ) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      const label =
        d.tool === "price_label"
          ? formatPrice(d.points[0].price)
          : d.tool === "price_note"
            ? `${formatPrice(d.points[0].price)} · ${d.text || "Note"}`
            : d.tool === "idea"
              ? `💡 ${d.text || "Trading Idea"}`
              : d.tool === "post"
                ? `𝕏 ${d.text || "Post"}`
                : d.text || "Note";
      const boxW = Math.max(54, label.length * 6.8 + 16);
      const boxY = d.tool === "note" || d.tool === "price_note" || d.tool === "callout" ? p.y - 38 : p.y - 16;
      return (
        <g key={d.id}>
          {(d.tool === "note" || d.tool === "price_note") && (
            <>
              <line x1={p.x} y1={p.y} x2={p.x} y2={boxY + 22} stroke={strokeColor} strokeWidth={1.5} />
              <circle cx={p.x} cy={p.y} r={3} fill={strokeColor} />
            </>
          )}
          {d.tool === "callout" && (
            <polygon points={`${p.x},${p.y} ${p.x + 8},${boxY + 22} ${p.x + 18},${boxY + 22}`} fill={strokeColor} />
          )}
          <rect
            x={p.x - 4}
            y={boxY}
            width={boxW}
            height={22}
            rx={d.tool === "comment" ? 10 : 4}
            fill="#1e222d"
            fillOpacity={0.92}
            stroke={selected ? "#ffffff" : strokeColor}
            strokeWidth={1.5}
          />
          <text x={p.x + 4} y={boxY + 15} fill={strokeColor === "#ffffff" ? "#ffffff" : "#d1d4dc"} fontSize={11} fontWeight="600">
            {label}
          </text>
        </g>
      );
    }
    if ((d.tool === "pin" || d.tool === "signpost" || d.tool === "flag_mark") && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          {d.tool === "pin" && (
            <>
              <path d={`M ${p.x} ${p.y} C ${p.x - 9} ${p.y - 10}, ${p.x - 9} ${p.y - 22}, ${p.x} ${p.y - 22} C ${p.x + 9} ${p.y - 22}, ${p.x + 9} ${p.y - 10}, ${p.x} ${p.y} Z`} fill={strokeColor} stroke={selected ? "#ffffff" : strokeColor} strokeWidth={1.5} />
              <circle cx={p.x} cy={p.y - 15} r={3} fill="#131722" />
            </>
          )}
          {d.tool === "signpost" && (
            <>
              <line x1={p.x} y1={p.y} x2={p.x} y2={p.y - 14} stroke={strokeColor} strokeWidth={2} />
              <circle cx={p.x} cy={p.y - 20} r={8} fill="#1e222d" stroke={selected ? "#ffffff" : strokeColor} strokeWidth={2} />
              <text x={p.x} y={p.y - 16} textAnchor="middle" fill="#f59e0b" fontSize={10}>★</text>
            </>
          )}
          {d.tool === "flag_mark" && (
            <>
              <line x1={p.x} y1={p.y} x2={p.x} y2={p.y - 24} stroke={strokeColor} strokeWidth={2} />
              <polygon points={`${p.x},${p.y - 24} ${p.x + 16},${p.y - 19} ${p.x},${p.y - 14}`} fill={strokeColor} stroke={selected ? "#ffffff" : strokeColor} strokeWidth={1} />
            </>
          )}
        </g>
      );
    }
    if (d.tool === "table" && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          <rect x={p.x} y={p.y} width={150} height={66} rx={4} fill="#1e222d" fillOpacity={0.92} stroke={selected ? "#ffffff" : strokeColor} strokeWidth={1.5} />
          <line x1={p.x} y1={p.y + 22} x2={p.x + 150} y2={p.y + 22} stroke="#2a2e39" strokeWidth={1} />
          <line x1={p.x} y1={p.y + 44} x2={p.x + 150} y2={p.y + 44} stroke="#2a2e39" strokeWidth={1} />
          <line x1={p.x + 75} y1={p.y} x2={p.x + 75} y2={p.y + 66} stroke="#2a2e39" strokeWidth={1} />
          <text x={p.x + 8} y={p.y + 15} fill="#787b86" fontSize={10}>Pair</text>
          <text x={p.x + 83} y={p.y + 15} fill="#ffffff" fontSize={10} fontWeight="bold">XAUUSD</text>
          <text x={p.x + 8} y={p.y + 37} fill="#787b86" fontSize={10}>Level</text>
          <text x={p.x + 83} y={p.y + 37} fill="#089981" fontSize={10} fontWeight="bold">{formatPrice(d.points[0].price)}</text>
          <text x={p.x + 8} y={p.y + 59} fill="#787b86" fontSize={10}>Bias</text>
          <text x={p.x + 83} y={p.y + 59} fill="#2962ff" fontSize={10} fontWeight="bold">{timeframe.toUpperCase()}</text>
        </g>
      );
    }
    if (d.tool === "image" && d.points[0] && d.text) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      return (
        <g key={d.id}>
          <rect x={p.x - 2} y={p.y - 2} width={164} height={114} rx={4} fill="none" stroke={selected ? "#ffffff" : strokeColor} strokeWidth={selected ? 2 : 1} />
          <image href={d.text} x={p.x} y={p.y} width={160} height={110} preserveAspectRatio="xMidYMid meet" />
        </g>
      );
    }
    if ((d.tool === "arrow_up" || d.tool === "arrow_down") && d.points[0]) {
      const p = toXY(d.points[0]);
      if (!p) return null;
      const isUp = d.tool === "arrow_up";
      const pts = isUp
        ? `${p.x},${p.y - 14} ${p.x - 10},${p.y} ${p.x - 4},${p.y} ${p.x - 4},${p.y + 12} ${p.x + 4},${p.y + 12} ${p.x + 4},${p.y} ${p.x + 10},${p.y}`
        : `${p.x},${p.y + 14} ${p.x - 10},${p.y} ${p.x - 4},${p.y} ${p.x - 4},${p.y - 12} ${p.x + 4},${p.y - 12} ${p.x + 4},${p.y} ${p.x + 10},${p.y}`;
      return (
        <g key={d.id}>
          <polygon points={pts} fill={strokeColor} stroke={selected ? "#ffffff" : strokeColor} strokeWidth={1.5} />
        </g>
      );
    }
    if ((d.tool === "brush" || d.tool === "highlighter") && d.points.length >= 2) {
      const coords = d.points.map(toXY).filter((pt): pt is { x: number; y: number } => pt !== null);
      if (coords.length < 2) return null;
      return (
        <polyline
          key={d.id}
          fill="none"
          stroke={selected ? "#ffffff" : strokeColor}
          strokeOpacity={d.tool === "highlighter" ? 0.42 : 1}
          strokeWidth={selected ? width + 1 : width}
          strokeDasharray={dash}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.map((c) => `${c.x},${c.y}`).join(" ")}
        />
      );
    }
    if ((d.tool === "path" || d.tool === "polyline") && d.points.length >= 2) {
      const pts = d.points.map(toXY);
      if (pts.some((p) => p === null)) return null;
      const valid = pts as { x: number; y: number }[];
      const last = valid[valid.length - 1];
      const prev = valid[valid.length - 2];
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
      return (
        <g key={d.id}>
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth={selected ? width + 1 : width}
            strokeDasharray={dash}
            points={valid.map((v) => `${v.x},${v.y}`).join(" ")}
          />
          {d.tool === "path" && (
            <polygon
              points={`${last.x},${last.y} ${last.x - 12 * Math.cos(ang - 0.4)},${last.y - 12 * Math.sin(ang - 0.4)} ${last.x - 12 * Math.cos(ang + 0.4)},${last.y - 12 * Math.sin(ang + 0.4)}`}
              fill={strokeColor}
            />
          )}
          {(selected || isDraft) &&
            valid.map((v, idx) => (
              <circle key={idx} cx={v.x} cy={v.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
            ))}
        </g>
      );
    }
    if (d.tool === "triangle" && d.points.length >= 3) {
      const p1 = toXY(d.points[0]);
      const p2 = toXY(d.points[1]);
      const p3 = toXY(d.points[2]);
      if (!p1 || !p2 || !p3) return null;
      return (
        <g key={d.id}>
          <polygon
            points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`}
            fill={strokeColor}
            fillOpacity={d.fillOpacity ?? 0.16}
            stroke={strokeColor}
            strokeWidth={selected ? width + 1 : width}
            strokeDasharray={dash}
          />
          {(selected || isDraft) && (
            <>
              <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              <circle cx={p3.x} cy={p3.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
            </>
          )}
        </g>
      );
    }
    if (d.tool in PATTERN_LABELS && d.points.length >= 2) {
      const pts = d.points.map(toXY);
      if (pts.some((p) => p === null)) return null;
      const valid = pts as { x: number; y: number }[];
      const labels = PATTERN_LABELS[d.tool] || [];
      return (
        <g key={d.id}>
          {(d.tool === "xabcd" || d.tool === "cypher") && valid.length >= 5 && (
            <>
              <polygon
                points={`${valid[0].x},${valid[0].y} ${valid[1].x},${valid[1].y} ${valid[2].x},${valid[2].y}`}
                fill={strokeColor}
                fillOpacity={0.14}
              />
              <polygon
                points={`${valid[2].x},${valid[2].y} ${valid[3].x},${valid[3].y} ${valid[4].x},${valid[4].y}`}
                fill={strokeColor}
                fillOpacity={0.14}
              />
              <line x1={valid[0].x} y1={valid[0].y} x2={valid[2].x} y2={valid[2].y} stroke={strokeColor} strokeWidth={1} strokeDasharray="3 3" />
              <line x1={valid[2].x} y1={valid[2].y} x2={valid[4].x} y2={valid[4].y} stroke={strokeColor} strokeWidth={1} strokeDasharray="3 3" />
            </>
          )}
          {d.tool === "triangle_pattern" && valid.length >= 4 && (
            <polygon
              points={valid.map((v) => `${v.x},${v.y}`).join(" ")}
              fill={strokeColor}
              fillOpacity={0.15}
              stroke={strokeColor}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}
          {d.tool === "head_shoulders" && valid.length >= 7 && (
            <line
              x1={valid[2].x - 20}
              y1={valid[2].y}
              x2={valid[4].x + 20}
              y2={valid[4].y}
              stroke="#f59e0b"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          )}
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth={selected ? width + 1 : width}
            strokeDasharray={dash}
            points={valid.map((v) => `${v.x},${v.y}`).join(" ")}
          />
          {valid.map((v, idx) => (
            <g key={idx}>
              {labels[idx] && (
                <text x={v.x} y={v.y - 8} textAnchor="middle" fill={strokeColor} fontSize={11} fontWeight="bold">
                  {labels[idx]}
                </text>
              )}
              {(selected || isDraft) && (
                <circle cx={v.x} cy={v.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              )}
            </g>
          ))}
        </g>
      );
    }

    if (d.points.length >= 2) {
      const p1 = toXY(d.points[0]);
      const p2 = toXY(d.points[1]);
      if (!p1 || !p2) return null;

      if (d.tool === "cyclic_lines" || d.tool === "time_cycles" || d.tool === "sine_line") {
        const dx = p2.x - p1.x || 30;
        const absDx = Math.max(12, Math.abs(dx));
        if (d.tool === "cyclic_lines") {
          const lines = [];
          for (let k = -4; k <= 12; k++) {
            lines.push(p1.x + k * dx);
          }
          return (
            <g key={d.id}>
              {lines.map((lx, idx) => (
                <line key={idx} x1={lx} y1={0} x2={lx} y2="100%" stroke={strokeColor} strokeWidth={idx === 4 || idx === 5 ? width : 1} strokeDasharray={dash} />
              ))}
              {(selected || isDraft) && (
                <>
                  <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                  <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                </>
              )}
            </g>
          );
        }
        if (d.tool === "time_cycles") {
          const r = absDx / 2;
          const arcs = [];
          for (let k = 0; k < 8; k++) {
            const sx = p1.x + k * absDx * Math.sign(dx || 1);
            arcs.push(sx);
          }
          return (
            <g key={d.id}>
              {arcs.map((sx, idx) => (
                <path
                  key={idx}
                  d={`M ${sx} ${p1.y} A ${r} ${r} 0 0 1 ${sx + absDx * Math.sign(dx || 1)} ${p1.y}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={width}
                  strokeDasharray={dash}
                />
              ))}
              {(selected || isDraft) && (
                <>
                  <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                  <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                </>
              )}
            </g>
          );
        }
        // sine_line
        const amp = Math.max(12, Math.abs(p2.y - p1.y));
        const pts: string[] = [];
        for (let px = -absDx * 2; px <= absDx * 8; px += 4) {
          const sx = p1.x + px * Math.sign(dx || 1);
          const sy = p1.y + Math.sin((px / absDx) * Math.PI * 2) * amp;
          pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
        }
        return (
          <g key={d.id}>
            <polyline fill="none" stroke={strokeColor} strokeWidth={width} strokeDasharray={dash} points={pts.join(" ")} />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "measure") {
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);
        const diff = d.points[1].price - d.points[0].price;
        const pct = (diff / d.points[0].price) * 100;
        const pips = diff * 10; // XAUUSD 0.1 = 1 pip
        const positive = diff >= 0;
        const boxColor = positive ? "#089981" : "#f23645";
        return (
          <g key={d.id}>
            <rect x={x} y={y} width={w} height={h} fill={boxColor} fillOpacity={0.18} stroke={selected ? "#ffffff" : boxColor} strokeWidth={1.5} />
            <rect x={x + w / 2 - 68} y={y + h + 4} width={136} height={22} rx={4} fill="#1e222d" stroke={boxColor} strokeWidth={1} />
            <text x={x + w / 2} y={y + h + 18} textAnchor="middle" fill="#ffffff" fontSize={10} fontWeight="bold">
              {`${diff >= 0 ? "+" : ""}${diff.toFixed(2)} (${pips.toFixed(1)}p | ${pct.toFixed(2)}%)`}
            </text>
          </g>
        );
      }

      if (d.tool === "trendline" || d.tool === "ray" || d.tool === "extended" || d.tool === "infoline" || d.tool === "trendangle") {
        let x1 = p1.x;
        let y1 = p1.y;
        let x2 = p2.x;
        let y2 = p2.y;
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy);

        if ((d.tool === "ray" || d.tool === "extended") && len > 0.5) {
          const factor = 5000 / len;
          x2 = p1.x + dx * factor;
          y2 = p1.y + dy * factor;
          if (d.tool === "extended") {
            x1 = p1.x - dx * factor;
            y1 = p1.y - dy * factor;
          }
        }

        const angleDeg = (-Math.atan2(dy, dx) * 180) / Math.PI;
        const diff = d.points[1].price - d.points[0].price;
        const pct = (diff / d.points[0].price) * 100;
        const pips = diff * 10;

        return (
          <g key={d.id}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
            {d.tool === "trendangle" && (
              <>
                <line x1={p1.x} y1={p1.y} x2={p1.x + 48} y2={p1.y} stroke="#787b86" strokeWidth={1} strokeDasharray="2 2" />
                <text x={p1.x + 28} y={p1.y - 6} fill={strokeColor} fontSize={11} fontWeight="bold">
                  {angleDeg.toFixed(1)}°
                </text>
              </>
            )}
            {d.tool === "infoline" && (
              <>
                <rect x={(p1.x + p2.x) / 2 - 74} y={(p1.y + p2.y) / 2 + 8} width={148} height={22} rx={4} fill="#1e222d" stroke={strokeColor} strokeWidth={1} />
                <text x={(p1.x + p2.x) / 2} y={(p1.y + p2.y) / 2 + 22} textAnchor="middle" fill="#ffffff" fontSize={10} fontWeight="bold">
                  {`${diff >= 0 ? "+" : ""}${diff.toFixed(2)} (${pips.toFixed(1)}p | ${pct.toFixed(2)}% | ${angleDeg.toFixed(0)}°)`}
                </text>
              </>
            )}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "channel") {
        const p3 = d.points[2] ? toXY(d.points[2]) : null;
        const offY = p3 ? p3.y - p1.y : -45;
        return (
          <g key={d.id}>
            <polygon
              points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p2.x},${p2.y + offY} ${p1.x},${p1.y + offY}`}
              fill={strokeColor}
              fillOpacity={d.fillOpacity ?? 0.14}
            />
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
            <line x1={p1.x} y1={p1.y + offY} x2={p2.x} y2={p2.y + offY} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
            <line x1={p1.x} y1={p1.y + offY / 2} x2={p2.x} y2={p2.y + offY / 2} stroke={strokeColor} strokeWidth={1} strokeDasharray="4 4" />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                {p3 && <circle cx={p3.x} cy={p3.y} r={5} fill="#2962ff" stroke="#ffffff" strokeWidth={2} />}
              </>
            )}
          </g>
        );
      }
      if (d.tool === "long" || d.tool === "short" || d.tool === "forecast") {
        const isLong = d.tool === "long" || (d.tool === "forecast" && p2.y <= p1.y);
        const x = Math.min(p1.x, p2.x);
        const w = Math.max(28, Math.abs(p2.x - p1.x));
        const entryY = (p1.y + p2.y) / 2;
        const tpY = isLong ? Math.min(p1.y, p2.y) : Math.max(p1.y, p2.y);
        const slY = isLong ? Math.max(p1.y, p2.y) : Math.min(p1.y, p2.y);
        const tpH = Math.abs(entryY - tpY);
        const slH = Math.abs(slY - entryY);
        const entryPrice = (d.points[0].price + d.points[1].price) / 2;
        const tpPrice = isLong ? Math.max(d.points[0].price, d.points[1].price) : Math.min(d.points[0].price, d.points[1].price);
        const slPrice = isLong ? Math.min(d.points[0].price, d.points[1].price) : Math.max(d.points[0].price, d.points[1].price);
        const rr = Math.abs(tpPrice - entryPrice) / Math.max(0.01, Math.abs(entryPrice - slPrice));

        return (
          <g key={d.id}>
            <rect x={x} y={Math.min(entryY, tpY)} width={w} height={tpH} fill="#089981" fillOpacity={0.22} stroke="#089981" strokeWidth={1} />
            <rect x={x} y={Math.min(entryY, slY)} width={w} height={slH} fill="#f23645" fillOpacity={0.22} stroke="#f23645" strokeWidth={1} />
            <line x1={x} y1={entryY} x2={x + w} y2={entryY} stroke={selected ? "#ffffff" : "#d1d4dc"} strokeWidth={1.5} />
            <text x={x + 6} y={entryY - 4} fill="#ffffff" fontSize={10} fontWeight="bold">
              {`R:R ${rr.toFixed(2)} | TP ${formatPrice(tpPrice)} | SL ${formatPrice(slPrice)}`}
            </text>
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "bars_pattern" || d.tool === "ghost_feed") {
        const bars = 12;
        const dx = (p2.x - p1.x) / bars;
        const dy = p2.y - p1.y;
        return (
          <g key={d.id}>
            {Array.from({ length: bars }).map((_, idx) => {
              const bx = p1.x + dx * (idx + 0.5);
              const wave = Math.sin(idx * 0.9) * 0.25 + (idx / bars);
              const by = p1.y + dy * wave;
              const bh = Math.max(6, Math.abs(dy) * 0.14);
              const up = idx % 3 !== 1;
              return (
                <g key={idx} opacity={0.75}>
                  <line x1={bx} y1={by - bh * 0.8} x2={bx} y2={by + bh * 0.8} stroke={up ? "#089981" : "#f23645"} strokeWidth={1.2} />
                  <rect x={bx - 3} y={by - bh * 0.45} width={6} height={bh * 0.9} fill={up ? "#089981" : "#f23645"} />
                </g>
              );
            })}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "sector") {
        const r = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const a1 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const a2 = a1 - Math.PI / 3;
        const x2 = p1.x + Math.cos(a2) * r;
        const y2 = p1.y + Math.sin(a2) * r;
        return (
          <g key={d.id}>
            <path
              d={`M ${p1.x} ${p1.y} L ${p2.x} ${p2.y} A ${r} ${r} 0 0 0 ${x2} ${y2} Z`}
              fill={strokeColor}
              fillOpacity={0.18}
              stroke={strokeColor}
              strokeWidth={selected ? width + 1 : width}
            />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "frvp") {
        const x = Math.min(p1.x, p2.x);
        const w = Math.max(20, Math.abs(p2.x - p1.x));
        const yTop = Math.min(p1.y, p2.y);
        const yBot = Math.max(p1.y, p2.y);
        const tMin = Math.min(d.points[0].time, d.points[1].time);
        const tMax = Math.max(d.points[0].time, d.points[1].time);
        const slice = candlesRef.current.filter((c) => c.time >= tMin && c.time <= tMax);
        const lo = Math.min(d.points[0].price, d.points[1].price);
        const hi = Math.max(d.points[0].price, d.points[1].price);
        const buckets = 16;
        const counts = new Array(buckets).fill(0);
        const span = Math.max(0.1, hi - lo);
        for (const c of slice) {
          const idx = Math.min(buckets - 1, Math.max(0, Math.floor(((c.close - lo) / span) * buckets)));
          counts[idx] += Math.max(1, c.high - c.low);
        }
        const maxC = Math.max(1, ...counts);
        const rowH = Math.max(2, (yBot - yTop) / buckets);
        return (
          <g key={d.id}>
            <rect x={x} y={yTop} width={w} height={yBot - yTop} fill={strokeColor} fillOpacity={0.05} stroke={strokeColor} strokeWidth={1} strokeDasharray="3 3" />
            {counts.map((cnt, idx) => {
              const bw = (cnt / maxC) * w * 0.85;
              const by = yBot - (idx + 1) * rowH;
              return <rect key={idx} x={x} y={by} width={bw} height={Math.max(1, rowH - 1)} fill={strokeColor} fillOpacity={0.55} />;
            })}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "price_range" || d.tool === "date_range" || d.tool === "date_price_range") {
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);
        const diff = d.points[1].price - d.points[0].price;
        const pct = (diff / d.points[0].price) * 100;
        const pips = diff * 10;
        const stepSec = TIMEFRAME_SECONDS[timeframeRef.current];
        const bars = Math.round(Math.abs(d.points[1].time - d.points[0].time) / stepSec);
        const label =
          d.tool === "price_range"
            ? `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} (${pips.toFixed(1)}p | ${pct.toFixed(2)}%)`
            : d.tool === "date_range"
              ? `${bars} bars`
              : `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} (${pips.toFixed(1)}p) · ${bars} bars`;
        return (
          <g key={d.id}>
            <rect x={x} y={y} width={Math.max(4, w)} height={Math.max(4, h)} fill={strokeColor} fillOpacity={0.14} stroke={strokeColor} strokeWidth={1.5} />
            <rect x={x + w / 2 - 84} y={y + h + 4} width={168} height={22} rx={4} fill="#1e222d" stroke={strokeColor} strokeWidth={1} />
            <text x={x + w / 2} y={y + h + 18} textAnchor="middle" fill="#ffffff" fontSize={10} fontWeight="bold">
              {label}
            </text>
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "arrow" || d.tool === "arrow_marker") {
        const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const head = d.tool === "arrow_marker" ? 16 : 11;
        return (
          <g key={d.id}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={strokeColor}
              strokeWidth={d.tool === "arrow_marker" ? width + 3 : selected ? width + 1 : width}
              strokeDasharray={dash}
            />
            <polygon
              points={`${p2.x},${p2.y} ${p2.x - head * Math.cos(ang - 0.4)},${p2.y - head * Math.sin(ang - 0.4)} ${p2.x - head * Math.cos(ang + 0.4)},${p2.y - head * Math.sin(ang + 0.4)}`}
              fill={strokeColor}
            />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "rotated_rect") {
        const p3 = d.points[2] ? toXY(d.points[2]) : null;
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const h = p3 ? (p3.x - p1.x) * nx + (p3.y - p1.y) * ny : -45;
        const c3x = p2.x + nx * h;
        const c3y = p2.y + ny * h;
        const c4x = p1.x + nx * h;
        const c4y = p1.y + ny * h;
        return (
          <g key={d.id}>
            <polygon
              points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${c3x},${c3y} ${c4x},${c4y}`}
              fill={strokeColor}
              fillOpacity={d.fillOpacity ?? 0.16}
              stroke={strokeColor}
              strokeWidth={selected ? width + 1 : width}
              strokeDasharray={dash}
            />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                {p3 && <circle cx={p3.x} cy={p3.y} r={5} fill="#2962ff" stroke="#ffffff" strokeWidth={2} />}
              </>
            )}
          </g>
        );
      }

      if (d.tool === "circle") {
        const r = Math.max(6, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        return (
          <g key={d.id}>
            <circle cx={p1.x} cy={p1.y} r={r} fill={strokeColor} fillOpacity={d.fillOpacity ?? 0.14} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "ellipse") {
        const cx = (p1.x + p2.x) / 2;
        const cy = (p1.y + p2.y) / 2;
        const rx = Math.max(4, Math.abs(p2.x - p1.x) / 2);
        const ry = Math.max(4, Math.abs(p2.y - p1.y) / 2);
        return (
          <g key={d.id}>
            <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={strokeColor} fillOpacity={d.fillOpacity ?? 0.14} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "arc" || d.tool === "curve") {
        const p3 = d.points[2] ? toXY(d.points[2]) : null;
        const cx = p3 ? p3.x : (p1.x + p2.x) / 2;
        const cy = p3 ? p3.y : Math.min(p1.y, p2.y) - 45;
        return (
          <g key={d.id}>
            <path
              d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
              fill={d.tool === "arc" ? strokeColor : "none"}
              fillOpacity={d.tool === "arc" ? 0.14 : 0}
              stroke={strokeColor}
              strokeWidth={selected ? width + 1 : width}
              strokeDasharray={dash}
            />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                {p3 && <circle cx={p3.x} cy={p3.y} r={5} fill="#2962ff" stroke="#ffffff" strokeWidth={2} />}
              </>
            )}
          </g>
        );
      }

      if (d.tool === "double_curve") {
        const mx = (p1.x + p2.x) / 2;
        return (
          <g key={d.id}>
            <path
              d={`M ${p1.x} ${p1.y} C ${mx} ${p1.y}, ${mx} ${p2.y}, ${p2.x} ${p2.y}`}
              fill="none"
              stroke={strokeColor}
              strokeWidth={selected ? width + 1 : width}
              strokeDasharray={dash}
            />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "rect") {
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);
        return (
          <g key={d.id}>
            <rect x={x} y={y} width={w} height={h} fill={strokeColor} fillOpacity={d.fillOpacity ?? 0.16} stroke={strokeColor} strokeWidth={selected ? width + 1 : width} strokeDasharray={dash} />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }
      if (d.tool === "fib" || d.tool === "fib_ext") {
        const levels =
          d.tool === "fib_ext"
            ? [0, 0.382, 0.5, 0.618, 1, 1.272, 1.618, 2.618]
            : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        const dy = p2.y - p1.y;
        const dp = d.points[1].price - d.points[0].price;
        const x1 = Math.min(p1.x, p2.x);
        const x2 = Math.max(p1.x, p2.x);
        return (
          <g key={d.id}>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#787b86" strokeWidth={1} strokeDasharray="3 3" />
            {levels.map((lvl) => {
              const y = p1.y + dy * lvl;
              const priceLvl = d.points[0].price + dp * lvl;
              return (
                <g key={lvl}>
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke={strokeColor} strokeWidth={width} strokeDasharray={dash ?? "3 3"} />
                  <text x={x1 + 4} y={y - 3} fill={strokeColor} fontSize={10}>
                    {`${(lvl * 100).toFixed(1)}% (${formatPrice(priceLvl)})`}
                  </text>
                </g>
              );
            })}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "fib_channel") {
        const p3 = d.points[2] ? toXY(d.points[2]) : null;
        const offY = p3 ? p3.y - p1.y : -45;
        const levels = [0, 0.236, 0.382, 0.5, 0.618, 1];
        return (
          <g key={d.id}>
            {levels.map((lvl) => (
              <line
                key={lvl}
                x1={p1.x}
                y1={p1.y + offY * lvl}
                x2={p2.x}
                y2={p2.y + offY * lvl}
                stroke={strokeColor}
                strokeWidth={lvl === 0 || lvl === 1 ? width : 1}
                strokeDasharray={lvl === 0 || lvl === 1 ? dash : "3 3"}
              />
            ))}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                {p3 && <circle cx={p3.x} cy={p3.y} r={5} fill="#2962ff" stroke="#ffffff" strokeWidth={2} />}
              </>
            )}
          </g>
        );
      }

      if (d.tool === "fib_timezone" || d.tool === "fib_time") {
        const ratios =
          d.tool === "fib_timezone"
            ? [0, 1, 2, 3, 5, 8, 13, 21]
            : [0, 0.382, 0.5, 0.618, 1, 1.618, 2.618];
        const dx = p2.x - p1.x || 20;
        return (
          <g key={d.id}>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#787b86" strokeWidth={1} strokeDasharray="3 3" />
            {ratios.map((r) => {
              const vx = p1.x + dx * r;
              return (
                <g key={r}>
                  <line x1={vx} y1={0} x2={vx} y2="100%" stroke={strokeColor} strokeWidth={width} strokeDasharray={dash} />
                  <text x={vx + 3} y={24} fill={strokeColor} fontSize={10}>
                    {r}
                  </text>
                </g>
              );
            })}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "fib_fan" || d.tool === "pitchfan" || d.tool === "gann_fan") {
        const ratios =
          d.tool === "gann_fan"
            ? [0.125, 0.25, 0.333, 0.5, 1, 2, 3, 4, 8]
            : [0.25, 0.382, 0.5, 0.618, 0.75, 1];
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        return (
          <g key={d.id}>
            {ratios.map((r) => {
              const tx = p1.x + dx * 4;
              const ty = p1.y + dy * r * 4;
              return (
                <line
                  key={r}
                  x1={p1.x}
                  y1={p1.y}
                  x2={tx}
                  y2={ty}
                  stroke={strokeColor}
                  strokeWidth={r === 1 ? width : 1.2}
                  strokeDasharray={r === 1 ? dash : "3 3"}
                />
              );
            })}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "fib_circles" || d.tool === "fib_arcs" || d.tool === "fib_wedge") {
        const radius = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const levels = [0.236, 0.382, 0.5, 0.618, 0.786, 1];
        return (
          <g key={d.id}>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#787b86" strokeWidth={1} strokeDasharray="3 3" />
            {levels.map((lvl) => {
              const r = radius * lvl;
              if (d.tool === "fib_arcs") {
                return (
                  <path
                    key={lvl}
                    d={`M ${p1.x - r} ${p1.y} A ${r} ${r} 0 0 1 ${p1.x + r} ${p1.y}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={width}
                    strokeDasharray={dash}
                  />
                );
              }
              if (d.tool === "fib_wedge") {
                return (
                  <path
                    key={lvl}
                    d={`M ${p1.x} ${p1.y - r} A ${r} ${r} 0 0 1 ${p1.x + r} ${p1.y}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={width}
                    strokeDasharray={dash}
                  />
                );
              }
              return (
                <circle
                  key={lvl}
                  cx={p1.x}
                  cy={p1.y}
                  r={r}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={width}
                  strokeDasharray={dash}
                />
              );
            })}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "fib_spiral") {
        const baseR = Math.max(4, Math.hypot(p2.x - p1.x, p2.y - p1.y) / 6);
        const pts: string[] = [];
        for (let a = 0; a <= Math.PI * 5; a += 0.15) {
          const r = baseR * Math.pow(1.6180339, a / (Math.PI / 2)) * 0.25;
          const sx = p1.x + Math.cos(a) * r;
          const sy = p1.y + Math.sin(a) * r;
          pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
        }
        return (
          <g key={d.id}>
            <polyline fill="none" stroke={strokeColor} strokeWidth={width} points={pts.join(" ")} />
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }

      if (d.tool === "gann_box" || d.tool === "gann_square" || d.tool === "gann_sq_fixed") {
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = d.tool === "gann_sq_fixed" ? w : Math.abs(p2.y - p1.y);
        const divs = [0.25, 0.382, 0.5, 0.618, 0.75];
        return (
          <g key={d.id}>
            <rect x={x} y={y} width={w} height={h} fill={strokeColor} fillOpacity={0.08} stroke={strokeColor} strokeWidth={width} />
            <line x1={x} y1={y} x2={x + w} y2={y + h} stroke={strokeColor} strokeWidth={1} strokeDasharray="3 3" />
            <line x1={x} y1={y + h} x2={x + w} y2={y} stroke={strokeColor} strokeWidth={1} strokeDasharray="3 3" />
            {divs.map((dv) => (
              <g key={dv}>
                <line x1={x} y1={y + h * dv} x2={x + w} y2={y + h * dv} stroke={strokeColor} strokeWidth={1} strokeOpacity={0.55} />
                <line x1={x + w * dv} y1={y} x2={x + w * dv} y2={y + h} stroke={strokeColor} strokeWidth={1} strokeOpacity={0.55} />
              </g>
            ))}
            {(d.tool === "gann_square" || d.tool === "gann_sq_fixed") && (
              <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill="none" stroke={strokeColor} strokeWidth={1} strokeDasharray="4 3" />
            )}
            {(selected || isDraft) && (
              <>
                <circle cx={p1.x} cy={p1.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
                <circle cx={p2.x} cy={p2.y} r={5} fill="#131722" stroke="#ffffff" strokeWidth={2} />
              </>
            )}
          </g>
        );
      }
    }
    return null;
  };

  const draftPreviewObj: DrawingObject | null =
    draftStart &&
    draftEnd &&
    activeTool !== "cursor" &&
    activeTool !== "crosshair" &&
    activeTool !== "hline" &&
    activeTool !== "hray" &&
    activeTool !== "vline" &&
    activeTool !== "crossline" &&
    activeTool !== "anchored_vwap" &&
    activeTool !== "anchored_vp" &&
    activeTool !== "arrow_up" &&
    activeTool !== "arrow_down" &&
    activeTool !== "brush" &&
    activeTool !== "highlighter" &&
    activeTool !== "text" &&
    activeTool !== "note" &&
    activeTool !== "price_note" &&
    activeTool !== "pin" &&
    activeTool !== "table" &&
    activeTool !== "callout" &&
    activeTool !== "comment" &&
    activeTool !== "price_label" &&
    activeTool !== "signpost" &&
    activeTool !== "flag_mark" &&
    activeTool !== "image" &&
    activeTool !== "post" &&
    activeTool !== "idea"
      ? {
          id: "draft",
          tool: activeTool,
          points:
            activeTool in PATTERN_LABELS
              ? buildPatternPoints(activeTool, draftStart, draftEnd)
              : [draftStart, draftEnd],
          color: activeTool === "short" ? "#f23645" : activeTool === "long" ? "#089981" : "#2962ff",
          lineWidth: 2,
          lineStyle: "solid",
        }
      : null;

  return (
    <div
      className={`relative flex-1 bg-[#131722] overflow-hidden ${
        activeTool === "cursor"
          ? "cursor-default"
          : activeTool === "crosshair"
            ? "cursor-crosshair"
            : "cursor-cell"
      }`}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Lightweight Charts Container */}
      <div ref={containerRef} className="w-full h-full" />

      {/* SVG Drawing Overlay */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
        {displayedDrawings.map((d) => renderDrawing(d, false))}
        {draftPreviewObj && renderDrawing(draftPreviewObj, true)}
        {draftBrush.length >= 2 &&
          renderDrawing(
            {
              id: "draft-brush",
              tool: "brush",
              points: draftBrush,
              color: "#2962ff",
              lineWidth: 2,
            },
            true
          )}
        {/* Live Pending Order Draft Line */}
        {pendingDraft && candleSeriesRef.current && (() => {
          const py = candleSeriesRef.current.priceToCoordinate(pendingDraft.triggerPrice);
          if (py === null) return null;
          const col = pendingDraft.side === "BUY" ? "#2962ff" : "#f23645";
          return (
            <line x1={0} x2="100%" y1={py} y2={py} stroke={col} strokeWidth={2} strokeDasharray="6 4" />
          );
        })()}
        {/* Live SL Limit / TP Limit Drag Preview */}
        {posDrag && candleSeriesRef.current && (() => {
          const targetObj = posDrag.isPending
            ? pendingOrders.find((o) => o.id === posDrag.posId)
            : positions.find((p) => p.id === posDrag.posId);
          const py = candleSeriesRef.current.priceToCoordinate(posDrag.price);
          if (!targetObj || py === null) return null;
          const refPrice = posDrag.isPending
            ? (targetObj as typeof pendingOrders[number]).trigger_price
            : (targetObj as typeof positions[number]).open_price;
          const isBuy = posDrag.isPending
            ? (targetObj as typeof pendingOrders[number]).order_type.startsWith("BUY")
            : (targetObj as typeof positions[number]).side === "BUY";
          const isTp =
            posDrag.mode === "tp"
              ? true
              : posDrag.mode === "sl"
                ? false
                : isBuy
                  ? posDrag.price >= refPrice
                  : posDrag.price <= refPrice;
          const col = isTp ? "#089981" : "#f23645";
          const diff = isBuy ? posDrag.price - refPrice : refPrice - posDrag.price;
          const estIdr = Math.round(diff * targetObj.lot * 100 * account.usd_idr_rate);
          return (
            <g>
              <line x1={0} x2="100%" y1={py} y2={py} stroke={col} strokeWidth={2} strokeDasharray="5 4" />
              <rect x={140} y={py - 12} width={220} height={22} rx={4} fill="#1e222d" stroke={col} strokeWidth={1.5} />
              <text x={150} y={py + 3} fill={col} fontSize={11} fontWeight="bold">
                {`${isTp ? "TP Limit" : "SL Limit"}: ${formatPrice(posDrag.price)} (${estIdr >= 0 ? "+" : ""}${formatIDR(estIdr)})`}
              </text>
            </g>
          );
        })()}
      </svg>

      {/* Pending Order Draggable Pill + YES / NO Confirmation Notification */}
      {!focusedPeer && pendingDraft && candleSeriesRef.current && (() => {
        const py = candleSeriesRef.current.priceToCoordinate(pendingDraft.triggerPrice);
        const col = pendingDraft.side === "BUY" ? "bg-[#2962ff]" : "bg-[#f23645]";
        const borderCol = pendingDraft.side === "BUY" ? "border-[#2962ff]" : "border-[#f23645]";
        return (
          <>
            {py !== null && (
              <div
                className={`absolute right-20 -translate-y-1/2 z-30 flex items-center rounded shadow-xl border ${borderCol} bg-[#1e222d] text-[11px] pointer-events-auto`}
                style={{ top: py }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setDraggingPendingDraft(true);
                }}
                title="Geser garis ke atas/bawah untuk menentukan harga order"
              >
                <span className={`px-2 py-0.5 font-bold text-white cursor-ns-resize ${col}`}>
                  {pendingDraft.orderType.replace("_", " ")} {pendingDraft.lot.toFixed(2)} @ {formatPrice(pendingDraft.triggerPrice)} ↕
                </span>
              </div>
            )}

            {/* Confirmation Notification Banner (YES / NO) */}
            <div
              className="absolute top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2 rounded-lg bg-[#1e222d] border border-[#f59e0b] shadow-2xl pointer-events-auto"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="text-xs text-white">
                Konfirmasi <strong className="text-[#f59e0b]">{pendingDraft.orderType.replace("_", " ")}</strong>{" "}
                <span className="font-mono">{pendingDraft.lot.toFixed(2)} LOT</span> @{" "}
                <span className="font-mono font-bold">{formatPrice(pendingDraft.triggerPrice)}</span> ?
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={async () => {
                    await placePendingOrder(
                      pendingDraft.orderType,
                      pendingDraft.lot,
                      pendingDraft.triggerPrice,
                      pendingDraft.sl,
                      pendingDraft.tp
                    );
                    setPendingDraft(null);
                  }}
                  className="px-3 py-1 rounded bg-[#089981] hover:bg-[#07826d] text-white text-xs font-bold cursor-pointer"
                >
                  YES
                </button>
                <button
                  onClick={() => setPendingDraft(null)}
                  className="px-3 py-1 rounded bg-[#f23645] hover:bg-[#d92d3b] text-white text-xs font-bold cursor-pointer"
                >
                  NO
                </button>
              </div>
            </div>
          </>
        );
      })()}

      {/* Interactive Entry / TP Limit / SL Limit Chart Pills (Positions + Pending Orders) */}
      {!focusedPeer && candleSeriesRef.current && (
        <div className="absolute inset-0 pointer-events-none z-20">
          {pendingOrders.map((ord) => {
            const isSel = selectedOrderId === ord.id;
            const entryY = candleSeriesRef.current?.priceToCoordinate(ord.trigger_price);
            const tpY = isSel && ord.tp !== null ? candleSeriesRef.current?.priceToCoordinate(ord.tp) : null;
            const slY = isSel && ord.sl !== null ? candleSeriesRef.current?.priceToCoordinate(ord.sl) : null;
            const isBuy = ord.order_type.startsWith("BUY");
            const calcEst = (price: number) => {
              const diff = isBuy ? price - ord.trigger_price : ord.trigger_price - price;
              return Math.round(diff * ord.lot * 100 * account.usd_idr_rate);
            };
            return (
              <React.Fragment key={ord.id}>
                {entryY !== null && entryY !== undefined && (
                  <div
                    className={`absolute right-20 -translate-y-1/2 flex items-center rounded overflow-hidden shadow-lg border bg-[#1e222d]/95 pointer-events-auto text-[10px] ${
                      isSel ? "border-amber-400 ring-1 ring-amber-400/50" : "border-amber-500/50 opacity-85 hover:opacity-100"
                    }`}
                    style={{ top: entryY }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <span
                      onClick={() => setSelectedOrderId(isSel ? null : ord.id)}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedOrderId(ord.id);
                        setPosDrag({ posId: ord.id, isPending: true, mode: "auto", price: ord.trigger_price });
                      }}
                      title="Klik untuk tampilkan SL/TP Limit, atau tarik untuk atur"
                      className="px-2 py-0.5 font-bold text-[#131722] bg-amber-400 cursor-pointer"
                    >
                      PENDING · {ord.order_type.replace("_", " ")} {ord.lot.toFixed(2)} {isSel ? "↕" : ""}
                    </span>
                    {isSel && (
                      <>
                        <button
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setPosDrag({ posId: ord.id, isPending: true, mode: "tp", price: ord.tp ?? ord.trigger_price });
                          }}
                          className="px-1.5 py-0.5 text-[#089981] hover:bg-[#089981]/20 font-semibold cursor-ns-resize border-l border-[#2a2e39]"
                        >
                          +TP Limit
                        </button>
                        <button
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setPosDrag({ posId: ord.id, isPending: true, mode: "sl", price: ord.sl ?? ord.trigger_price });
                          }}
                          className="px-1.5 py-0.5 text-[#f23645] hover:bg-[#f23645]/20 font-semibold cursor-ns-resize border-l border-[#2a2e39]"
                        >
                          +SL Limit
                        </button>
                        <button
                          onClick={() => void cancelPendingOrder(ord.id)}
                          className="px-1.5 py-0.5 text-[#787b86] hover:text-white border-l border-[#2a2e39] cursor-pointer"
                          title="Batalkan Pending Order"
                        >
                          ×
                        </button>
                      </>
                    )}
                  </div>
                )}
                {tpY !== null && tpY !== undefined && ord.tp !== null && (
                  <div
                    className="absolute right-20 -translate-y-1/2 flex items-center rounded overflow-hidden shadow border border-[#089981] bg-[#1e222d]/95 pointer-events-auto text-[10px]"
                    style={{ top: tpY }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <span
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setPosDrag({ posId: ord.id, isPending: true, mode: "tp", price: ord.tp! });
                      }}
                      className="px-2 py-0.5 text-[#089981] font-bold cursor-ns-resize"
                    >
                      TP Limit · {formatPrice(ord.tp)} ({calcEst(ord.tp) >= 0 ? "+" : ""}{formatIDR(calcEst(ord.tp))}) ↕
                    </span>
                    <button
                      onClick={() => void modifyPendingOrder(ord.id, ord.sl, null)}
                      className="px-1.5 py-0.5 text-[#787b86] hover:text-white border-l border-[#2a2e39] cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                )}
                {slY !== null && slY !== undefined && ord.sl !== null && (
                  <div
                    className="absolute right-20 -translate-y-1/2 flex items-center rounded overflow-hidden shadow border border-[#f23645] bg-[#1e222d]/95 pointer-events-auto text-[10px]"
                    style={{ top: slY }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <span
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setPosDrag({ posId: ord.id, isPending: true, mode: "sl", price: ord.sl! });
                      }}
                      className="px-2 py-0.5 text-[#f23645] font-bold cursor-ns-resize"
                    >
                      SL Limit · {formatPrice(ord.sl)} ({calcEst(ord.sl) >= 0 ? "+" : ""}{formatIDR(calcEst(ord.sl))}) ↕
                    </span>
                    <button
                      onClick={() => void modifyPendingOrder(ord.id, null, ord.tp)}
                      className="px-1.5 py-0.5 text-[#787b86] hover:text-white border-l border-[#2a2e39] cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                )}
              </React.Fragment>
            );
          })}
          {positions.map((pos) => {
            const isSel = selectedOrderId === pos.id;
            const entryY = candleSeriesRef.current?.priceToCoordinate(pos.open_price);
            const tpY = isSel && pos.tp !== null ? candleSeriesRef.current?.priceToCoordinate(pos.tp) : null;
            const slY = isSel && pos.sl !== null ? candleSeriesRef.current?.priceToCoordinate(pos.sl) : null;

            const calcEst = (price: number) => {
              const diff = pos.side === "BUY" ? price - pos.open_price : pos.open_price - price;
              return Math.round(diff * pos.lot * 100 * account.usd_idr_rate);
            };

            return (
              <React.Fragment key={pos.id}>
                {entryY !== null && entryY !== undefined && (
                  <div
                    className={`absolute right-20 -translate-y-1/2 flex items-center rounded overflow-hidden shadow-lg border bg-[#1e222d]/95 pointer-events-auto text-[10px] ${
                      isSel ? "border-white ring-1 ring-white/40" : "border-[#2a2e39] opacity-85 hover:opacity-100"
                    }`}
                    style={{ top: entryY }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <span
                      onClick={() => setSelectedOrderId(isSel ? null : pos.id)}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedOrderId(pos.id);
                        setPosDrag({ posId: pos.id, mode: "auto", price: pos.open_price });
                      }}
                      title="Klik untuk tampilkan SL/TP Limit, atau tarik untuk atur"
                      className={`px-2 py-0.5 font-bold text-white cursor-pointer ${
                        pos.side === "BUY" ? "bg-[#089981]" : "bg-[#f23645]"
                      }`}
                    >
                      {pos.side} {pos.lot.toFixed(2)} {isSel ? "↕" : ""}
                    </span>
                    {isSel && (
                      <>
                        <button
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setPosDrag({ posId: pos.id, mode: "tp", price: pos.tp ?? pos.open_price });
                          }}
                          title="Tarik ke chart untuk pasang TP Limit"
                          className="px-1.5 py-0.5 text-[#089981] hover:bg-[#089981]/20 font-semibold cursor-ns-resize border-l border-[#2a2e39]"
                        >
                          +TP Limit
                        </button>
                        <button
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setPosDrag({ posId: pos.id, mode: "sl", price: pos.sl ?? pos.open_price });
                          }}
                          title="Tarik ke chart untuk pasang SL Limit"
                          className="px-1.5 py-0.5 text-[#f23645] hover:bg-[#f23645]/20 font-semibold cursor-ns-resize border-l border-[#2a2e39]"
                        >
                          +SL Limit
                        </button>
                      </>
                    )}
                  </div>
                )}

                {tpY !== null && tpY !== undefined && pos.tp !== null && (
                  <div
                    className="absolute right-20 -translate-y-1/2 flex items-center rounded overflow-hidden shadow border border-[#089981] bg-[#1e222d]/95 pointer-events-auto text-[10px]"
                    style={{ top: tpY }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <span
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setPosDrag({ posId: pos.id, mode: "tp", price: pos.tp! });
                      }}
                      title="Geser garis TP Limit"
                      className="px-2 py-0.5 text-[#089981] font-bold cursor-ns-resize"
                    >
                      TP Limit · {formatPrice(pos.tp)} ({calcEst(pos.tp) >= 0 ? "+" : ""}{formatIDR(calcEst(pos.tp))}) ↕
                    </span>
                    <button
                      onClick={() => void modifyPosition(pos.id, pos.sl, null)}
                      className="px-1.5 py-0.5 text-[#787b86] hover:text-white border-l border-[#2a2e39] cursor-pointer"
                      title="Hapus TP Limit"
                    >
                      ×
                    </button>
                  </div>
                )}

                {slY !== null && slY !== undefined && pos.sl !== null && (
                  <div
                    className="absolute right-20 -translate-y-1/2 flex items-center rounded overflow-hidden shadow border border-[#f23645] bg-[#1e222d]/95 pointer-events-auto text-[10px]"
                    style={{ top: slY }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <span
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setPosDrag({ posId: pos.id, mode: "sl", price: pos.sl! });
                      }}
                      title="Geser garis SL Limit"
                      className="px-2 py-0.5 text-[#f23645] font-bold cursor-ns-resize"
                    >
                      SL Limit · {formatPrice(pos.sl)} ({calcEst(pos.sl) >= 0 ? "+" : ""}{formatIDR(calcEst(pos.sl))}) ↕
                    </span>
                    <button
                      onClick={() => void modifyPosition(pos.id, null, pos.tp)}
                      className="px-1.5 py-0.5 text-[#787b86] hover:text-white border-l border-[#2a2e39] cursor-pointer"
                      title="Hapus SL Limit"
                    >
                      ×
                    </button>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Hidden Image File Input for Image Tool */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const pt = pendingImagePtRef.current;
          if (!file || !pt) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") {
              const newId = `DRW-${Date.now()}`;
              addDrawing({
                id: newId,
                tool: "image",
                points: [pt],
                color: "#2962ff",
                text: reader.result,
              });
              setSelectedDrawingId(newId);
              setActiveTool("crosshair");
            }
          };
          reader.readAsDataURL(file);
          e.target.value = "";
        }}
      />

      {/* Inline Text Input Popup for Text/Note/Callout/Idea/Post Tools */}
      {textInputPos && (
        <div
          className="absolute z-30 flex items-center gap-1 bg-[#1e222d] border border-[#2962ff] rounded p-1 shadow-xl"
          style={{ left: textInputPos.x, top: textInputPos.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <input
            type="text"
            autoFocus
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && textValue.trim()) {
                const newId = `DRW-${Date.now()}`;
                addDrawing({
                  id: newId,
                  tool: textInputPos.tool,
                  points: [textInputPos.pt],
                  color: textInputPos.tool === "idea" ? "#f59e0b" : "#ffffff",
                  text: textValue.trim(),
                });
                setTextInputPos(null);
                setSelectedDrawingId(newId);
                setActiveTool("crosshair");
              } else if (e.key === "Escape") {
                setTextInputPos(null);
              }
            }}
            placeholder="Ketik catatan + Enter..."
            className="px-2 py-0.5 text-xs bg-[#131722] text-white rounded focus:outline-none w-44"
          />
        </div>
      )}

      {/* TradingView-style Top-Left HUD: One-Click Order + OHLC Bar + Active Indicators */}
      <div
        className="absolute top-2.5 left-3 z-20 flex flex-col gap-1.5 pointer-events-none"
      >
        <div className="flex items-center gap-2 pointer-events-auto" onMouseDown={(e) => e.stopPropagation()}>
          {focusedPeer ? (
            <div className="flex items-center gap-3 px-3 py-1.5 rounded bg-[#1e222d]/95 border border-[#2962ff] shadow-lg">
              <div>
                <div className="text-[11px] text-[#2962ff] font-semibold">
                  SPECTATING LIVE CHART
                </div>
                <div className="text-xs text-white font-bold">
                  {focusedPeer.nickname} · {focusedPeer.timeframe.toUpperCase()} · PnL:{" "}
                  <span
                    className={
                      focusedPeer.floatingPnlIdr >= 0 ? "text-[#089981]" : "text-[#f23645]"
                    }
                  >
                    {formatIDR(focusedPeer.floatingPnlIdr)}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setFocusedPlayerId("local")}
                className="px-2.5 py-1 rounded bg-[#2962ff] text-white text-xs font-semibold cursor-pointer"
              >
                Kembali ke Chart Saya ({account.nickname})
              </button>
            </div>
          ) : (
            <div className="flex items-center bg-[#1e222d]/90 border border-[#2a2e39] rounded overflow-hidden shadow-lg">
              <button
                onClick={() => void placeMarketOrder("SELL", Number(quickLot) || 0.01, null, null)}
                className="px-3 py-1 bg-[#f23645]/15 hover:bg-[#f23645]/30 text-[#f23645] text-left cursor-pointer transition-colors"
              >
                <div className="text-[9px] font-bold">SELL</div>
                <div className="text-xs font-mono font-bold">{formatPrice(tick.bid)}</div>
              </button>
              <div className="px-2 py-0.5 border-x border-[#2a2e39] flex flex-col items-center">
                <span className="text-[9px] text-[#787b86]">LOT</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={quickLot}
                  onChange={(e) => setQuickLot(e.target.value)}
                  className="w-11 text-center text-xs font-mono bg-transparent text-white focus:outline-none"
                />
              </div>
              <button
                onClick={() => void placeMarketOrder("BUY", Number(quickLot) || 0.01, null, null)}
                className="px-3 py-1 bg-[#2962ff]/15 hover:bg-[#2962ff]/30 text-[#2962ff] text-right cursor-pointer transition-colors"
              >
                <div className="text-[9px] font-bold">BUY</div>
                <div className="text-xs font-mono font-bold">{formatPrice(tick.ask)}</div>
              </button>
            </div>
          )}

          {/* OHLC Live HUD */}
          {hudCandle && (
            <div className="px-2 py-1 rounded bg-[#131722]/75 text-[11px] font-mono flex items-center gap-2">
              <span className="text-[#787b86]">
                O<span className="text-[#d1d4dc] ml-0.5">{formatPrice(hudCandle.open)}</span>
              </span>
              <span className="text-[#787b86]">
                H<span className="text-[#d1d4dc] ml-0.5">{formatPrice(hudCandle.high)}</span>
              </span>
              <span className="text-[#787b86]">
                L<span className="text-[#d1d4dc] ml-0.5">{formatPrice(hudCandle.low)}</span>
              </span>
              <span className="text-[#787b86]">
                C<span className="text-[#d1d4dc] ml-0.5">{formatPrice(hudCandle.close)}</span>
              </span>
              <span className={hudChange >= 0 ? "text-[#089981]" : "text-[#f23645]"}>
                {hudChange >= 0 ? "+" : ""}
                {hudChange.toFixed(2)} ({hudChangePct.toFixed(2)}%)
              </span>
            </div>
          )}
        </div>

        {/* Active Indicators Legend */}
        {activeIndicators.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-1.5 max-w-lg pointer-events-auto"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {activeIndicators.map((ind) => (
              <span
                key={ind}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1e222d]/85 border border-[#2a2e39] text-[10px] text-[#d1d4dc]"
              >
                <span>{ind}</span>
                <button
                  onClick={() => toggleIndicator(ind)}
                  className="text-[#787b86] hover:text-[#f23645] cursor-pointer"
                  title={`Hapus ${ind}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Loading Indicator */}
      {candles.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <div className="px-3 py-1.5 rounded bg-[#1e222d]/90 border border-[#2a2e39] text-xs text-[#d1d4dc]">
            Memuat chart XAUUSD ({timeframe})...
          </div>
        </div>
      )}

      {/* Floating Drawing Edit Toolbar */}
      {selectedDrawing && !focusedPeer && (
        <div
          className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#1e222d] border border-[#2a2e39] shadow-2xl"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1 pr-2 border-r border-[#2a2e39]">
            {COLOR_SWATCHES.map((col) => (
              <button
                key={col}
                onClick={() => updateDrawing(selectedDrawing.id, { color: col })}
                className={`w-4 h-4 rounded-full cursor-pointer border ${
                  selectedDrawing.color === col ? "border-white scale-110" : "border-transparent"
                }`}
                style={{ backgroundColor: col }}
                title="Ubah Warna"
              />
            ))}
          </div>

          <div className="flex items-center gap-1 pr-2 border-r border-[#2a2e39]">
            {[1, 2, 3, 4].map((w) => (
              <button
                key={w}
                onClick={() => updateDrawing(selectedDrawing.id, { lineWidth: w })}
                className={`px-1.5 py-0.5 text-[10px] rounded cursor-pointer ${
                  (selectedDrawing.lineWidth ?? 2) === w
                    ? "bg-[#2962ff] text-white font-bold"
                    : "bg-[#131722] text-[#787b86] hover:text-white"
                }`}
              >
                {w}px
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 pr-2 border-r border-[#2a2e39]">
            {(["solid", "dashed", "dotted"] as const).map((st) => (
              <button
                key={st}
                onClick={() => updateDrawing(selectedDrawing.id, { lineStyle: st })}
                className={`px-1.5 py-0.5 text-[10px] rounded capitalize cursor-pointer ${
                  (selectedDrawing.lineStyle ?? "solid") === st
                    ? "bg-[#2962ff] text-white font-bold"
                    : "bg-[#131722] text-[#787b86] hover:text-white"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <button
            onClick={() => {
              removeDrawing(selectedDrawing.id);
              setSelectedDrawingId(null);
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#f23645]/20 hover:bg-[#f23645] text-[#f23645] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>Hapus</span>
          </button>
        </div>
      )}

      {/* Auto Scale + Hint Bar */}
      <div
        className="absolute bottom-2 right-16 z-20 flex items-center gap-2"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => {
            chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
            chartRef.current?.timeScale().fitContent();
            setOverlayVersion((v) => v + 1);
          }}
          className="px-2 py-0.5 rounded bg-[#1e222d]/90 border border-[#2a2e39] hover:border-[#2962ff] text-[10px] font-semibold text-[#d1d4dc] cursor-pointer"
          title="Reset Auto Scale & Fit Chart"
        >
          Auto
        </button>
        <div className="pointer-events-none text-[10px] text-[#787b86]/80 bg-[#131722]/70 px-2 py-0.5 rounded">
          Klik Kiri: Draw / Geser & Resize · Klik Kanan Tahan: Geser Bebas (Atas/Bawah/Kiri/Kanan) · Scroll: Zoom
        </div>
      </div>
    </div>
  );
};
