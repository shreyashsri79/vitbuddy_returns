import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from "react-native";

const nativeDriver = Platform.OS !== "web";
const MotionContext = createContext(true);
const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

/** One OS listener for the app. Native motion stays off until its preference resolves. */
export function MotionProvider({ children }: React.PropsWithChildren) {
  const [reduced, setReduced] = useState(() =>
    Platform.OS === "web" && typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : true,
  );
  useEffect(() => {
    if (Platform.OS === "web") {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      const update = () => setReduced(query.matches);
      update();
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    }
    let alive = true;
    let receivedEvent = false;
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (value) => {
        receivedEvent = true;
        setReduced(value);
      },
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive && !receivedEvent) setReduced(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return (
    <MotionContext.Provider value={reduced}>{children}</MotionContext.Provider>
  );
}
export const useReducedMotion = () => useContext(MotionContext);

/** Replays without remounting children, preserving form state and scroll position. */
export function MotionView({
  children,
  trigger,
  style,
  testID,
  pointerEvents,
  enabled = true,
  compact = false,
}: React.PropsWithChildren<{
  trigger?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  pointerEvents?: "auto" | "none" | "box-none" | "box-only";
  enabled?: boolean;
  compact?: boolean;
}>) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    progress.stopAnimation();
    if (reduced || !enabled) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: compact ? 160 : 220,
      easing: easeOut,
      useNativeDriver: nativeDriver,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [trigger, reduced, enabled, compact, progress]);
  return (
    <Animated.View
      testID={testID}
      pointerEvents={pointerEvents}
      style={[
        style,
        {
          opacity: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.65, 1],
          }),
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [compact ? 4 : 8, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** Same layout and semantics as Pressable; transform-only feedback does not shift siblings. */
export function MotionPressable({
  style,
  children,
  onPressIn,
  onPressOut,
  disabled,
  ...props
}: PressableProps) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced || disabled) {
      scale.stopAnimation();
      scale.setValue(1);
    }
    return () => scale.stopAnimation();
  }, [reduced, disabled, scale]);
  const animate = (down: boolean) => {
    setPressed(down);
    if (reduced) return;
    scale.stopAnimation();
    if (down) {
      Animated.timing(scale, {
        toValue: 0.975,
        duration: 85,
        easing: Easing.out(Easing.quad),
        useNativeDriver: nativeDriver,
        isInteraction: false,
      }).start();
    } else {
      Animated.spring(scale, {
        toValue: 1,
        stiffness: 380,
        damping: 26,
        mass: 0.6,
        overshootClamping: true,
        useNativeDriver: nativeDriver,
        isInteraction: false,
      }).start();
    }
  };
  const state = { pressed: !disabled && pressed };
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={(event) => {
        animate(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        animate(false);
        onPressOut?.(event);
      }}
      style={[
        typeof style === "function" ? style(state) : style,
        { transform: [{ scale }] },
      ]}
    >
      {typeof children === "function" ? children(state) : children}
    </AnimatedPressable>
  );
}

/** Measured positions work with responsive widths and RTL layout. */
export function SlidingPill({
  x,
  width,
  dark,
}: {
  x: number;
  width: number;
  dark: boolean;
}) {
  const reduced = useReducedMotion();
  const [position] = useState(() => new Animated.Value(x));
  const previousWidth = useRef(width);
  useEffect(() => {
    position.stopAnimation();
    if (reduced || previousWidth.current !== width) {
      position.setValue(x);
      previousWidth.current = width;
      return;
    }
    const animation = Animated.spring(position, {
      toValue: x,
      stiffness: 340,
      damping: 30,
      mass: 0.7,
      overshootClamping: true,
      useNativeDriver: nativeDriver,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [x, width, reduced, position]);
  return (
    <Animated.View
      testID="dock-selection"
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 6,
        bottom: 6,
        left: 0,
        width,
        borderRadius: 30,
        borderWidth: 1,
        borderColor: dark ? "#ffffff38" : "#ffffffcc",
        backgroundColor: dark ? "#ffffff22" : "#ffffff80",
        transform: [{ translateX: position }],
      }}
    />
  );
}
