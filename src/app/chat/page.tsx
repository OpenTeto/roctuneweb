"use client";

import React from "react";
import { AuthGate } from "@/components/AuthGate";
import { DashboardShell } from "@/components/DashboardShell";

const CHAT_ALLOWED_USER_IDS = ["FZgr2VCpEnZq32MP2sOrwvxp9ns1"] as const;

export default function ChatPage() {
  return (
    <AuthGate allowedUserIds={CHAT_ALLOWED_USER_IDS}>
      {(user) => <DashboardShell user={user} />}
    </AuthGate>
  );
}
