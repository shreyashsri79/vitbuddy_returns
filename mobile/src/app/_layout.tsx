import { AuthProvider, useAuth } from "../auth/provider";
import { MotionProvider, MotionView, useReducedMotion } from "../ui/motion";
import { useFonts } from "expo-font";
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_500Medium } from "@expo-google-fonts/dm-sans/500Medium";
import { DMSans_700Bold } from "@expo-google-fonts/dm-sans/700Bold";
import { SpaceGrotesk_600SemiBold } from "@expo-google-fonts/space-grotesk/600SemiBold";
import { ErrorBoundaryProps, router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StudyProvider } from "../data/studyStore";
import { StoreProvider, useStore } from "../data/store";
import { Loading, Txt } from "../ui/primitives";
import { fonts } from "../ui/theme";
import {
  PreferencesProvider,
  usePreferences,
  useLanguage,
  useTheme,
} from "../ui/preferences";
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        padding: 32,
        justifyContent: "center",
        backgroundColor: c.paper,
        gap: 20,
      }}
    >
      <Txt size={24} weight="heading">
        Let’s try that again.
      </Txt>
      <Txt>
        This screen couldn’t load. Your saved demo is still on this device.
      </Txt>
      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={{ padding: 16, backgroundColor: c.peach }}
      >
        <Txt>Try again</Txt>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace("/")}>
        <Txt>Back to Today</Txt>
      </Pressable>
    </View>
  );
}
function Routes() {
  const { colors: c } = useTheme();
  const reducedMotion = useReducedMotion();
  const auth = useAuth();
  const { ready, message } = useStore();
  const settings = usePreferences();
  const { t, rtl, language } = useLanguage();
  const theme = useTheme();
  if (!ready || !settings.ready || !auth.ready) return <Loading />;
  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        backgroundColor: c.paper,
        direction: rtl ? "rtl" : "ltr",
      }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar style={theme.dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.paper },
          headerShadowVisible: false,
          headerTintColor: c.ink,
          headerTitleStyle: {
            fontFamily: language === "en" ? fonts.heading : undefined,
          },
          contentStyle: { backgroundColor: c.paper },
          animation:
            reducedMotion || Platform.OS === "web" ? "none" : "simple_push",
          animationDuration: 240,
        }}
      >
        <Stack.Protected guard={!auth.enabled || !!auth.account?.profile}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="detail"
            options={{ title: t("Around campus"), headerBackTitle: t("Back") }}
          />
        </Stack.Protected>
        <Stack.Screen
          name="login"
          options={{
            title: t("Your campus account"),
            headerBackTitle: t("Back"),
          }}
        />
        <Stack.Protected guard={!auth.enabled}>
          <Stack.Screen
            name="onboarding"
            options={{
              title: t("Welcome to VITBuddy"),
              headerBackTitle: t("Back"),
            }}
          />
        </Stack.Protected>
      </Stack>
      {message && (
        <MotionView
          trigger={message}
          compact
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: 100,
            alignSelf: "center",
            maxWidth: 460,
            marginHorizontal: 20,
            borderRadius: 12,
            padding: 16,
            backgroundColor: c.ink,
          }}
        >
          <View accessibilityLiveRegion="polite" pointerEvents="none">
            <Txt color={c.onInk} size={13}>
              {message}
            </Txt>
          </View>
        </MotionView>
      )}
    </KeyboardAvoidingView>
  );
}
export default function RootLayout() {
  const [loaded, error] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
    SpaceGrotesk_600SemiBold,
  });
  if (!loaded && !error) return <Loading />;
  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        <MotionProvider>
          <AuthProvider>
            <StoreProvider>
              <StudyProvider>
                <Routes />
              </StudyProvider>
            </StoreProvider>
          </AuthProvider>
        </MotionProvider>
      </PreferencesProvider>
    </SafeAreaProvider>
  );
}
