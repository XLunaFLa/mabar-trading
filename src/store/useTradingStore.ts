import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { PeerSyncPayload, WebRTCRoomClient } from "../services/webrtcRoom";
import {
  AccountInfo,
  Candle,
  ChartType,
  DrawingObject,
  DrawingTool,
  IndicatorId,
  OrderSide,
  PeerPlayer,
  PendingOrder,
  PendingOrderType,
  Position,
  TickData,
  Timeframe,
  TradeHistory,
} from "../types/trading";

const isTauri = () =>
  typeof window !== "undefined" && Boolean((window as any).__TAURI_INTERNALS__);

interface WorkspaceState {
  drawings_json: string;
  indicators_json: string;
  timeframe: string;
  chart_type: string;
}

interface FullAccountState {
  account: AccountInfo;
  positions: Position[];
  pending_orders: PendingOrder[];
  history: TradeHistory[];
  workspace: WorkspaceState;
}

export function calcPositionPnlIdr(
  pos: Position,
  tick: TickData,
  usdIdrRate: number
): number {
  const closePrice = pos.side === "BUY" ? tick.bid : tick.ask;
  const diff = pos.side === "BUY" ? closePrice - pos.open_price : pos.open_price - closePrice;
  // XAUUSD: 1 lot = 100 oz
  const pnlUsd = diff * pos.lot * 100;
  return Math.round(pnlUsd * usdIdrRate);
}

export function calcRequiredMarginIdr(
  lot: number,
  price: number,
  leverage: number,
  usdIdrRate: number
): number {
  const notionalUsd = lot * 100 * price;
  const marginUsd = notionalUsd / leverage;
  return Math.round(marginUsd * usdIdrRate);
}

interface TradingStore {
  initialized: boolean;
  isAuthenticated: boolean;
  authError: string | null;
  isLiveFeed: boolean;
  timeframe: Timeframe;
  chartType: ChartType;
  candles: Candle[];
  candlesVersion: number;
  tick: TickData;

  account: AccountInfo;
  positions: Position[];
  pendingOrders: PendingOrder[];
  history: TradeHistory[];

  // Derived metrics
  floatingPnlIdr: number;
  usedMarginIdr: number;
  equityIdr: number;
  freeMarginIdr: number;
  marginLevelPct: number;

  // TradingView UI state
  activeTool: DrawingTool;
  magnetMode: boolean;
  activeIndicators: IndicatorId[];
  drawings: DrawingObject[];
  showOrderPanel: boolean;
  showBottomDrawer: boolean;
  bottomTab: "positions" | "orders" | "history";
  selectedOrderId: string | null;

  // Pending order chart placement preview
  pendingDraft: {
    orderType: PendingOrderType;
    side: OrderSide;
    lot: number;
    triggerPrice: number;
    sl: number | null;
    tp: number | null;
  } | null;

  // Mabar / Voice / Video state
  signalingUrl: string;
  roomCode: string | null;
  roomStatus: "disconnected" | "connecting" | "connected";
  roomError: string | null;
  mediaError: string | null;
  micOn: boolean;
  cameraOn: boolean;
  pttMode: boolean;
  pttActive: boolean;
  peers: PeerPlayer[];
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  focusedPlayerId: string; // "local" or peer.id

