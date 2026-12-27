"use client";

import { motion, type Transition } from "motion/react";
import { cn } from "@/lib/utils";

interface VerticalCutRevealProps {
  children: string;
  splitBy?: "words" | "characters" | "lines";
  staggerDuration?: number;
  staggerFrom?: "first" | "last" | "center";
  reverse?: boolean;
  containerClassName?: string;
  wordLevelClassName?: string;
  elementLevelClassName?: string;
  transition?: Transition;
}

export function VerticalCutReveal({
  children,
  splitBy = "words",
  staggerDuration = 0.08,
  staggerFrom = "first",
  reverse = false,
  containerClassName,
  wordLevelClassName,
  elementLevelClassName,
  transition = { type: "spring", stiffness: 220, damping: 32 },
}: VerticalCutRevealProps) {
  const items =
    splitBy === "characters"
      ? Array.from(children)
      : splitBy === "lines"
        ? children.split("\n")
        : children.split(" ");

  const getDelay = (index: number) => {
    const total = items.length;
    if (staggerFrom === "last") return (total - 1 - index) * staggerDuration;
    if (staggerFrom === "center") {
      return Math.abs(Math.floor(total / 2) - index) * staggerDuration;
    }
    return index * staggerDuration;
  };

  return (
    <span className={cn("inline-flex flex-wrap", containerClassName)}>
      {items.map((item, i) => (
        <span
          key={`${item}-${i}`}
          className={cn(
            "inline-flex overflow-hidden",
            splitBy === "words" && i < items.length - 1 && "mr-[0.25em]",
            wordLevelClassName
          )}
        >
          <motion.span
            initial={{ y: reverse ? "-100%" : "100%", opacity: 0 }}
            whileInView={{ y: 0, opacity: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ ...transition, delay: getDelay(i) }}
            className={cn("inline-block", elementLevelClassName)}
          >
            {item === " " ? "\u00A0" : item}
          </motion.span>
        </span>
      ))}
    </span>
  );
}
