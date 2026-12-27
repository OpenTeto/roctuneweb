import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, typography } from "../../theme/tokens";

/** Placeholder — replaced with the real screen in Phase 4. */
export default function Screen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Norys — "characters"</Text>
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
  text: { color: colors.alabaster400, fontFamily: typography.sans, fontSize: 13 },
});