  // Actions
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string, nickname: string) => Promise<boolean>;
  logout: () => void;
  setTimeframe: (tf: Timeframe) => void;
  setChartType: (t: ChartType) => void;
  setCandles: (candles: Candle[], isLive: boolean) => void;
  processTick: (tick: TickData, currentBarTime: number) => void;

  updateNickname: (nickname: string) => Promise<void>;
  resetBalance: (balanceIdr: number) => Promise<void>;

  placeMarketOrder: (
    side: OrderSide,
    lot: number,
    sl: number | null,
    tp: number | null
  ) => Promise<string | null>;
  placePendingOrder: (
    orderType: PendingOrderType,
    lot: number,
    triggerPrice: number,
    sl: number | null,
    tp: number | null
  ) => Promise<string | null>;
  closePosition: (id: string, reason?: "MANUAL" | "SL" | "TP" | "STOP_OUT") => Promise<void>;
  closeAllPositions: () => Promise<void>;
  modifyPosition: (id: string, sl: number | null, tp: number | null) => Promise<void>;
  modifyPendingOrder: (id: string, sl: number | null, tp: number | null) => Promise<void>;
  cancelPendingOrder: (id: string) => Promise<void>;

  setActiveTool: (tool: DrawingTool) => void;
  toggleMagnetMode: () => void;
  toggleIndicator: (id: IndicatorId) => void;
  addDrawing: (drawing: DrawingObject) => void;
  updateDrawing: (id: string, patch: Partial<DrawingObject>) => void;
  removeDrawing: (id: string) => void;
  clearDrawings: () => void;
  setShowOrderPanel: (v: boolean) => void;
  setShowBottomDrawer: (v: boolean) => void;
  setBottomTab: (tab: "positions" | "orders" | "history") => void;
  setSelectedOrderId: (id: string | null) => void;

  setPendingDraft: (
    draft: {
      orderType: PendingOrderType;
      side: OrderSide;
      lot: number;
      triggerPrice: number;
      sl: number | null;
      tp: number | null;
    } | null
  ) => void;
  // Mabar actions
  setSignalingUrl: (url: string) => void;
  setFocusedPlayerId: (id: string) => void;
  toggleMic: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  togglePttMode: () => void;
  setPttActive: (active: boolean) => void;
  createOrJoinRoom: (code: string, signalingUrl?: string) => void;
  leaveRoom: () => void;
}

const DEFAULT_ACCOUNT: AccountInfo = {
  id: 1,
  username: "demo",
  nickname: "Trader",
  balance_idr: 10_000_000,
  initial_balance_idr: 10_000_000,
  leverage: 100,
  usd_idr_rate: 16_200,
  updated_at: new Date().toISOString(),
};

const DEFAULT_TICK: TickData = {
  symbol: "XAUUSD",
  bid: 2645.35,
  ask: 2645.65,
  mid: 2645.5,
  spread: 0.3,
  timestamp: Date.now(),
};

function recalcMetrics(
  account: AccountInfo,
  positions: Position[],
  tick: TickData
) {
  let floatingPnlIdr = 0;
  let usedMarginIdr = 0;
  for (const p of positions) {
    floatingPnlIdr += calcPositionPnlIdr(p, tick, account.usd_idr_rate);
    usedMarginIdr += p.margin_idr;
  }
  const equityIdr = account.balance_idr + floatingPnlIdr;
  const freeMarginIdr = equityIdr - usedMarginIdr;
  const marginLevelPct =
    usedMarginIdr > 0 ? (equityIdr / usedMarginIdr) * 100 : 0;
  return { floatingPnlIdr, usedMarginIdr, equityIdr, freeMarginIdr, marginLevelPct };
}

const DEFAULT_SIGNALING_URL =
  (typeof window !== "undefined" && localStorage.getItem("mabar_signaling_url")) ||
  "wss://mabar-trading-signaling.polisicuy2.workers.dev";

let lastBroadcastAt = 0;
let roomClient: WebRTCRoomClient | null = null;

