export type Timeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d";

export type ChartType =
  | "bars"
  | "candles"
  | "hollow"
  | "volume_candles"
  | "line"
  | "line_markers"
  | "step_line"
  | "area"
  | "hlc_area"
  | "baseline"
  | "columns"
  | "high_low"
  | "heikin_ashi"
  | "renko"
  | "line_break"
  | "kagi";

export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TickData {
  symbol: "XAUUSD";
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  timestamp: number;
}

export interface AccountInfo {
  id: number;
  username: string;
  nickname: string;
  balance_idr: number;
  initial_balance_idr: number;
  leverage: number;
  usd_idr_rate: number;
  updated_at: string;
}

export type OrderSide = "BUY" | "SELL";
export type PendingOrderType = "BUY_LIMIT" | "SELL_LIMIT" | "BUY_STOP" | "SELL_STOP";

export interface Position {
  id: string;
  symbol: string;
  side: OrderSide;
  lot: number;
  open_price: number;
  sl: number | null;
  tp: number | null;
  margin_idr: number;
  opened_at: string;
}

export interface PendingOrder {
  id: string;
  symbol: string;
  order_type: PendingOrderType;
  lot: number;
  trigger_price: number;
  sl: number | null;
  tp: number | null;
  created_at: string;
}

export interface TradeHistory {
  id: string;
  symbol: string;
  side: OrderSide;
  lot: number;
  open_price: number;
  close_price: number;
  sl: number | null;
  tp: number | null;
  profit_idr: number;
  opened_at: string;
  closed_at: string;
  close_reason: "MANUAL" | "SL" | "TP" | "STOP_OUT";
}

export type DrawingTool =
  | "cursor"
  | "crosshair"
  | "trendline"
  | "ray"
  | "infoline"
  | "extended"
  | "trendangle"
  | "hline"
  | "hray"
  | "vline"
  | "crossline"
  | "channel"
  | "fib"
  | "fib_ext"
  | "fib_channel"
  | "fib_timezone"
  | "fib_fan"
  | "fib_time"
  | "fib_circles"
  | "fib_spiral"
  | "fib_arcs"
  | "fib_wedge"
  | "pitchfan"
  | "gann_box"
  | "gann_sq_fixed"
  | "gann_square"
  | "gann_fan"
  | "xabcd"
  | "cypher"
  | "head_shoulders"
  | "abcd"
  | "triangle_pattern"
  | "three_drives"
  | "elliott_impulse"
  | "elliott_abc"
  | "elliott_triangle"
  | "elliott_wxy"
  | "elliott_wxyxz"
  | "cyclic_lines"
  | "time_cycles"
  | "sine_line"
  | "forecast"
  | "bars_pattern"
  | "ghost_feed"
  | "sector"
  | "anchored_vwap"
  | "frvp"
  | "anchored_vp"
  | "price_range"
  | "date_range"
  | "date_price_range"
  | "highlighter"
  | "arrow_marker"
  | "arrow"
  | "arrow_up"
  | "arrow_down"
  | "rotated_rect"
  | "path"
  | "circle"
  | "ellipse"
  | "polyline"
  | "triangle"
  | "arc"
  | "curve"
  | "double_curve"
  | "note"
  | "price_note"
  | "pin"
  | "table"
  | "callout"
  | "comment"
  | "price_label"
  | "signpost"
  | "flag_mark"
  | "image"
  | "post"
  | "idea"
  | "rect"
  | "brush"
  | "text"
  | "measure"
  | "long"
  | "short";

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface DrawingObject {
  id: string;
  tool: Exclude<DrawingTool, "cursor" | "crosshair">;
  points: DrawingPoint[];
  color: string;
  lineWidth?: number;
  lineStyle?: "solid" | "dashed" | "dotted";
  fillOpacity?: number;
  text?: string;
}

export type IndicatorId = string;

export interface PeerPlayer {
  id: string;
  nickname: string;
  isLocal: boolean;
  timeframe: Timeframe;
  balanceIdr: number;
  equityIdr: number;
  floatingPnlIdr: number;
  positions: Position[];
  drawings: DrawingObject[];
  micOn: boolean;
  cameraOn: boolean;
  isSpeaking: boolean;
}
