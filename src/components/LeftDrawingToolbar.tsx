import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  Circle,
  Crosshair,
  Flag,
  GitCommitHorizontal,
  Grid3x3,
  Highlighter,
  Image,
  Lightbulb,
  Magnet,
  MapPin,
  MessageSquare,
  Minus,
  MousePointer,
  MoveHorizontal,
  MoveVertical,
  Pencil,
  PieChart,
  Plus,
  Ruler,
  SeparatorVertical,
  Share2,
  SlidersHorizontal,
  Square,
  StickyNote,
  Table2,
  Tag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Triangle,
  Type,
  Waves,
} from "lucide-react";
import { useTradingStore } from "../store/useTradingStore";
import { DrawingTool } from "../types/trading";

interface FlyoutItem {
  id: DrawingTool;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
}

interface FlyoutGroupDef {
  key: string;
  title: string;
  icon: React.ReactNode;
  defaultTool: DrawingTool;
  sections: { title: string; items: FlyoutItem[] }[];
}

const FLYOUT_GROUPS: FlyoutGroupDef[] = [
  {
    key: "lines",
    title: "Lines & Channels",
    icon: <TrendingUp className="w-4 h-4" />,
    defaultTool: "trendline",
    sections: [
      {
        title: "LINES",
        items: [
          { id: "trendline", label: "Trendline", shortcut: "Alt + T", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "ray", label: "Ray", icon: <ArrowUpRight className="w-4 h-4" /> },
          { id: "infoline", label: "Info line", icon: <Ruler className="w-4 h-4" /> },
          { id: "extended", label: "Extended line", icon: <MoveHorizontal className="w-4 h-4" /> },
          { id: "trendangle", label: "Trend angle", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "hline", label: "Horizontal line", shortcut: "Alt + H", icon: <Minus className="w-4 h-4" /> },
          { id: "hray", label: "Horizontal ray", shortcut: "Alt + J", icon: <Minus className="w-4 h-4" /> },
          { id: "vline", label: "Vertical line", shortcut: "Alt + V", icon: <SeparatorVertical className="w-4 h-4" /> },
          { id: "crossline", label: "Crossline", shortcut: "Alt + C", icon: <Plus className="w-4 h-4" /> },
        ],
      },
      {
        title: "CHANNELS",
        items: [
          { id: "channel", label: "Parallel channel", icon: <SlidersHorizontal className="w-4 h-4" /> },
        ],
      },
    ],
  },
  {
    key: "fib",
    title: "Fibonacci & Gann",
    icon: <GitCommitHorizontal className="w-4 h-4" />,
    defaultTool: "fib",
    sections: [
      {
        title: "FIBONACCI",
        items: [
          { id: "fib", label: "Fib retracement", shortcut: "Alt + F", icon: <GitCommitHorizontal className="w-4 h-4" /> },
          { id: "fib_ext", label: "Trend-based fib extension", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "fib_channel", label: "Fib channel", icon: <SlidersHorizontal className="w-4 h-4" /> },
          { id: "fib_timezone", label: "Fib time zone", icon: <SeparatorVertical className="w-4 h-4" /> },
          { id: "fib_fan", label: "Fib speed resistance fan", icon: <ArrowUpRight className="w-4 h-4" /> },
          { id: "fib_time", label: "Trend-based fib time", icon: <SeparatorVertical className="w-4 h-4" /> },
          { id: "fib_circles", label: "Fib circles", icon: <Circle className="w-4 h-4" /> },
          { id: "fib_spiral", label: "Fib spiral", icon: <Waves className="w-4 h-4" /> },
          { id: "fib_arcs", label: "Fib speed resistance arcs", icon: <Waves className="w-4 h-4" /> },
          { id: "fib_wedge", label: "Fib wedge", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "pitchfan", label: "Pitchfan", icon: <ArrowUpRight className="w-4 h-4" /> },
        ],
      },
      {
        title: "GANN",
        items: [
          { id: "gann_box", label: "Gann box", icon: <Grid3x3 className="w-4 h-4" /> },
          { id: "gann_sq_fixed", label: "Gann square fixed", icon: <Grid3x3 className="w-4 h-4" /> },
          { id: "gann_square", label: "Gann square", icon: <Grid3x3 className="w-4 h-4" /> },
          { id: "gann_fan", label: "Gann fan", icon: <ArrowUpRight className="w-4 h-4" /> },
        ],
      },
    ],
  },
  {
    key: "patterns",
    title: "Chart Patterns, Elliott Waves & Cycles",
    icon: <Share2 className="w-4 h-4" />,
    defaultTool: "xabcd",
    sections: [
      {
        title: "CHART PATTERNS",
        items: [
          { id: "xabcd", label: "XABCD pattern", icon: <Share2 className="w-4 h-4" /> },
          { id: "cypher", label: "Cypher pattern", icon: <Share2 className="w-4 h-4" /> },
          { id: "head_shoulders", label: "Head and shoulders", icon: <Waves className="w-4 h-4" /> },
          { id: "abcd", label: "ABCD pattern", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "triangle_pattern", label: "Triangle pattern", icon: <Share2 className="w-4 h-4" /> },
          { id: "three_drives", label: "Three drives pattern", icon: <Waves className="w-4 h-4" /> },
        ],
      },
      {
        title: "ELLIOTT WAVES",
        items: [
          { id: "elliott_impulse", label: "Elliott impulse wave (1-2-3-4-5)", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "elliott_abc", label: "Elliott correction wave (A-B-C)", icon: <TrendingDown className="w-4 h-4" /> },
          { id: "elliott_triangle", label: "Elliott triangle wave (A-B-C-D-E)", icon: <Waves className="w-4 h-4" /> },
          { id: "elliott_wxy", label: "Elliott double combo wave (W-X-Y)", icon: <Waves className="w-4 h-4" /> },
          { id: "elliott_wxyxz", label: "Elliott triple combo wave (W-X-Y-X-Z)", icon: <Waves className="w-4 h-4" /> },
        ],
      },
      {
        title: "CYCLES",
        items: [
          { id: "cyclic_lines", label: "Cyclic lines", icon: <SeparatorVertical className="w-4 h-4" /> },
          { id: "time_cycles", label: "Time cycles", icon: <Waves className="w-4 h-4" /> },
          { id: "sine_line", label: "Sine line", icon: <Waves className="w-4 h-4" /> },
        ],
      },
    ],
  },
  {
    key: "forecast",
    title: "Forecasting, Volume & Measurers",
    icon: <BarChart3 className="w-4 h-4 text-[#089981]" />,
    defaultTool: "long",
    sections: [
      {
        title: "FORECASTING",
        items: [
          { id: "long", label: "Long position", icon: <TrendingUp className="w-4 h-4 text-[#089981]" /> },
          { id: "short", label: "Short position", icon: <TrendingDown className="w-4 h-4 text-[#f23645]" /> },
          { id: "forecast", label: "Position forecast", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "bars_pattern", label: "Bars pattern", icon: <BarChart3 className="w-4 h-4" /> },
          { id: "ghost_feed", label: "Ghost feed", icon: <Waves className="w-4 h-4" /> },
          { id: "sector", label: "Sector", icon: <PieChart className="w-4 h-4" /> },
        ],
      },
      {
        title: "VOLUME-BASED",
        items: [
          { id: "anchored_vwap", label: "Anchored VWAP", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "frvp", label: "Fixed range volume profile", icon: <BarChart3 className="w-4 h-4" /> },
          { id: "anchored_vp", label: "Anchored volume profile", icon: <BarChart3 className="w-4 h-4" /> },
        ],
      },
      {
        title: "MEASURERS",
        items: [
          { id: "price_range", label: "Price range", icon: <MoveVertical className="w-4 h-4" /> },
          { id: "date_range", label: "Date range", icon: <MoveHorizontal className="w-4 h-4" /> },
          { id: "date_price_range", label: "Date and price range", icon: <Ruler className="w-4 h-4" /> },
        ],
      },
    ],
  },
  {
    key: "brushes",
    title: "Brushes, Arrows & Shapes",
    icon: <Pencil className="w-4 h-4" />,
    defaultTool: "brush",
    sections: [
      {
        title: "BRUSHES",
        items: [
          { id: "brush", label: "Brush", icon: <Pencil className="w-4 h-4" /> },
          { id: "highlighter", label: "Highlighter", icon: <Highlighter className="w-4 h-4 text-amber-400" /> },
        ],
      },
      {
        title: "ARROWS",
        items: [
          { id: "arrow_marker", label: "Arrow marker", icon: <ArrowUpRight className="w-4 h-4" /> },
          { id: "arrow", label: "Arrow", icon: <ArrowUpRight className="w-4 h-4" /> },
          { id: "arrow_up", label: "Arrow mark up", icon: <ArrowUp className="w-4 h-4 text-[#089981]" /> },
          { id: "arrow_down", label: "Arrow mark down", icon: <ArrowDown className="w-4 h-4 text-[#f23645]" /> },
        ],
      },
      {
        title: "SHAPES",
        items: [
          { id: "rect", label: "Rectangle", shortcut: "Alt + Shift + R", icon: <Square className="w-4 h-4" /> },
          { id: "rotated_rect", label: "Rotated rectangle", icon: <Square className="w-4 h-4" /> },
          { id: "path", label: "Path", icon: <TrendingUp className="w-4 h-4" /> },
          { id: "circle", label: "Circle", icon: <Circle className="w-4 h-4" /> },
          { id: "ellipse", label: "Ellipse", icon: <Circle className="w-4 h-4" /> },
          { id: "polyline", label: "Polyline", icon: <Share2 className="w-4 h-4" /> },
          { id: "triangle", label: "Triangle", icon: <Triangle className="w-4 h-4" /> },
          { id: "arc", label: "Arc", icon: <Waves className="w-4 h-4" /> },
          { id: "curve", label: "Curve", icon: <Waves className="w-4 h-4" /> },
          { id: "double_curve", label: "Double curve", icon: <Waves className="w-4 h-4" /> },
        ],
      },
    ],
  },
  {
    key: "text",
    title: "Text, Notes & Content",
    icon: <Type className="w-4 h-4" />,
    defaultTool: "text",
    sections: [
      {
        title: "TEXT AND NOTES",
        items: [
          { id: "text", label: "Text", icon: <Type className="w-4 h-4" /> },
          { id: "note", label: "Note", icon: <StickyNote className="w-4 h-4" /> },
          { id: "price_note", label: "Price note", icon: <Tag className="w-4 h-4" /> },
          { id: "pin", label: "Pin", icon: <MapPin className="w-4 h-4" /> },
          { id: "table", label: "Table", icon: <Table2 className="w-4 h-4" /> },
          { id: "callout", label: "Callout", icon: <MessageSquare className="w-4 h-4" /> },
          { id: "comment", label: "Comment", icon: <MessageSquare className="w-4 h-4" /> },
          { id: "price_label", label: "Price label", icon: <Tag className="w-4 h-4" /> },
          { id: "signpost", label: "Signpost", icon: <MapPin className="w-4 h-4" /> },
          { id: "flag_mark", label: "Flag mark", icon: <Flag className="w-4 h-4" /> },
        ],
      },
      {
        title: "CONTENT",
        items: [
          { id: "image", label: "Image", icon: <Image className="w-4 h-4" /> },
          { id: "post", label: "Post", icon: <MessageSquare className="w-4 h-4" /> },
          { id: "idea", label: "Idea", icon: <Lightbulb className="w-4 h-4 text-amber-400" /> },
        ],
      },
    ],
  },
];

