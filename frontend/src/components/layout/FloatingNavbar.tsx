"use client";

import React from "react";
import { ArrowUpRight, LogOut, User as UserIcon } from "lucide-react";
import { useStudioStore, type StudioTab } from "@/store/useStudioStore";
import { UI_COPY, type AppLanguage } from "@/lib/i18n";

const LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: "EN", label: "EN" },
  { code: "KN", label: "ಕನ್ನಡ" },
  { code: "HI", label: "हिंदी" },
];

export function FloatingNavbar() {
  const activeTab = useStudioStore((s) => s.activeTab);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const language = useStudioStore((s) => s.language);
  const setLanguage = useStudioStore((s) => s.setLanguage);
  const setScanModalOpen = useStudioStore((s) => s.setScanModalOpen);
  const currentUser = useStudioStore((s) => s.currentUser);
  const logout = useStudioStore((s) => s.logout);

  const copy = UI_COPY[language];

  const tabs: { id: StudioTab; label: string }[] = [
    { id: "studio", label: copy.tabs.studio },
    { id: "rag", label: copy.tabs.rag },
    { id: "kvk", label: copy.tabs.kvk },
    { id: "history", label: copy.tabs.history },
  ];

  return (
    <header className="sticky top-0 z-40 w-full px-4 pt-3 pb-2 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
        {/* Left: Brand Mark */}
        <div className="flex items-center gap-2.5 rounded-full bg-[#183821]/90 px-4 py-2 border border-white/12 backdrop-blur-md">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#D2F33C] shrink-0"
          >
            <path
              d="M19.5 4.5C12.5 4.5 6.5 8.5 5 16.5C11.5 16.5 17.5 12.5 19.5 4.5Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M5 19.5C6.5 15 10.5 11.5 15.5 8.5"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-display-tight text-sm sm:text-base font-bold text-[#F4F6F4]">
            FASALRAKSHAK-3D
          </span>
        </div>

        {/* Center: Translucent Dark-Green Pill Tabs */}
        <nav
          aria-label="Workspace modes"
          className="order-3 w-full lg:order-2 lg:w-auto flex items-center justify-center"
        >
          <div className="flex w-full lg:w-auto items-center justify-between sm:justify-center gap-1 rounded-full backdrop-blur-md bg-[#0C1F12]/80 border border-white/15 p-1.5 overflow-x-auto">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs sm:text-sm transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#D2F33C] text-[#0D2012] font-bold shadow-sm"
                      : "text-[#F4F6F4]/80 font-medium hover:text-white hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Right: Trilingual Selector + Electric Lime CTA */}
        <div className="order-2 lg:order-3 flex items-center gap-2.5">
          <div
            role="group"
            aria-label="Language selector"
            className="hidden sm:flex items-center rounded-full bg-[#183821]/90 border border-white/12 p-1 text-xs"
          >
            {LANGUAGES.map((lang, idx) => {
              const active = language === lang.code;
              return (
                <React.Fragment key={lang.code}>
                  <button
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`rounded-full px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-white/15 text-[#D2F33C]"
                        : "text-[#F4F6F4]/70 hover:text-white"
                    }`}
                  >
                    {lang.label}
                  </button>
                  {idx < LANGUAGES.length - 1 && (
                    <span className="text-white/20 select-none">|</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setScanModalOpen(true)}
            className="group flex items-center gap-2.5 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] text-[#0D2012] pl-4 pr-1.5 py-1.5 text-xs sm:text-sm font-bold transition-colors shadow-md cursor-pointer"
          >
            <span>{copy.scanLeaf}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0D2012] text-[#D2F33C] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </button>

          {currentUser && (
            <div className="flex items-center gap-1.5 rounded-full bg-[#183821]/90 pl-2.5 pr-1 py-1 border border-white/12 text-xs">
              <UserIcon className="h-3.5 w-3.5 text-[#D2F33C] shrink-0" />
              <span className="hidden md:inline max-w-[130px] truncate font-medium text-[#F4F6F4]/90">
                {currentUser.full_name.split(" ")[0]}
              </span>
              <button
                type="button"
                onClick={logout}
                title={`Logout (${currentUser.email})`}
                aria-label="Logout"
                className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-rose-500/80 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
