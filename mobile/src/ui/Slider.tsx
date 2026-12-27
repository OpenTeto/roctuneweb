import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import * as Haptics from "expo-haptics";
import { colors, radii, typography } from "../theme/tokens";

const KNOB = 26;
const TRACK = 4;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Snap to `step` and kill float dust (0.30000000000000004). */
function snap(v: number, min: number, max: number, step: number): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0;
  if (!safeStep) return clamp(v, min, max);
  const snapped = Math.round((v - min) / safeStep) * safeStep + min;
  const decimals = Math.max(0, Math.min(6, Math.ceil(-Math.log10(safeStep)) + 1));
  return clamp(Number(snapped.toFixed(decimals)), min, max);
}

export interface SliderProps {
  label: string;
  value: number;
  minimumValue: number;
  maximumValue: number;
  /** Snap increment. Defaults to 0.01. */
  step?: number;
  disabled?: boolean;
  /** Value formatter for the readout (e.g. maxTokens → "1,024"). */
  formatValue?: (value: number) => string;
  /** Committed once when the gesture ends or the track is tapped. */
  onSlidingComplete: (value: number) => void;
}

/**
 * Dependency-free iOS-style slider on PanResponder.
 * Dragging updates local state for a live readout; the parent is only
 * notified on release so it can persist one write per interaction.
 */
export function Slider({
  label,
  value,
  minimumValue,
  maximumValue,
  step = 0.01,
  disabled = false,
  formatValue,
  onSlidingComplete,
}: SliderProps) {
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState(value);

  const widthRef = useRef(0);
  const draftRef = useRef(value);
  const startRef = useRef(value);
  const touchXRef = useRef(0);
  const snapRef = useRef({ value, dragging });
  snapRef.current = { value, dragging };

  const latest = useRef({ minimumValue, maximumValue, step, disabled, onSlidingComplete });
  latest.current = { minimumValue, maximumValue, step, disabled, onSlidingComplete };

  // External value changes win whenever the user is not mid-drag.
  useEffect(() => {
    if (!snapRef.current.dragging) setDraft(value);
  }, [value]);

  const valueAtTouchX = (touchX: number): number => {
    const { minimumValue: min, maximumValue: max, step: st } = latest.current;
    const usable = Math.max(1, widthRef.current - KNOB);
    const ratio = clamp((touchX - KNOB / 2) / usable, 0, 1);
    return snap(min + ratio * (max - min), min, max, st);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !latest.current.disabled,
        onMoveShouldSetPanResponder: () => !latest.current.disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const next = valueAtTouchX(e.nativeEvent.locationX);
          startRef.current = next;
          touchXRef.current = e.nativeEvent.locationX;
          draftRef.current = next;
          setDraft(next);
          setDragging(true);
        },
        onPanResponderMove: (_e, gesture) => {
          const next = valueAtTouchX(touchXRef.current + gesture.dx);
          if (next !== draftRef.current) {
            draftRef.current = next;
            setDraft(next);
            void Haptics.selectionAsync();
          }
        },
        onPanResponderRelease: () => {
          setDragging(false);
          void Haptics.selectionAsync();
          latest.current.onSlidingComplete(draftRef.current);
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          latest.current.onSlidingComplete(draftRef.current);
        },
      }),
    // valueAtTouchX only reads refs, so the responders never need rebuilding.
    []
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    widthRef.current = w;
    setWidth(w);
  };

  const shown = dragging ? draft : value;
  const ratio = clamp(
    (shown - minimumValue) / Math.max(0.0001, maximumValue - minimumValue),
    0,
    1
  );
  const usable = Math.max(0, width - KNOB);
  const tint = disabled ? colors.muted : colors.accent;
  const text = formatValue ? formatValue(shown) : String(Number(shown.toFixed(3)));

  return (
    <View style={[st.wrap, disabled && { opacity: 0.5 }]}>
      <View style={st.header}>
        <Text style={st.label}>{label}</Text>
        <Text style={st.value}>{text}</Text>
      </View>
      <View
        onLayout={onLayout}
        style={st.hit}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        accessibilityValue={{ min: minimumValue, max: maximumValue, now: shown }}
        {...pan.panHandlers}
      >
        <View style={st.track}>
          <View style={[st.fill, { width: ratio * usable, backgroundColor: tint }]} />
        </View>
        <View
          style={[
            st.knob,
            {
              left: ratio * usable,
              borderColor: tint,
              transform: [{ scale: dragging ? 1.12 : 1 }],
            },
          ]}
        />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 6 },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  label: { color: colors.alabaster300, fontFamily: typography.sansMedium, fontSize: 12 },
  value: { color: colors.accentTint, fontFamily: typography.mono, fontSize: 12 },
  hit: { height: 36, justifyContent: "center" },
  track: {
    height: TRACK,
    marginHorizontal: KNOB / 2,
    borderRadius: radii.pill,
    backgroundColor: colors.obsidian600,
    overflow: "hidden",
  },
  fill: { height: TRACK, borderRadius: radii.pill },
  knob: {
    position: "absolute",
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: colors.white,
    borderWidth: 2,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
});
