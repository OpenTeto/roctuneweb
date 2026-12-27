import type { Metadata } from "next";
import { AboutExperience } from "@/components/AboutExperience";

export const metadata: Metadata = {
  title: "Norys",
  description:
    "Characters with a real memory. Stories that never reset.",
};

export default function HomePage() {
  return <AboutExperience />;
}
