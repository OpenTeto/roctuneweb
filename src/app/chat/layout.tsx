import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Norys Web App",
  description: "Norys Web App with live Appwrite sync and 32K context.",
};

export default function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
