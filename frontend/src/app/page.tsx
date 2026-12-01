"use client";

import React, { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { FloatingNavbar } from "@/components/layout/FloatingNavbar";
import { StudioStage } from "@/components/three/StudioStage";
import { StudioHudControls } from "@/components/studio/StudioHudControls";
import { DiagnosticPanel } from "@/components/studio/DiagnosticPanel";
import { ScanLeafModal } from "@/components/studio/ScanLeafModal";
import { SecondaryTabView } from "@/components/studio/SecondaryTabs";
import { VoiceAssistantDock } from "@/components/voice/VoiceAssistantDock";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { usePlantStore } from "@/store/usePlantStore";

export default function HomePage() {
  const activeTab = usePlantStore((s) => s.activeTab);
  const authReady = usePlantStore((s) => s.authReady);
  const authToken = usePlantStore((s) => s.authToken);
  const initAuth = usePlantStore((s) => s.initAuth);
  const fetchWeatherGuardrail = usePlantStore((s) => s.fetchWeatherGuardrail);
  const fetchRagStatus = usePlantStore((s) => s.fetchRagStatus);
  const hydrateSpecimenDosage = usePlantStore((s) => s.hydrateSpecimenDosage);

  useEffect(() => {
    void initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (!authToken) return;
    void fetchWeatherGuardrail();
    void fetchRagStatus();
    void hydrateSpecimenDosage();
  }, [authToken, fetchWeatherGuardrail, fetchRagStatus, hydrateSpecimenDosage]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#112A18] text-[#D2F33C]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        <span className="font-display text-sm font-semibold">
          Initializing FasalRakshak-3D...
        </span>
      </div>
    );
  }

  if (!authToken) {
    return <AuthScreen />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#112A18] text-[#F4F6F4]">
      <FloatingNavbar />

      <main className="flex-1">
        {activeTab === "studio" ? (
          <div className="mx-auto max-w-[1440px] px-4 pb-3 pt-1 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-4 min-h-[calc(100vh-76px)] lg:h-[calc(100vh-76px)] lg:grid-cols-12">
              {/* Left / Main Stage: ~65% width on desktop */}
              <section
                aria-label="3D Botanical Twin Viewport"
                className="relative h-[500px] sm:h-[560px] lg:h-full lg:col-span-8"
              >
                <StudioStage />
                <StudioHudControls />
              </section>

              {/* Right Diagnostic Panel: ~35% width on desktop */}
              <section
                aria-label="Specimen Diagnostics"
                className="lg:h-full lg:col-span-4 min-h-0"
              >
                <DiagnosticPanel />
              </section>
            </div>
          </div>
        ) : (
          <SecondaryTabView mode={activeTab} />
        )}
      </main>

      <ScanLeafModal />
      <VoiceAssistantDock />
    </div>
  );
}