function getRoomClient(
  get: () => TradingStore,
  set: (partial: Partial<TradingStore> | ((s: TradingStore) => Partial<TradingStore>)) => void
): WebRTCRoomClient {
  if (roomClient) return roomClient;

  roomClient = new WebRTCRoomClient(
    {
      onPeerConnected: (peerId, nickname) => {
        set((s) => {
          if (s.peers.some((p) => p.id === peerId)) return s;
          const nextPeer: PeerPlayer = {
            id: peerId,
            nickname,
            isLocal: false,
            timeframe: "15m",
            balanceIdr: 10_000_000,
            equityIdr: 10_000_000,
            floatingPnlIdr: 0,
            positions: [],
            drawings: [],
            micOn: false,
            cameraOn: false,
            isSpeaking: false,
          };
          return { peers: [...s.peers, nextPeer] };
        });
      },
      onPeerDisconnected: (peerId) => {
        set((s) => {
          const nextStreams = { ...s.remoteStreams };
          delete nextStreams[peerId];
          return {
            peers: s.peers.filter((p) => p.id !== peerId),
            remoteStreams: nextStreams,
            focusedPlayerId: s.focusedPlayerId === peerId ? "local" : s.focusedPlayerId,
          };
        });
      },
      onPeerState: (peerId, payload) => {
        set((s) => ({
          peers: s.peers.map((p) =>
            p.id === peerId
              ? {
                  ...p,
                  ...payload,
                }
              : p
          ),
        }));
      },
      onRemoteStream: (peerId, stream) => {
        set((s) => {
          const nextStreams = { ...s.remoteStreams };
          if (stream) nextStreams[peerId] = stream;
          else delete nextStreams[peerId];
          return { remoteStreams: nextStreams };
        });
      },
      onLocalStream: (stream) => set({ localStream: stream }),
      onStatusChange: (status, error) =>
        set({ roomStatus: status, roomError: error ?? null }),
    },
    () => {
      const s = get();
      return {
        nickname: s.account.nickname,
        timeframe: s.timeframe,
        balanceIdr: s.account.balance_idr,
        equityIdr: s.equityIdr,
        floatingPnlIdr: s.floatingPnlIdr,
        positions: s.positions,
        drawings: s.drawings,
        micOn: s.micOn,
        cameraOn: s.cameraOn,
      };
    }
  );
  return roomClient;
}

function broadcastRoomState(get: () => TradingStore, force = false) {
  const s = get();
  if (!s.roomCode || !roomClient) return;
  const now = Date.now();
  if (!force && now - lastBroadcastAt < 500) return;
  lastBroadcastAt = now;
  const payload: PeerSyncPayload = {
    nickname: s.account.nickname,
    timeframe: s.timeframe,
    balanceIdr: s.account.balance_idr,
    equityIdr: s.equityIdr,
    floatingPnlIdr: s.floatingPnlIdr,
    positions: s.positions,
    drawings: s.drawings,
    micOn: s.micOn,
    cameraOn: s.cameraOn,
  };
  roomClient.broadcastState(payload);
}

function persistWorkspace(get: () => TradingStore) {
  const s = get();
  if (!s.isAuthenticated) return;
  const drawingsJson = JSON.stringify(s.drawings);
  const indicatorsJson = JSON.stringify(s.activeIndicators);
  if (isTauri()) {
    void invoke("save_workspace_state", {
      userId: s.account.id,
      drawingsJson,
      indicatorsJson,
      timeframe: s.timeframe,
      chartType: s.chartType,
    }).catch(() => {});
  } else if (typeof window !== "undefined") {
    localStorage.setItem(
      `mabar_ws_${s.account.username}`,
      JSON.stringify({
        drawings: s.drawings,
        indicators: s.activeIndicators,
        timeframe: s.timeframe,
        chartType: s.chartType,
      })
    );
  }
}

