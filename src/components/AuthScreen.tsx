import React, { useState } from "react";
import { Lock, TrendingUp, User, UserPlus } from "lucide-react";
import { useTradingStore } from "../store/useTradingStore";

export const AuthScreen: React.FC = () => {
  const { login, register, authError } = useTradingStore();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (mode === "login") {
      await login(username, password);
    } else {
      await register(username, password, nickname);
    }
    setBusy(false);
  };

  return (
    <div className="w-screen h-screen bg-[#131722] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1e222d] border border-[#2a2e39] rounded-xl shadow-2xl p-6">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-lg bg-[#2962ff]/20 border border-[#2962ff]/50 flex items-center justify-center">
            <TrendingUp className="w-5 h-5 text-[#2962ff]" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-wide">
              MABAR TRADING · XAUUSD
            </h1>
            <p className="text-xs text-[#787b86]">
              Akun Demo IDR · Saldo, Coretan & Indikator Tersimpan Per Akun
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-[#131722] p-1 rounded-lg my-5">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              mode === "login" ? "bg-[#2962ff] text-white" : "text-[#787b86] hover:text-white"
            }`}
          >
            Login Akun
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              mode === "register" ? "bg-[#2962ff] text-white" : "text-[#787b86] hover:text-white"
            }`}
          >
            Daftar Akun Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[11px] text-[#787b86] mb-1">Username</label>
            <div className="relative">
              <User className="w-4 h-4 text-[#787b86] absolute left-3 top-2.5" />
              <input
                type="text"
                required
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Contoh: budi99"
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#131722] border border-[#2a2e39] rounded-md text-white focus:outline-none focus:border-[#2962ff]"
              />
            </div>
          </div>

          {mode === "register" && (
            <div>
              <label className="block text-[11px] text-[#787b86] mb-1">
                Nickname (Tampil saat Mabar)
              </label>
              <div className="relative">
                <UserPlus className="w-4 h-4 text-[#787b86] absolute left-3 top-2.5" />
                <input
                  type="text"
                  required
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Contoh: Budi Gold"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#131722] border border-[#2a2e39] rounded-md text-white focus:outline-none focus:border-[#2962ff]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] text-[#787b86] mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#787b86] absolute left-3 top-2.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 4 karakter"
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#131722] border border-[#2a2e39] rounded-md text-white focus:outline-none focus:border-[#2962ff]"
              />
            </div>
          </div>

          {authError && (
            <div className="px-3 py-2 rounded bg-[#f23645]/15 border border-[#f23645]/40 text-xs text-[#f23645]">
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-md bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-bold cursor-pointer transition-colors disabled:opacity-50"
          >
            {busy
              ? "Memproses..."
              : mode === "login"
                ? "Masuk & Muat Workspace"
                : "Buat Akun & Mulai Trading"}
          </button>
        </form>

        <div className="mt-4 pt-3 border-t border-[#2a2e39] text-[11px] text-[#787b86] text-center">
          Akun bawaan: <span className="text-[#d1d4dc] font-mono">demo</span> /{" "}
          <span className="text-[#d1d4dc] font-mono">123456</span> (atau daftar akun baru)
        </div>
      </div>
    </div>
  );
};
