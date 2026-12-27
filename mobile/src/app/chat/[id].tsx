import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { colors, typography } from "../../theme/tokens";

/** Phase-1 placeholder; the flagship chat screen lands in Phase 4. */
export default function ChatDetailPlaceholder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Chat {id ?? ""}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    color: colors.alabaster400,
    fontFamily: typography.sans,
    fontSize: 13,
  },
});
