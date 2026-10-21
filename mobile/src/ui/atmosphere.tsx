import { LinearGradient } from "expo-linear-gradient";
import { createContext } from "react";
import { Image, StyleSheet, View } from "react-native";
import { usePreferences, useTheme } from "./preferences";
export const AmbientContext = createContext(false);
/** Campus photography stays behind the top of the page and fades into the canvas. */
export function Atmosphere() {
  const theme = useTheme();
  const { preferences, systemReduceTransparency } = usePreferences();
  const c = theme.colors;
  const solid = preferences.reduceTransparency || systemReduceTransparency;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { overflow: "hidden", backgroundColor: c.paper },
      ]}
    >
      {!solid && (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 320,
            overflow: "hidden",
          }}
        >
          <Image
            source={require("../../assets/images/vit-bhopal.jpg")}
            resizeMode="cover"
            accessible={false}
            style={[
              StyleSheet.absoluteFill,
              { width: "100%", height: "100%", transform: [{ scale: 1.06 }] },
            ]}
          />
          <LinearGradient
            colors={
              theme.dark
                ? [`${c.paper}9c`, `${c.paper}b8`, c.paper]
                : [`${c.paper}c0`, `${c.paper}b8`, c.paper]
            }
            locations={[0, 0.35, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={[`${c.peach}28`, "#ffffff00", "#ffffff00"]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      )}
    </View>
  );
}
