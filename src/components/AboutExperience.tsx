"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CinematicHero } from "./CinematicHero";
import { WaveStoryCinema } from "./WaveStoryCinema";
import { ScrollCinemaTheatre } from "./ScrollCinemaTheatre";
import {
  CobaltPortalFinale,
  ScrollLitManifesto,
} from "./StoryWorldsAndFinale";

const WaitlistModal = dynamic(
  () => import("./WaitlistModal").then((m) => m.WaitlistModal),
  { ssr: false }
);

export function AboutExperience() {
  const router = useRouter();
  const [waitlistOpen, setWaitlistOpen] = useState(false);

  const handleNavigate = (href: string) => {
    if (href === "/") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (href === "#waitlist") {
      setWaitlistOpen(true);
      return;
    }
    if (href === "/privacy") {
      router.push("/privacy");
      return;
    }
  };

  return (
    <div className="min-h-screen bg-[#000000] text-[#f5f5f7] selection:bg-[#0a84ff]/30">
      {/* Unified pinned Hero -> rising blue wave -> "Four things..." -> 4 WebGL light-sculpture cinema chapters */}
      <WaveStoryCinema
        hero={<CinematicHero id="hero-stage" onNavigate={handleNavigate} />}
        waveHeight={0.54}
        waveWidth={0.36}
        softness={0.44}
        restReveal={0.145}
        grain={5}
        gradient={["#10192d", "#1c3d7a", "#0a84ff", "#0c1d3d", "#000000"]}
        afterColor="#000000"
      />

      {/* Clean-slate full-bleed cinema acts below */}
      <ScrollCinemaTheatre />

      <ScrollLitManifesto />
      <CobaltPortalFinale onNavigate={handleNavigate} />

      {waitlistOpen ? (
        <WaitlistModal
          open={waitlistOpen}
          onClose={() => setWaitlistOpen(false)}
        />
      ) : null}
    </div>
  );
}
