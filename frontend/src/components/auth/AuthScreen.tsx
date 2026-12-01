"use client";

import React, { useState } from "react";
import { AlertCircle, Leaf, Loader2, LogIn, Sparkles, UserPlus } from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

export function AuthScreen() {
  const login = usePlantStore((s) => s.login);
  const register = usePlantStore((s) => s.register);
  const isAuthLoading = usePlantStore((s) => s.isAuthLoading);
  const authError = usePlantStore((s) => s.authError);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!email.trim() || !email.includes("@")) {
      setLocalError("Please enter a valid email address.");
      return;
    }
    if (password.length < 4) {
      setLocalError("Password must be at least 4 characters.");
      return;
    }

    if (mode === "login") {
      await login(email.trim(), password);
    } else {
      await register(email.trim(), password, fullName.trim() || email.split("@")[0]);
    }
  };

  const handleDemoLogin = async () => {
    setLocalError(null);
    await login("farmer@fasalrakshak.in", "farmer123");
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#112A18] px-4 py-10 text-[#F4F6F4]">
      <div className="w-full max-w-md overflow-hidden rounded-[28px] border border-white/15 bg-[#F4F6F4] text-[#112A18] shadow-2xl">
        {/* Deep Forest Green Brand Header */}
        <div className="bg-[#183821] px-6 py-6 text-[#F4F6F4] border-b border-white/12">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#D2F33C] text-[#0D2012]">
              <Leaf className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display-tight text-lg font-bold tracking-tight text-white">
                FASALRAKSHAK-3D
              </h1>
              <p className="text-xs text-[#D2F33C]">
                Crop Doctor 3D · ICAR Agritech Diagnostics
              </p>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="mt-5 grid grid-cols-2 rounded-full bg-[#0C1F12]/80 p-1 border border-white/12">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setLocalError(null);
              }}
              className={`rounded-full py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                mode === "login"
                  ? "bg-[#D2F33C] text-[#0D2012]"
                  : "text-[#F4F6F4]/75 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setLocalError(null);
              }}
              className={`rounded-full py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                mode === "register"
                  ? "bg-[#D2F33C] text-[#0D2012]"
                  : "text-[#F4F6F4]/75 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4">
          {displayError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{displayError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-semibold text-[#112A18]/80 mb-1">
                  Farmer / Agronomist Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ramesh Gowda"
                  className="w-full rounded-xl border border-[#DCE2DD] bg-white px-3.5 py-2.5 text-sm text-[#112A18] focus:outline-none focus:border-[#112A18]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#112A18]/80 mb-1">
                Email ID
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="farmer@fasalrakshak.in"
                className="w-full rounded-xl border border-[#DCE2DD] bg-white px-3.5 py-2.5 text-sm text-[#112A18] focus:outline-none focus:border-[#112A18]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#112A18]/80 mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#DCE2DD] bg-white px-3.5 py-2.5 text-sm text-[#112A18] focus:outline-none focus:border-[#112A18]"
              />
            </div>

            <button
              type="submit"
              disabled={isAuthLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#112A18] hover:bg-[#183821] px-4 py-2.5 text-sm font-bold text-[#D2F33C] transition-colors cursor-pointer disabled:opacity-60"
            >
              {isAuthLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : mode === "login" ? (
                <LogIn className="h-4 w-4" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              <span>{mode === "login" ? "Sign In to Studio" : "Create Farmer Account"}</span>
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#DCE2DD]" />
            <span className="mx-3 shrink text-[10px] font-bold uppercase tracking-wider text-[#112A18]/45">
              Or Quick Access
            </span>
            <div className="flex-grow border-t border-[#DCE2DD]" />
          </div>

          {/* Prominent Instant Demo Farmer Login Button */}
          <button
            type="button"
            onClick={() => void handleDemoLogin()}
            disabled={isAuthLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] px-4 py-2.5 text-sm font-bold text-[#0D2012] shadow-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>Instant Demo Farmer Login</span>
          </button>
          <p className="text-center text-[11px] text-[#112A18]/55">
            Demo account: <code className="font-mono">farmer@fasalrakshak.in</code> /{" "}
            <code className="font-mono">farmer123</code>
          </p>
        </div>
      </div>
    </div>
  );
}
