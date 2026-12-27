import type { Metadata } from "next";
import React, { Suspense } from "react";
import { SubscribeView } from "@/components/SubscribeView";

export const metadata: Metadata = {
  title: "Subscribe | Norys",
  description:
    "Compare Norys plans and launch month pricing for Kohai and Shinobi.",
};

export default function SubscribePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-black text-white flex items-center justify-center">
          <div className="h-4 w-24 rounded-full bg-[#1C1C1E] animate-pulse" />
        </main>
      }
    >
      <SubscribeView />
    </Suspense>
  );
}
