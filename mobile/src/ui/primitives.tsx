import { MotionView, MotionPressable as Pressable } from "./motion";
import { ArrowRight, Inbox, LucideIcon, Search, X } from "lucide-react-native";
import React, { useContext, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AmbientContext, Atmosphere } from "./atmosphere";
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { fonts as f, radius } from "./theme";
import { useLanguage, useTheme } from "./preferences";
export function Txt({
  children,
  size = 15,
  color,
  weight = "body",
  style,
  numberOfLines,
  translate = true,
}: React.PropsWithChildren<{
  size?: number;
  color?: string;
  weight?: keyof typeof f;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  translate?: boolean;
}>) {
  const { colors: c } = useTheme();
  color ??= c.ink;
  const { t, language, rtl } = useLanguage();
  const nodes = React.Children.toArray(children);
  const text = nodes.every(
    (node) => typeof node === "string" || typeof node === "number",
  )
    ? nodes.join("")
    : null;
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontFamily: language === "en" ? f[weight] : undefined,
          fontWeight:
            language !== "en" && (weight === "bold" || weight === "heading")
              ? "700"
              : undefined,
          writingDirection: rtl ? "rtl" : "ltr",
          flexShrink: 1,
          fontSize: Math.max(size, 12),
          color,
          lineHeight: Math.max(size, 12) * (language === "en" ? 1.4 : 1.6),
        },
        style,
      ]}
    >
      {translate && text !== null ? t(text) : children}
    </Text>
  );
}
export function Row({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <View
      style={[{ flexDirection: "row", alignItems: "center", gap: 10 }, style]}
    >
      {children}
    </View>
  );
}
export function Card({
  children,
  style,
  onPress,
  label,
}: React.PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  label?: string;
}>) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const base: ViewStyle = {
    paddingVertical: 18,
    backgroundColor: "transparent",
    borderBottomWidth: 1,
    borderColor: c.line,
    borderRadius: 0,
    gap: 12,
  };
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ? t(label) : undefined}
      onPress={onPress}
      style={({ pressed }) => [base, style, pressed && { opacity: 0.8 }]}
    >
      {children}
    </Pressable>
  ) : (
    <View style={[base, style]}>{children}</View>
  );
}
export function Button({
  label,
  onPress,
  variant = "primary",
  icon: Icon,
  disabled,
  small,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "dark";
  icon?: LucideIcon;
  disabled?: boolean;
  small?: boolean;
}) {
  const { colors: c } = useTheme();
  const bg =
    variant === "primary"
      ? c.action
      : variant === "dark"
        ? c.ink
        : variant === "secondary"
          ? c.surface
          : "transparent";
  const fg =
    variant === "primary" ? c.onAction : variant === "dark" ? c.onInk : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        flexShrink: 1,
        paddingHorizontal: small ? 14 : 20,
        paddingVertical: small ? 10 : 13,
        borderRadius: radius.sm,
        backgroundColor: bg,
        borderWidth: variant === "secondary" ? 1 : 0,
        borderColor: c.line,
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.65 : pressed ? 0.8 : 1,
      })}
    >
      {Icon && <Icon size={17} color={fg} strokeWidth={1.8} />}
      <Txt weight="bold" size={small ? 13 : 15} color={fg}>
        {label}
      </Txt>
    </Pressable>
  );
}
export function IconButton({
  icon: Icon,
  label,
  onPress,
  active = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ? t(label) : undefined}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius.pill,
        backgroundColor: active ? c.peach : pressed ? c.line : "transparent",
      })}
    >
      <Icon size={21} color={active ? c.orange : c.ink} strokeWidth={1.7} />
    </Pressable>
  );
}
export function Tag({
  children,
  color,
  bg,
}: React.PropsWithChildren<{ color?: string; bg?: string }>) {
  const { colors: c } = useTheme();
  color ??= c.green;
  bg ??= c.sage;
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexShrink: 1,
        backgroundColor: bg,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 6,
      }}
    >
      <Txt size={10} color={color} weight="bold" style={{ letterSpacing: 0.3 }}>
        {children}
      </Txt>
    </View>
  );
}
export function Section({
  title,
  action,
  onPress,
  eyebrow,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
  eyebrow?: string;
}) {
  const { colors: c } = useTheme();
  return (
    <Row
      style={{
        justifyContent: "space-between",
        marginBottom: 10,
        marginTop: 0,
      }}
    >
      <View style={{ flex: 1 }}>
        {!!eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <Txt size={20} weight="heading">
          {title}
        </Txt>
      </View>
      {!!action && (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={{
            minHeight: 44,
            flexShrink: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Txt size={13} weight="bold" color={c.orange}>
            {action}
          </Txt>
          <ArrowRight size={15} color={c.orange} />
        </Pressable>
      )}
    </Row>
  );
}
export function Eyebrow({
  children,
  color,
}: React.PropsWithChildren<{ color?: string }>) {
  const { colors: c } = useTheme();
  color ??= c.muted;
  return (
    <Txt size={10} color={color} weight="bold" style={{ letterSpacing: 0.8 }}>
      {children}
    </Txt>
  );
}
export function Page({
  children,
  title,
  subtitle,
  action,
  gap = 20,
}: React.PropsWithChildren<{
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  gap?: number;
}>) {
  const { colors: c } = useTheme();
  const { width } = useWindowDimensions();
  const insideAmbient = useContext(AmbientContext);
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: "transparent" }}>
      {!insideAmbient && <Atmosphere />}
      <ScrollView
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{
          padding: width >= 1000 ? 32 : 20,
          paddingTop: width >= 1000 ? 28 : 10,
          paddingBottom:
            width < 1000 && insideAmbient ? 118 + insets.bottom : 40,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <MotionView
          enabled={!insideAmbient && Platform.OS === "web"}
          style={{
            maxWidth: 1240,
            width: "100%",
            alignSelf: "center",
            gap,
          }}
        >
          {!!title && (
            <Row
              style={{
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 16,
                paddingBottom: 0,
              }}
            >
              <View style={{ flex: 1, minWidth: 200 }}>
                <Txt
                  size={width >= 1000 ? 34 : 28}
                  weight="heading"
                  style={{
                    letterSpacing: -0.8,
                    lineHeight: width >= 1000 ? 42 : 36,
                  }}
                >
                  {title}
                </Txt>
                {!!subtitle && (
                  <Txt color={c.muted} style={{ marginTop: 4 }}>
                    {subtitle}
                  </Txt>
                )}
              </View>
              {action}
            </Row>
          )}
          {children}
        </MotionView>
      </ScrollView>
    </View>
  );
}
export function Chips({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { colors: c } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      style={{ flexGrow: 0 }}
    >
      <>
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="tab"
            accessibilityState={{ selected: value === option }}
            aria-selected={value === option}
            onPress={() => onChange(option)}
            style={{
              paddingHorizontal: 17,
              minHeight: 44,
              justifyContent: "center",
              borderRadius: 22,
              backgroundColor: value === option ? c.peach : c.surface,
              borderWidth: 1,
              borderColor: value === option ? c.peach : c.line,
            }}
          >
            <Txt
              size={12}
              weight="medium"
              color={value === option ? c.orange : c.muted}
            >
              {option}
            </Txt>
          </Pressable>
        ))}
      </>
    </ScrollView>
  );
}
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  secure,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  keyboardType?: "default" | "email-address" | "numeric";
}) {
  const { colors: c } = useTheme();
  const { t, language, rtl } = useLanguage();
  return (
    <View style={{ gap: 7 }}>
      <Txt size={12} weight="bold">
        {label}
      </Txt>
      <TextInput
        accessibilityLabel={label ? t(label) : undefined}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ? t(placeholder) : undefined}
        placeholderTextColor={c.muted}
        multiline={multiline}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
        style={{
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 10,
          padding: 14,
          minHeight: multiline ? 120 : 48,
          fontFamily: language === "en" ? f.body : undefined,
          writingDirection: rtl ? "rtl" : "ltr",
          textAlign: rtl ? "right" : "left",
          fontSize: 14,
          color: c.ink,
          textAlignVertical: multiline ? "top" : "center",
        }}
      />
    </View>
  );
}
export function SearchField({
  value,
  onChange,
  placeholder = "Find your thing…",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const { colors: c } = useTheme();
  const { t, language, rtl } = useLanguage();
  return (
    <Row
      style={{
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 12,
        paddingLeft: 15,
      }}
    >
      <Search size={18} color={c.muted} />
      <TextInput
        accessibilityLabel={t(placeholder)}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ? t(placeholder) : undefined}
        placeholderTextColor={c.muted}
        style={{
          flex: 1,
          minHeight: 48,
          fontFamily: language === "en" ? f.body : undefined,
          writingDirection: rtl ? "rtl" : "ltr",
          textAlign: rtl ? "right" : "left",
          fontSize: 14,
          color: c.ink,
        }}
      />
      {value.length > 0 && (
        <IconButton
          icon={X}
          label="Clear search"
          onPress={() => onChange("")}
        />
      )}
    </Row>
  );
}
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  const { colors: c } = useTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: 44 }}>
      <View style={{ backgroundColor: c.sage, padding: 18, borderRadius: 40 }}>
        <Inbox size={28} color={c.green} />
      </View>
      <Txt size={20} weight="heading">
        {title}
      </Txt>
      <Txt color={c.muted} style={{ textAlign: "center", maxWidth: 340 }}>
        {body}
      </Txt>
      {action}
    </Card>
  );
}
export function Avatar({
  name,
  uri,
  size = 36,
  color,
}: {
  name: string;
  uri?: string | null;
  size?: number;
  color?: string;
}) {
  const { colors: c } = useTheme();
  color ??= c.sage;
  const [failedURI, setFailedURI] = useState<string | null>(null);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        backgroundColor: color,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {uri && uri !== failedURI ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size }}
          accessible={false}
          onError={() => setFailedURI(uri)}
        />
      ) : (
        <Txt size={size * 0.32} weight="bold">
          {name
            .split(" ")
            .map((n) => n[0])
            .slice(0, 2)
            .join("")}
        </Txt>
      )}
    </View>
  );
}
export function Divider() {
  const { colors: c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.line }} />;
}
export function Loading() {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.paper,
        gap: 16,
      }}
    >
      <ActivityIndicator color={c.orange} />
      <Txt color={c.muted}>Getting your campus ready…</Txt>
    </View>
  );
}
export const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  flex: { flex: 1 },
  between: { justifyContent: "space-between" },
});
