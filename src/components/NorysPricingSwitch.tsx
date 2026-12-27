"use client";

import React, { useId } from "react";
import { motion, useReducedMotion } from "motion/react";

export interface PricingSwitchOption<T extends string> {
  value: T;
  label: string;
}

interface NorysPricingSwitchProps<T extends string> {
  options: readonly PricingSwitchOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  layoutId?: string;
  className?: string;
}

export function NorysPricingSwitch<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  layoutId,
  className = "",
}: NorysPricingSwitchProps<T>) {
  const uniqueId = useId();
  const switchLayoutId = layoutId ?? `norys-pricing-switch-${uniqueId}`;
  const prefersReducedMotion = useReducedMotion();

  const colsClass =
    options.length === 2
      ? "grid-cols-2"
      : options.length === 3
      ? "grid-cols-3"
      : "grid-flow-col auto-cols-fr";

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = options.findIndex((o) => o.value === value);
    if (idx === -1) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onChange(options[(idx + 1) % options.length].value);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onChange(options[(idx - 1 + options.length) % options.length].value);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`relative grid ${colsClass} rounded-full bg-[#121214] border border-white/[0.08] p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 h-11 rounded-full px-3 text-[13.5px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]/70 active:scale-[0.98] ${
              active ? "text-white" : "text-[#8E8E93] hover:text-[#EBEBF5]"
            }`}
          >
            {active && (
              <motion.span
                layoutId={switchLayoutId}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.01 }
                    : { type: "spring", stiffness: 560, damping: 38, mass: 0.85 }
                }
                className="absolute inset-0 -z-10 rounded-full bg-[#2C2C2E] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_2px_10px_rgba(0,0,0,0.35)]"
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
