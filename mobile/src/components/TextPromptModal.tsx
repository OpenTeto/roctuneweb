import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Input } from "../ui";
import { colors, radii, spacing, typography } from "../theme/tokens";

export interface TextPromptModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  maxLength?: number;
  onCancel: () => void;
  onConfirm: (value: string) => void | Promise<void>;
}

/**
 * Cross-platform replacement for iOS-only `Alert.prompt`.
 * Uses the mobile UI kit (`Input`, `Button`) inside a centered modal sheet.
 */
export function TextPromptModal({
  visible,
  title,
  subtitle,
  placeholder,
  initialValue = "",
  confirmLabel = "Save",
  cancelLabel = "Cancel",
  maxLength = 120,
  onCancel,
  onConfirm,
}: TextPromptModalProps) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setValue(initialValue);
      setBusy(false);
    }
  }, [visible, initialValue]);

  const trimmed = value.trim();

  async function handleConfirm() {
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onConfirm(trimmed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <KeyboardAvoidingView
        style={st.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!busy) onCancel();
          }}
        />
        <View style={st.card}>
          <View style={st.header}>
            <Text style={st.title}>{title}</Text>
            {subtitle ? <Text style={st.subtitle}>{subtitle}</Text> : null}
          </View>
          <Input
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            maxLength={maxLength}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void handleConfirm()}
          />
          <View style={st.actions}>
            <View style={st.actionItem}>
              <Button
                title={cancelLabel}
                kind="secondary"
                disabled={busy}
                onPress={onCancel}
              />
            </View>
            <View style={st.actionItem}>
              <Button
                title={confirmLabel}
                kind="primary"
                busy={busy}
                disabled={!trimmed}
                onPress={() => void handleConfirm()}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.scrim,
  },
  card: {
    backgroundColor: colors.obsidian800,
    borderRadius: radii.cardLarge,
    padding: spacing.xl,
    gap: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    color: colors.white,
    fontFamily: typography.sansBold,
    fontSize: 18,
  },
  subtitle: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  actionItem: {
    flex: 1,
  },
});
