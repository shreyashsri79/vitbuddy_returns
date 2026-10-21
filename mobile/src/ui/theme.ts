export type ThemeId = "ember" | "cove" | "midnight" | "voltage" | "atlas";
export type Colors = {
  paper: string;
  canvas: string;
  canvasInk: string;
  canvasMuted: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  orange: string;
  orangeBright: string;
  peach: string;
  sage: string;
  green: string;
  lilac: string;
  purple: string;
  yellow: string;
  red: string;
  dark: string;
  white: string;
  action: string;
  onAction: string;
  onInk: string;
  onDark: string;
  warning: string;
  warningInk: string;
  event: string;
  eventInk: string;
  signal: string;
  signalInk: string;
  dock: string;
};
export type Theme = {
  id: ThemeId;
  name: string;
  description: string;
  dark: boolean;
  swatches: string[];
  colors: Colors;
};
function palette(
  id: ThemeId,
  name: string,
  description: string,
  values: Partial<Colors>,
  swatches: string[],
  dark = false,
): Theme {
  const base: Colors = {
    paper: "#ffffff",
    canvas: "#ffffff",
    canvasInk: "#242322",
    canvasMuted: "#514c48",
    surface: "#ffffff",
    ink: "#242322",
    muted: "#514c48",
    line: "#e9e9ee",
    orange: "#b74721",
    orangeBright: "#b74721",
    peach: "#f8e4d9",
    sage: "#edf1e9",
    green: "#356344",
    lilac: "#eeecfb",
    purple: "#57478e",
    yellow: "#fce9e8",
    red: "#9c2941",
    dark: "#242322",
    white: "#ffffff",
    action: "#b74721",
    onAction: "#ffffff",
    onInk: "#fffdf8",
    onDark: "#ffffff",
    warning: "#fce9e8",
    warningInk: "#9c2941",
    event: "#f8e4d9",
    eventInk: "#923912",
    signal: "#b74721",
    signalInk: "#ffffff",
    dock: "#ffffff80",
  };
  return {
    id,
    name,
    description,
    dark,
    swatches,
    colors: { ...base, ...values },
  };
}
export const themes: Record<ThemeId, Theme> = {
  ember: palette(
    "ember",
    "Ember",
    "Burnt orange · warm ivory · soft black",
    {},
    ["#b74721", "#faf6ed", "#242322"],
  ),
  cove: palette(
    "cove",
    "Cove",
    "Warm ivory · deep blue · coral orange",
    {
      paper: "#ffffff",
      canvas: "#ffffff",
      canvasInk: "#242938",
      canvasMuted: "#465363",
      surface: "#ffffff",
      ink: "#242938",
      muted: "#465363",
      line: "#e6e9ef",
      orange: "#3456c7",
      orangeBright: "#3456c7",
      peach: "#e8eef8",
      lilac: "#e8eef8",
      purple: "#3456c7",
      dark: "#242938",
      action: "#3456c7",
      event: "#ffe0d4",
      eventInk: "#713623",
      signal: "#ff805e",
      signalInk: "#242938",
      dock: "#f3f6fb80",
    },
    ["#faf7ef", "#3456c7", "#ff805e"],
  ),
  midnight: palette(
    "midnight",
    "Midnight",
    "Midnight navy · stone grey · crimson",
    {
      paper: "#101827",
      canvas: "#101c32",
      canvasInk: "#ece9e4",
      canvasMuted: "#bebdc6",
      surface: "#1c283b",
      ink: "#edeff5",
      muted: "#b6c0d1",
      line: "#364359",
      orange: "#ff9ab0",
      orangeBright: "#b82042",
      peach: "#382333",
      sage: "#1e3933",
      green: "#b5dec8",
      lilac: "#293952",
      purple: "#d0ddf4",
      dark: "#101c32",
      action: "#b82042",
      warning: "#382333",
      warningInk: "#ffb3c6",
      red: "#ffb3c6",
      event: "#cbd1df",
      eventInk: "#23364e",
      signal: "#b82042",
      signalInk: "#ffffff",
      dock: "#1c283b99",
      onInk: "#101827",
    },
    ["#101c32", "#e5e2dd", "#b82042"],
    true,
  ),
  voltage: palette(
    "voltage",
    "Voltage",
    "Deep black · neon red · indigo",
    {
      paper: "#090a10",
      canvas: "#090a10",
      canvasInk: "#f3f2fa",
      canvasMuted: "#b8b5cb",
      surface: "#171721",
      ink: "#f3f2fa",
      muted: "#b8b5cb",
      line: "#363644",
      orange: "#ff6c80",
      orangeBright: "#ff4965",
      peach: "#351923",
      sage: "#183128",
      green: "#a6dfbc",
      lilac: "#29284a",
      purple: "#d3cfff",
      yellow: "#351923",
      red: "#ffb8c5",
      dark: "#25243e",
      action: "#ff4965",
      onAction: "#090a10",
      onInk: "#090a10",
      warning: "#351923",
      warningInk: "#ffb8c5",
      event: "#373585",
      eventInk: "#eeeaff",
      signal: "#ff4965",
      signalInk: "#090a10",
      dock: "#20203299",
    },
    ["#090a10", "#ff4965", "#373585"],
    true,
  ),
  atlas: palette(
    "atlas",
    "Atlas",
    "Ivory · gold · deep atlas navy",
    {
      paper: "#fffefb",
      canvas: "#fffefb",
      canvasInk: "#102c49",
      canvasMuted: "#475462",
      surface: "#fffef8",
      ink: "#102c49",
      muted: "#475462",
      line: "#dfe1e4",
      orange: "#102c49",
      orangeBright: "#102c49",
      peach: "#edf0f4",
      lilac: "#eddda9",
      purple: "#4c411e",
      dark: "#102c49",
      action: "#102c49",
      event: "#eddda9",
      eventInk: "#4c411e",
      signal: "#d9b75f",
      signalInk: "#102c49",
      dock: "#fffef880",
    },
    ["#f8f6ee", "#d9b75f", "#102c49"],
  ),
};
// Compatibility export for isolated error/loading boundaries; screens use useTheme().
export const colors = themes.ember.colors;
export const fonts = {
  body: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  bold: "DMSans_700Bold",
  heading: "DMSans_700Bold",
};
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  page: 40,
};
export const radius = { sm: 14, md: 20, lg: 24, pill: 999 };
