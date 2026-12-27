"use client";

import React from "react";

export interface IosSegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface IosSegmentedControlProps<T extends string> {
  value: T;
  options: ReadonlyArray<IosSegmentedOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Apple iOS 26 Dark Mode pill segmented control:
 * recessed pill track, graphite-glass sliding capsule with top specular rim,
 * and clean borderless typography.
 */
export function IosSegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = "md",
  className = "",
}: IosSegmentedControlProps<T>) {
  const count = options.length;
  const rawIdx = options.findIndex((o) => o.value === value);
  const selectedIndex = rawIdx >= 0 ? rawIdx : 0;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative grid p-[3px] rounded-full bg-black/45 ring-1 ring-white/[0.07] select-none ${
        size === "sm" ? "h-[30px]" : "h-[34px]"
      } ${className}`}
      style={{
        gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
      }}
    >
      {/* Concentric sliding graphite-glass iOS pill */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full ring-1 ring-white/[0.1] shadow-[0_2px_10px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.09)] transition-transform duration-[300ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.01) 100%), #2E2E32",
          width: `calc((100% - 6px) / ${count})`,
          transform: `translateX(${selectedIndex * 100}%)`,
        }}
      />

      {options.map((opt) => {
        const isSelected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 h-full px-2.5 rounded-full tracking-[-0.01em] truncate transition-colors duration-200 active:opacity-70 ${
              size === "sm" ? "text-[12px]" : "text-[13px]"
            } ${
              isSelected
                ? "font-semibold text-white"
                : "font-medium text-[#8E8E93] hover:text-white/90"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
