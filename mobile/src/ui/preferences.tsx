import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { themes, ThemeId } from "./theme";
import { languages, Language, translate } from "../i18n";
export const PREFERENCES_KEY = "vitbuddy:preferences:v1";
type Preferences = {
  theme: ThemeId;
  language: Language;
  reduceTransparency: boolean;
};
export const defaultPreferences: Preferences = {
  theme: "ember",
  language: "en",
  reduceTransparency: false,
};
export function parsePreferences(raw: string | null): Preferences {
  if (!raw) return defaultPreferences;
  try {
    const value = JSON.parse(raw);
    return {
      theme: Object.hasOwn(themes, value?.theme) ? value.theme : "ember",
      language: Object.hasOwn(languages, value?.language)
        ? value.language
        : "en",
      reduceTransparency: value?.reduceTransparency === true,
    };
  } catch {
    return defaultPreferences;
  }
}
const Context = createContext({
  preferences: defaultPreferences,
  ready: false,
  storageError: false,
  systemReduceTransparency: false,
  update: (_patch: Partial<Preferences>) => {},
});
export function PreferencesProvider({ children }: React.PropsWithChildren) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [systemReduceTransparency, setSystemReduceTransparency] =
    useState(false);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.documentElement.lang = preferences.language;
      document.documentElement.dir =
        preferences.language === "ur" ? "rtl" : "ltr";
    }
  }, [preferences.language]);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(PREFERENCES_KEY)
      .then((raw) => {
        if (alive) setPreferences(parsePreferences(raw));
      })
      .catch(() => {
        if (alive) setStorageError(true);
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    writes.current = writes.current
      .catch(() => {})
      .then(() =>
        AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences)),
      )
      .then(() => setStorageError(false))
      .catch(() => setStorageError(true));
  }, [preferences, ready]);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let alive = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((value) => {
        if (alive) setSystemReduceTransparency(value);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      "reduceTransparencyChanged",
      setSystemReduceTransparency,
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return (
    <Context.Provider
      value={{
        preferences,
        ready,
        storageError,
        systemReduceTransparency,
        update: (patch) =>
          setPreferences((current) => ({ ...current, ...patch })),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function usePreferences() {
  return useContext(Context);
}
export function useTheme() {
  const { preferences } = usePreferences();
  return themes[preferences.theme];
}
export function useLanguage() {
  const { preferences } = usePreferences();
  const language = preferences.language;
  return {
    language,
    locale: languages[language].locale,
    rtl: language === "ur",
    t: (value: string) => translate(value, language),
  };
}
