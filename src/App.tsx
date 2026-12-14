import { useEffect, useRef } from "react";
import "./App.css";
import { AuthScreen } from "./components/AuthScreen";
import { BottomPlayersBar } from "./components/BottomPlayersBar";
import { LeftDrawingToolbar } from "./components/LeftDrawingToolbar";
import { RightOrderPanel } from "./components/RightOrderPanel";
import { TopBar } from "./components/TopBar";
import { TradingChart } from "./components/TradingChart";
import { XauUsdFeed } from "./services/marketFeed";
import { useTradingStore } from "./store/useTradingStore";

function App() {
  const { isAuthenticated, timeframe, setCandles, processTick } = useTradingStore();
  const feedRef = useRef<XauUsdFeed | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    const feed = new XauUsdFeed(
      (candles, isLive) => setCandles(candles, isLive),
      (tick, barTime) => processTick(tick, barTime)
    );
    feedRef.current = feed;
    feed.start(timeframe);

    return () => {
      feed.stop();
    };
  }, [isAuthenticated, timeframe, setCandles, processTick]);

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  return (
    <div className="w-screen h-screen flex flex-col bg-[#131722] text-[#d1d4dc] overflow-hidden">
      {/* Top Bar: Tatap Muka Video Strip + TradingView Toolbar + IDR Account */}
      <TopBar />

      {/* Middle Area: Left Drawing Tools + Center TradingView Chart + Right Order Ticket */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftDrawingToolbar />
        <TradingChart />
        <RightOrderPanel />
      </div>

      {/* Bottom Bar: Positions/History Drawer + Live Mini-Charts Strip */}
      <BottomPlayersBar />
    </div>
  );
}

export default App;
