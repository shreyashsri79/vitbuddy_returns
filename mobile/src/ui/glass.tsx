import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import React from "react";
import { Platform, StyleSheet, StyleProp, ViewStyle, View } from "react-native";
import { usePreferences, useTheme } from "./preferences";
export function GlassSurface({
  children,
  target,
  style,
  radius = 32,
}: React.PropsWithChildren<{
  target?: React.RefObject<React.ComponentRef<typeof View> | null>;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}>) {
  const theme = useTheme();
  const { preferences, systemReduceTransparency } = usePreferences();
  const opaque =
    preferences.reduceTransparency ||
    systemReduceTransparency ||
    (Platform.OS === "android" && (!target || Number(Platform.Version) < 31));
  const native =
    Platform.OS === "ios" &&
    !opaque &&
    isGlassEffectAPIAvailable() &&
    isLiquidGlassAvailable();
  return (
    <View
      style={[
        {
          borderRadius: radius,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: theme.dark ? "#ffffff4d" : "#ffffffe6",
          boxShadow: theme.dark
            ? "0 12px 40px #00000055"
            : "0 12px 40px #17211830",
        },
        style,
      ]}
    >
      {opaque ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.colors.surface },
          ]}
        />
      ) : native ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme={theme.dark ? "dark" : "light"}
          tintColor={theme.dark ? "#101a3028" : "#ffffff28"}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={52}
          tint={theme.dark ? "dark" : "light"}
          style={StyleSheet.absoluteFill}
        />
      )}
      {!opaque && !native && theme.dark && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: "#10182799" }]}
        />
      )}
      {!opaque && (
        <LinearGradient
          pointerEvents="none"
          colors={
            theme.dark
              ? ["#ffffff16", "#ffffff00", "#ffffff0c"]
              : ["#ffffff8c", "#ffffff0d", "#ffffff30"]
          }
          locations={[0, 0.45, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {children}
    </View>
  );
}