export const LeftDrawingToolbar: React.FC = () => {
  const {
    activeTool,
    setActiveTool,
    magnetMode,
    toggleMagnetMode,
    clearDrawings,
    drawings,
  } = useTradingStore();

  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [lastToolByGroup, setLastToolByGroup] = useState<Record<string, DrawingTool>>({});
  const asideRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (asideRef.current && !asideRef.current.contains(e.target as Node)) {
        setOpenMenuKey(null);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  useEffect(() => {
    for (const grp of FLYOUT_GROUPS) {
      const ids = grp.sections.flatMap((s) => s.items.map((i) => i.id));
      if (ids.includes(activeTool)) {
        setLastToolByGroup((prev) => ({ ...prev, [grp.key]: activeTool }));
        break;
      }
    }
  }, [activeTool]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.shiftKey && k === "r") {
        e.preventDefault();
        setActiveTool("rect");
      } else if (k === "t") {
        e.preventDefault();
        setActiveTool("trendline");
      } else if (k === "h") {
        e.preventDefault();
        setActiveTool("hline");
      } else if (k === "j") {
        e.preventDefault();
        setActiveTool("hray");
      } else if (k === "v") {
        e.preventDefault();
        setActiveTool("vline");
      } else if (k === "c") {
        e.preventDefault();
        setActiveTool("crossline");
      } else if (k === "f") {
        e.preventDefault();
        setActiveTool("fib");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setActiveTool]);

  return (
    <aside ref={asideRef} className="relative w-11 bg-[#1e222d] border-r border-[#2a2e39] flex flex-col items-center py-2 gap-1 shrink-0 z-30">
      <button
        onClick={() => {
          setActiveTool("crosshair");
          setOpenMenuKey(null);
        }}
        title="Crosshair"
        className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          activeTool === "crosshair"
            ? "bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/50"
            : "text-[#787b86] hover:text-white hover:bg-[#2a2e39]"
        }`}
      >
        <Crosshair className="w-4 h-4" />
      </button>

      <button
        onClick={() => {
          setActiveTool("cursor");
          setOpenMenuKey(null);
        }}
        title="Cursor / Select"
        className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          activeTool === "cursor"
            ? "bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/50"
            : "text-[#787b86] hover:text-white hover:bg-[#2a2e39]"
        }`}
      >
        <MousePointer className="w-4 h-4" />
      </button>

      {/* 6 Unique TradingView Flyout Tool Groups */}
      {FLYOUT_GROUPS.map((group) => {
        const groupIds = group.sections.flatMap((s) => s.items.map((i) => i.id));
        const isGroupActive = groupIds.includes(activeTool);
        const isOpen = openMenuKey === group.key;

        return (
          <div key={group.key} className="relative flex items-center">
            <button
              onClick={() => {
                setActiveTool(lastToolByGroup[group.key] ?? group.defaultTool);
                setOpenMenuKey(isOpen ? null : group.key);
              }}
              title={group.title}
              className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 relative ${
                isGroupActive
                  ? "bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/50"
                  : "text-[#787b86] hover:text-white hover:bg-[#2a2e39]"
              }`}
            >
              {group.icon}
              <ChevronRight
                className="w-2.5 h-2.5 absolute right-0.5 bottom-0.5 opacity-80"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuKey(isOpen ? null : group.key);
                }}
              />
            </button>

            {isOpen && (
              <div
                className="fixed left-12 top-16 w-68 max-h-[78vh] overflow-y-auto bg-[#1e222d] border border-[#2a2e39] rounded-md shadow-2xl py-1.5 z-50"
              >
                {group.sections.map((section, si) => (
                  <div
                    key={section.title}
                    className={si > 0 ? "mt-1 pt-1 border-t border-[#2a2e39]" : ""}
                  >
                    <div className="px-3 py-1 text-[10px] font-bold tracking-wider text-[#787b86]">
                      {section.title}
                    </div>
                    {section.items.map((item) => {
                      const selected = activeTool === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setActiveTool(item.id);
                            setOpenMenuKey(null);
                          }}
                          className={`w-full px-3 py-1.5 flex items-center justify-between text-xs cursor-pointer transition-colors ${
                            selected
                              ? "bg-[#2962ff]/20 text-[#2962ff] font-semibold"
                              : "text-[#d1d4dc] hover:bg-[#2a2e39]"
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            {item.icon}
                            <span>{item.label}</span>
                          </span>
                          {item.shortcut && (
                            <span className="text-[10px] text-[#787b86]">{item.shortcut}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <button
        onClick={() => {
          setActiveTool("measure");
          setOpenMenuKey(null);
        }}
        title="Measure (Pips / %)"
        className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          activeTool === "measure"
            ? "bg-[#2962ff]/20 text-[#2962ff] border border-[#2962ff]/50"
            : "text-[#787b86] hover:text-white hover:bg-[#2a2e39]"
        }`}
      >
        <Ruler className="w-4 h-4" />
      </button>

      <div className="w-6 border-t border-[#2a2e39] my-1" />

      <button
        onClick={toggleMagnetMode}
        title="Magnet Mode (Snap ke High/Low Candle)"
        className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          magnetMode
            ? "bg-[#2962ff] text-white"
            : "text-[#787b86] hover:text-white hover:bg-[#2a2e39]"
        }`}
      >
        <Magnet className="w-4 h-4" />
      </button>

      <div className="mt-auto pt-2 border-t border-[#2a2e39]">
        <button
          onClick={clearDrawings}
          disabled={drawings.length === 0}
          title="Hapus Semua Gambar"
          className="w-8 h-8 rounded flex items-center justify-center text-[#787b86] hover:text-[#f23645] hover:bg-[#2a2e39] disabled:opacity-30 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