export const useTradingStore = create<TradingStore>((set, get) => ({
  initialized: true,
  isAuthenticated: false,
  authError: null,
  isLiveFeed: false,
  timeframe: "15m",
  chartType: "candles",
  candles: [],
  candlesVersion: 0,
  tick: DEFAULT_TICK,

  account: DEFAULT_ACCOUNT,
  positions: [],
  pendingOrders: [],
  history: [],

  floatingPnlIdr: 0,
  usedMarginIdr: 0,
  equityIdr: DEFAULT_ACCOUNT.balance_idr,
  freeMarginIdr: DEFAULT_ACCOUNT.balance_idr,
  marginLevelPct: 0,

  activeTool: "crosshair",
  magnetMode: false,
  activeIndicators: ["EMA50"],
  drawings: [],
  showOrderPanel: true,
  showBottomDrawer: true,
  bottomTab: "positions",
  selectedOrderId: null,
  pendingDraft: null,

  signalingUrl: DEFAULT_SIGNALING_URL,
  roomCode: null,
  roomStatus: "disconnected",
  roomError: null,
  mediaError: null,
  micOn: false,
  cameraOn: false,
  pttMode: false,
  pttActive: false,
  peers: [],
  localStream: null,
  remoteStreams: {},
  focusedPlayerId: "local",

  login: async (username, password) => {
    set({ authError: null });
    if (isTauri()) {
      try {
        const res = await invoke<FullAccountState>("login_user", { username, password });
        let parsedDrawings: DrawingObject[] = [];
        let parsedIndicators: IndicatorId[] = ["EMA50"];
        try {
          parsedDrawings = JSON.parse(res.workspace.drawings_json || "[]");
        } catch {
          parsedDrawings = [];
        }
        try {
          parsedIndicators = JSON.parse(res.workspace.indicators_json || '["EMA50"]');
        } catch {
          parsedIndicators = ["EMA50"];
        }
        const metrics = recalcMetrics(res.account, res.positions, get().tick);
        set({
          isAuthenticated: true,
          authError: null,
          account: res.account,
          positions: res.positions,
          pendingOrders: res.pending_orders,
          history: res.history,
          drawings: parsedDrawings,
          activeIndicators: parsedIndicators,
          timeframe: (res.workspace.timeframe as Timeframe) || "15m",
          chartType: (res.workspace.chart_type as ChartType) || "candles",
          ...metrics,
        });
        return true;
      } catch (err) {
        set({ authError: String(err) });
        return false;
      }
    }
    // Browser fallback
    const uname = username.trim().toLowerCase();
    if (!uname || !password) {
      set({ authError: "Username & password wajib diisi" });
      return false;
    }
    set({
      isAuthenticated: true,
      account: { ...DEFAULT_ACCOUNT, username: uname, nickname: uname },
    });
    return true;
  },

  register: async (username, password, nickname) => {
    set({ authError: null });
    if (isTauri()) {
      try {
        const res = await invoke<FullAccountState>("register_user", {
          username,
          password,
          nickname,
        });
        const metrics = recalcMetrics(res.account, res.positions, get().tick);
        set({
          isAuthenticated: true,
          authError: null,
          account: res.account,
          positions: res.positions,
          pendingOrders: res.pending_orders,
          history: res.history,
          drawings: [],
          activeIndicators: ["EMA50"],
          timeframe: "15m",
          chartType: "candles",
          ...metrics,
        });
        return true;
      } catch (err) {
        set({ authError: String(err) });
        return false;
      }
    }
    set({
      isAuthenticated: true,
      account: { ...DEFAULT_ACCOUNT, username, nickname: nickname || username },
    });
    return true;
  },

  logout: () => {
    persistWorkspace(get);
    if (roomClient) roomClient.disconnect();
    set({
      isAuthenticated: false,
      authError: null,
      roomCode: null,
      roomStatus: "disconnected",
      peers: [],
      remoteStreams: {},
      focusedPlayerId: "local",
      positions: [],
      pendingOrders: [],
      history: [],
      drawings: [],
    });
  },

  setTimeframe: (tf) => {
    set({ timeframe: tf, candles: [] });
    persistWorkspace(get);
    broadcastRoomState(get, true);
  },
  setChartType: (chartType) => {
    set({ chartType });
    persistWorkspace(get);
  },

  setCandles: (candles, isLive) => {
    const last = candles[candles.length - 1];
    const nextTick = last
      ? {
          symbol: "XAUUSD" as const,
          bid: Number((last.close - 0.15).toFixed(2)),
          ask: Number((last.close + 0.15).toFixed(2)),
          mid: last.close,
          spread: 0.3,
          timestamp: Date.now(),
        }
      : get().tick;
    const metrics = recalcMetrics(get().account, get().positions, nextTick);
    set((s) => ({
      candles,
      candlesVersion: s.candlesVersion + 1,
      isLiveFeed: isLive,
      tick: nextTick,
      ...metrics,
    }));
  },

  processTick: (tick, currentBarTime) => {
    const state = get();
    const candles = [...state.candles];
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      if (last.time === currentBarTime) {
        candles[candles.length - 1] = {
          ...last,
          high: Math.max(last.high, tick.mid),
          low: Math.min(last.low, tick.mid),
          close: tick.mid,
        };
      } else if (currentBarTime > last.time) {
        candles.push({
          time: currentBarTime,
          open: last.close,
          high: Math.max(last.close, tick.mid),
          low: Math.min(last.close, tick.mid),
          close: tick.mid,
        });
        if (candles.length > 500) candles.shift();
      }
    }

    const metrics = recalcMetrics(state.account, state.positions, tick);
    set({ tick, candles, ...metrics });
    broadcastRoomState(get, false);

    // Evaluate SL/TP triggers
    for (const pos of state.positions) {
      const exitPrice = pos.side === "BUY" ? tick.bid : tick.ask;
      if (pos.sl !== null) {
        if (
          (pos.side === "BUY" && exitPrice <= pos.sl) ||
          (pos.side === "SELL" && exitPrice >= pos.sl)
        ) {
          void get().closePosition(pos.id, "SL");
          continue;
        }
      }
      if (pos.tp !== null) {
        if (
          (pos.side === "BUY" && exitPrice >= pos.tp) ||
          (pos.side === "SELL" && exitPrice <= pos.tp)
        ) {
          void get().closePosition(pos.id, "TP");
        }
      }
    }

    // Evaluate Pending Orders
    for (const ord of state.pendingOrders) {
      let triggeredSide: OrderSide | null = null;
      if (ord.order_type === "BUY_LIMIT" && tick.ask <= ord.trigger_price) {
        triggeredSide = "BUY";
      } else if (ord.order_type === "BUY_STOP" && tick.ask >= ord.trigger_price) {
        triggeredSide = "BUY";
      } else if (ord.order_type === "SELL_LIMIT" && tick.bid >= ord.trigger_price) {
        triggeredSide = "SELL";
      } else if (ord.order_type === "SELL_STOP" && tick.bid <= ord.trigger_price) {
        triggeredSide = "SELL";
      }

      if (triggeredSide) {
        void get().cancelPendingOrder(ord.id);
        void get().placeMarketOrder(triggeredSide, ord.lot, ord.sl, ord.tp);
      }
    }

    // Stop Out at Margin Level <= 20%
    if (state.positions.length > 0 && metrics.usedMarginIdr > 0 && metrics.marginLevelPct <= 20) {
      let worstPos = state.positions[0];
      let worstPnl = calcPositionPnlIdr(worstPos, tick, state.account.usd_idr_rate);
      for (const p of state.positions) {
        const pnl = calcPositionPnlIdr(p, tick, state.account.usd_idr_rate);
        if (pnl < worstPnl) {
          worstPnl = pnl;
          worstPos = p;
        }
      }
      void get().closePosition(worstPos.id, "STOP_OUT");
    }
  },

  updateNickname: async (nickname) => {
    const clean = nickname.trim();
    if (!clean) return;
    if (isTauri()) {
      const res = await invoke<FullAccountState>("update_nickname", {
        userId: get().account.id,
        nickname: clean,
      });
      set({ account: res.account });
    } else {
      set({ account: { ...get().account, nickname: clean } });
    }
  },

  resetBalance: async (balanceIdr) => {
    if (isTauri()) {
      const res = await invoke<FullAccountState>("reset_demo_balance", {
        userId: get().account.id,
        balanceIdr,
      });
      const metrics = recalcMetrics(res.account, res.positions, get().tick);
      set({
        account: res.account,
        positions: res.positions,
        pendingOrders: res.pending_orders,
        ...metrics,
      });
    } else {
      const nextAccount = {
        ...get().account,
        balance_idr: balanceIdr,
        initial_balance_idr: balanceIdr,
      };
      set({
        account: nextAccount,
        positions: [],
        pendingOrders: [],
        floatingPnlIdr: 0,
        usedMarginIdr: 0,
        equityIdr: balanceIdr,
        freeMarginIdr: balanceIdr,
        marginLevelPct: 0,
      });
    }
  },

  placeMarketOrder: async (side, lot, sl, tp) => {
    const state = get();
    if (lot < 0.01 || lot > 100) return "Lot harus antara 0.01 dan 100";
    const openPrice = side === "BUY" ? state.tick.ask : state.tick.bid;
    const marginIdr = calcRequiredMarginIdr(
      lot,
      openPrice,
      state.account.leverage,
      state.account.usd_idr_rate
    );

    if (marginIdr > state.freeMarginIdr) {
      return "Free Margin IDR tidak mencukupi";
    }

    const pos: Position = {
      id: `POS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      symbol: "XAUUSD",
      side,
      lot: Number(lot.toFixed(2)),
      open_price: openPrice,
      sl,
      tp,
      margin_idr: marginIdr,
      opened_at: new Date().toISOString(),
    };

    if (isTauri()) {
      const res = await invoke<FullAccountState>("insert_position", {
        userId: state.account.id,
        position: pos,
      });
      const metrics = recalcMetrics(res.account, res.positions, state.tick);
      set({ positions: res.positions, ...metrics });
    } else {
      const nextPositions = [pos, ...state.positions];
      const metrics = recalcMetrics(state.account, nextPositions, state.tick);
      set({ positions: nextPositions, ...metrics });
    }
    broadcastRoomState(get, true);
    return null;
  },

  placePendingOrder: async (orderType, lot, triggerPrice, sl, tp) => {
    const state = get();
    if (lot < 0.01 || lot > 100) return "Lot harus antara 0.01 dan 100";
    if (triggerPrice <= 0) return "Harga order tidak valid";

    const ord: PendingOrder = {
      id: `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      symbol: "XAUUSD",
      order_type: orderType,
      lot: Number(lot.toFixed(2)),
      trigger_price: Number(triggerPrice.toFixed(2)),
      sl,
      tp,
      created_at: new Date().toISOString(),
    };

    if (isTauri()) {
      const res = await invoke<FullAccountState>("insert_pending_order", {
        userId: state.account.id,
        order: ord,
      });
      set({ pendingOrders: res.pending_orders });
    } else {
      set({ pendingOrders: [ord, ...state.pendingOrders] });
    }
    return null;
  },

  closePosition: async (id, reason = "MANUAL") => {
    const state = get();
    const pos = state.positions.find((p) => p.id === id);
    if (!pos) return;

    const closePrice = pos.side === "BUY" ? state.tick.bid : state.tick.ask;
    const profitIdr = calcPositionPnlIdr(pos, state.tick, state.account.usd_idr_rate);
    const newBalanceIdr = Math.max(0, state.account.balance_idr + profitIdr);

    const historyEntry: TradeHistory = {
      id: `HIS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      symbol: pos.symbol,
      side: pos.side,
      lot: pos.lot,
      open_price: pos.open_price,
      close_price: closePrice,
      sl: pos.sl,
      tp: pos.tp,
      profit_idr: profitIdr,
      opened_at: pos.opened_at,
      closed_at: new Date().toISOString(),
      close_reason: reason,
    };

    if (isTauri()) {
      const res = await invoke<FullAccountState>("close_position_record", {
        userId: state.account.id,
        id,
        historyEntry,
        newBalanceIdr,
      });
      const metrics = recalcMetrics(res.account, res.positions, state.tick);
      set({
        account: res.account,
        positions: res.positions,
        history: res.history,
        ...metrics,
      });
    } else {
      const nextPositions = state.positions.filter((p) => p.id !== id);
      const nextAccount = { ...state.account, balance_idr: newBalanceIdr };
      const metrics = recalcMetrics(nextAccount, nextPositions, state.tick);
      set({
        account: nextAccount,
        positions: nextPositions,
        history: [historyEntry, ...state.history],
        ...metrics,
      });
    }
    broadcastRoomState(get, true);
  },

  closeAllPositions: async () => {
    const list = [...get().positions];
    for (const pos of list) {
      await get().closePosition(pos.id, "MANUAL");
    }
  },

  modifyPosition: async (id, sl, tp) => {
    const state = get();
    if (isTauri()) {
      const res = await invoke<FullAccountState>("modify_position", {
        userId: state.account.id,
        id,
        sl,
        tp,
      });
      set({ positions: res.positions });
    } else {
      set({
        positions: state.positions.map((p) => (p.id === id ? { ...p, sl, tp } : p)),
      });
    }
  },

  modifyPendingOrder: async (id, sl, tp) => {
    const state = get();
    if (isTauri()) {
      const res = await invoke<FullAccountState>("modify_pending_order", {
        userId: state.account.id,
        id,
        sl,
        tp,
      });
      set({ pendingOrders: res.pending_orders });
    } else {
      set({
        pendingOrders: state.pendingOrders.map((o) => (o.id === id ? { ...o, sl, tp } : o)),
      });
    }
  },

  cancelPendingOrder: async (id) => {
    const state = get();
    if (isTauri()) {
      const res = await invoke<FullAccountState>("delete_pending_order", {
        userId: state.account.id,
        id,
      });
      set({ pendingOrders: res.pending_orders });
    } else {
      set({ pendingOrders: state.pendingOrders.filter((o) => o.id !== id) });
    }
  },

  setActiveTool: (tool) => set({ activeTool: tool }),
  toggleMagnetMode: () => set((s) => ({ magnetMode: !s.magnetMode })),
  toggleIndicator: (id) => {
    set((s) => ({
      activeIndicators: s.activeIndicators.includes(id)
        ? s.activeIndicators.filter((i) => i !== id)
        : [...s.activeIndicators, id],
    }));
    persistWorkspace(get);
  },
  addDrawing: (drawing) => {
    set((s) => ({ drawings: [...s.drawings, drawing] }));
    persistWorkspace(get);
    broadcastRoomState(get, true);
  },
  updateDrawing: (id, patch) => {
    set((s) => ({
      drawings: s.drawings.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
    persistWorkspace(get);
    broadcastRoomState(get, false);
  },
  removeDrawing: (id) => {
    set((s) => ({ drawings: s.drawings.filter((d) => d.id !== id) }));
    persistWorkspace(get);
    broadcastRoomState(get, true);
  },
  clearDrawings: () => {
    set({ drawings: [] });
    persistWorkspace(get);
    broadcastRoomState(get, true);
  },
  setShowOrderPanel: (v) => set({ showOrderPanel: v }),
  setShowBottomDrawer: (v) => set({ showBottomDrawer: v }),
  setBottomTab: (tab) => set({ bottomTab: tab }),
  setSelectedOrderId: (selectedOrderId) => set({ selectedOrderId }),
  setPendingDraft: (pendingDraft) => set({ pendingDraft }),

  setSignalingUrl: (url) => {
    const clean = url.trim();
    if (typeof window !== "undefined") {
      localStorage.setItem("mabar_signaling_url", clean);
    }
    set({ signalingUrl: clean });
  },
  setFocusedPlayerId: (id) => set({ focusedPlayerId: id }),
  toggleMic: async () => {
    const nextMic = !get().micOn;
    const cam = get().cameraOn;
    set({ micOn: nextMic, mediaError: null });
    const client = getRoomClient(get, set);
    const err = await client.setMedia(nextMic, cam);
    if (err) {
      set({ micOn: false, mediaError: err });
    } else if (get().pttMode && nextMic) {
      client.setAudioMuted(!get().pttActive);
    }
    broadcastRoomState(get, true);
  },
  toggleCamera: async () => {
    const mic = get().micOn;
    const nextCam = !get().cameraOn;
    set({ cameraOn: nextCam, mediaError: null });
    const client = getRoomClient(get, set);
    const err = await client.setMedia(mic, nextCam);
    if (err) {
      set({ cameraOn: false, mediaError: err });
    }
    broadcastRoomState(get, true);
  },
  togglePttMode: () => {
    const nextPtt = !get().pttMode;
    set({ pttMode: nextPtt, pttActive: false });
    if (roomClient && get().micOn) {
      roomClient.setAudioMuted(nextPtt);
    }
  },
  setPttActive: (active) => {
    set({ pttActive: active });
    if (roomClient && get().micOn && get().pttMode) {
      roomClient.setAudioMuted(!active);
    }
  },

  createOrJoinRoom: (code, signalingUrl) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    if (signalingUrl) {
      get().setSignalingUrl(signalingUrl);
    }
    const url = (signalingUrl ?? get().signalingUrl).trim();
    const client = getRoomClient(get, set);
    set({ roomCode: clean, peers: [], roomError: null });
    client.connect(url, clean, get().account.nickname);
  },

  leaveRoom: () => {
    if (roomClient) {
      roomClient.disconnect();
    }
    set({
      roomCode: null,
      roomStatus: "disconnected",
      roomError: null,
      peers: [],
      remoteStreams: {},
      focusedPlayerId: "local",
    });
  },
}));
