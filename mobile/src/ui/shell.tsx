import { useAuth } from "../auth/provider";
import {
  MotionView,
  SlidingPill,
  MotionPressable as Pressable,
} from "./motion";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import { BlurTargetView } from "expo-blur";
import {
  Asterisk,
  MapPin,
  Bell,
  BookOpen,
  Compass,
  GraduationCap,
  Home,
  Palette,
  Search,
  Users,
  Utensils,
} from "lucide-react-native";
import React, { useRef, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStore } from "../data/store";
import { Avatar, Row, Txt } from "./primitives";
import { useLanguage, useTheme } from "./preferences";
import { GlassSurface } from "./glass";
import { AmbientContext, Atmosphere } from "./atmosphere";
const tabs = [
  { path: "/", label: "Today", icon: Home },
  { path: "/campus", label: "Campus", icon: Users },
  { path: "/study", label: "Study", icon: GraduationCap },
  { path: "/food", label: "Food", icon: Utensils },
] as const;
export const openDetail = (kind: string, id?: string) =>
  router.push({ pathname: "/detail", params: { kind, ...(id ? { id } : {}) } });
export function Brand({
  compact = false,
  light = false,
}: {
  compact?: boolean;
  light?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <Row style={{ gap: 7 }}>
      <Asterisk
        size={compact ? 25 : 29}
        color={light ? "#ffffff" : c.orange}
        strokeWidth={1.4}
      />
      <Txt
        size={compact ? 21 : 24}
        weight="heading"
        color={light ? "#ffffff" : c.ink}
        translate={false}
      >
        vitbuddy
      </Txt>
    </Row>
  );
}
export function HeaderActions({ light = false }: { light?: boolean }) {
  const { state } = useStore();
  const { account } = useAuth();
  const accountName = account?.user.full_name ?? state.profile.full_name;
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  return (
    <Row style={{ gap: 4 }}>
      {[
        { icon: Search, label: "Search campus", kind: "search" },
        { icon: Bell, label: "Notifications", kind: "notifications" },
      ].map((item) => (
        <Pressable
          key={item.kind}
          accessibilityRole="button"
          accessibilityLabel={t(item.label)}
          onPress={() => openDetail(item.kind)}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: light
              ? "#ffffff18"
              : pressed
                ? c.line
                : `${c.surface}55`,
            borderWidth: 0,
          })}
        >
          <item.icon
            size={20}
            color={light ? "#ffffff" : c.ink}
            strokeWidth={1.6}
          />
          {item.kind === "notifications" && !state.notifications_read && (
            <View
              style={{
                position: "absolute",
                top: 10,
                right: 11,
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: c.orange,
              }}
            />
          )}
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("Open profile")}
        onPress={() => openDetail("profile")}
        style={{
          minWidth: 44,
          minHeight: 44,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Avatar
          name={accountName}
          uri={account?.user.avatar_url}
          size={34}
          color={c.lilac}
        />
      </Pressable>
    </Row>
  );
}
export function Shell({ children }: React.PropsWithChildren) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1000;
  const pathname = usePathname();
  const { tab: workspace } = useGlobalSearchParams<{ tab?: string }>();
  const [navLayouts, setNavLayouts] = useState<
    Record<string, { x: number; width: number }>
  >({});
  const activeLayout = navLayouts[pathname];
  const insets = useSafeAreaInsets();
  const theme = useTheme(),
    c = theme.colors;
  const { t, rtl } = useLanguage();
  const { state } = useStore();
  const { account } = useAuth();
  const accountName = account?.user.full_name ?? state.profile.full_name;
  const target = useRef<React.ComponentRef<typeof View> | null>(null);
  const nav = (bottom: boolean) =>
    tabs.map((tab) => {
      const selected = pathname === tab.path;
      return (
        <Pressable
          key={tab.path}
          onLayout={
            bottom
              ? (event) => {
                  const { x, width: itemWidth } = event.nativeEvent.layout;
                  setNavLayouts((current) =>
                    current[tab.path]?.x === x &&
                    current[tab.path]?.width === itemWidth
                      ? current
                      : { ...current, [tab.path]: { x, width: itemWidth } },
                  );
                }
              : undefined
          }
          accessibilityRole="tab"
          accessibilityLabel={t(tab.label)}
          accessibilityState={{ selected }}
          aria-selected={selected}
          onPress={() => router.navigate(tab.path)}
          style={({ pressed }) => ({
            flex: bottom ? 1 : undefined,
            minHeight: bottom ? 62 : 50,
            flexDirection: bottom ? "column" : "row",
            gap: bottom ? 4 : 12,
            paddingHorizontal: bottom ? 3 : 14,
            paddingVertical: 9,
            borderRadius: bottom ? 30 : 16,
            alignItems: "center",
            justifyContent: bottom ? "center" : "flex-start",
            backgroundColor:
              selected && (!bottom || !activeLayout)
                ? bottom
                  ? theme.dark
                    ? "#ffffff22"
                    : "#ffffff80"
                  : `${c.peach}bb`
                : pressed
                  ? `${c.surface}55`
                  : "transparent",
            borderWidth: bottom ? 1 : 0,
            borderColor:
              selected && bottom && !activeLayout
                ? theme.dark
                  ? "#ffffff38"
                  : "#ffffffcc"
                : "transparent",
          })}
        >
          <tab.icon
            size={21}
            color={bottom && theme.dark ? c.ink : selected ? c.orange : c.muted}
            strokeWidth={selected ? 2.3 : 1.7}
          />
          <Txt
            size={bottom ? 11 : 14}
            weight={selected ? "bold" : "medium"}
            color={bottom && theme.dark ? c.ink : selected ? c.orange : c.muted}
          >
            {bottom && tab.path === "/food" ? "Food" : tab.label}
          </Txt>
        </Pressable>
      );
    });
  return (
    <View
      style={{
        flex: 1,
        flexDirection: "row",
        backgroundColor: c.paper,
        direction: rtl ? "rtl" : "ltr",
      }}
    >
      {desktop && <Atmosphere />}
      {desktop && (
        <GlassSurface
          radius={30}
          style={{
            width: 238,
            padding: 24,
            margin: 14,
            marginTop: 14 + insets.top,
            marginBottom: 14 + insets.bottom,
            marginEnd: 0,
            gap: 28,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("VITBuddy home")}
            onPress={() => router.navigate("/")}
          >
            <Brand />
          </Pressable>
          <Txt size={12} color={c.muted} translate={false}>
            VIT Bhopal · Campus connect
          </Txt>
          <View style={{ gap: 7 }}>{nav(false)}</View>
          <Txt
            size={10}
            weight="bold"
            color={c.muted}
            style={{ letterSpacing: 1.6 }}
          >
            Campus essentials
          </Txt>
          <ScrollView contentContainerStyle={{ gap: 4 }}>
            {[
              {
                label: "Faculty directory",
                kind: "faculty",
                icon: GraduationCap,
              },
              { label: "Lost & found", kind: "lost", icon: Compass },
              { label: "Study resources", kind: "resources", icon: BookOpen },
              { label: "Notifications", kind: "notifications", icon: Bell },
              {
                label: "Appearance & language",
                kind: "settings",
                icon: Palette,
              },
            ].map((item) => (
              <Pressable
                key={item.kind}
                accessibilityRole="button"
                onPress={() =>
                  item.kind === "resources"
                    ? router.navigate({
                        pathname: "/study",
                        params: { tab: "Resources" },
                      })
                    : openDetail(item.kind)
                }
                style={{
                  minHeight: 46,
                  flexDirection: "row",
                  gap: 10,
                  alignItems: "center",
                }}
              >
                <item.icon size={18} color={c.muted} />
                <Txt size={13} color={c.muted} style={{ flex: 1 }}>
                  {item.label}
                </Txt>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Open profile")}
            onPress={() => openDetail("profile")}
          >
            <Row>
              <Avatar name={accountName} uri={account?.user.avatar_url} />
              <View style={{ flex: 1 }}>
                <Txt size={13} weight="bold" translate={false}>
                  {accountName}
                </Txt>
                <Txt size={11} color={c.muted}>
                  Local demo · On this device
                </Txt>
              </View>
            </Row>
          </Pressable>
        </GlassSurface>
      )}
      <View style={{ flex: 1 }}>
        <BlurTargetView
          ref={target}
          style={{ flex: 1, paddingTop: insets.top }}
        >
          <Atmosphere />
          {
            <View
              style={{
                minHeight: 64,
                paddingHorizontal: desktop ? 36 : 20,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                borderBottomWidth: 0,
                borderColor: c.line,
                backgroundColor: "transparent",
              }}
            >
              {desktop ? (
                <Txt size={14} color={c.muted}>
                  {tabs.find((tab) => tab.path === pathname)?.label ?? "Today"}
                </Txt>
              ) : (
                <Row style={{ gap: 6 }}>
                  <MapPin size={17} color={c.orange} />
                  <Txt size={14} weight="bold" translate={false}>
                    VIT Bhopal
                  </Txt>
                </Row>
              )}
              <HeaderActions />
            </View>
          }
          <AmbientContext.Provider value={true}>
            <MotionView
              testID="route-content"
              trigger={`${pathname}:${workspace ?? ""}`}
              style={{ flex: 1 }}
            >
              {children}
            </MotionView>
          </AmbientContext.Provider>
        </BlurTargetView>
        {!desktop && (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              bottom: Math.max(insets.bottom, 14),
              left: 16,
              right: 16,
              alignItems: "center",
            }}
          >
            <View style={{ width: "100%", maxWidth: 500 }}>
              <GlassSurface target={target} radius={40}>
                <View style={{ flexDirection: "row", padding: 6, gap: 2 }}>
                  {activeLayout && (
                    <SlidingPill
                      x={activeLayout.x}
                      width={activeLayout.width}
                      dark={theme.dark}
                    />
                  )}
                  {nav(true)}
                </View>
              </GlassSurface>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
