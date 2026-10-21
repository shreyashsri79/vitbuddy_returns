import { useId } from "react";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
export type Glyph =
  | "calendar"
  | "planner"
  | "books"
  | "food"
  | "coffee"
  | "people"
  | "ticket"
  | "shop"
  | "ride";
/** Original, local vector objects; decorative only. No remote assets or icon font. */
export function ServiceGlyph({
  kind,
  size = 52,
}: {
  kind: Glyph;
  size?: number;
}) {
  const id = useId().replace(/:/g, "");
  const hue =
    kind === "food" || kind === "coffee"
      ? ["#ffbd77", "#ee7d42"]
      : kind === "ride" || kind === "people"
        ? ["#bce5cd", "#5eab83"]
        : ["#a8b8ff", "#526ce0"];
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80" aria-hidden={true}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={hue[0]} />
          <Stop offset="1" stopColor={hue[1]} />
        </LinearGradient>
      </Defs>
      <Ellipse cx="40" cy="70" rx="25" ry="5" fill="#172541" opacity=".08" />
      {kind === "planner" ? (
        <G transform="rotate(7 40 40)">
          <Rect x="15" y="14" width="51" height="54" rx="9" fill="#34615a" />
          <Rect
            x="12"
            y="11"
            width="51"
            height="54"
            rx="9"
            fill="#eaf6ed"
            stroke="#c2e0cc"
          />
          <Path
            d="M22 23h30"
            stroke="#5b8f76"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <Rect x="21" y="32" width="12" height="23" rx="3" fill="#9dc5ff" />
          <Rect x="37" y="32" width="17" height="10" rx="3" fill="#edb87b" />
          <Rect x="37" y="46" width="17" height="9" rx="3" fill="#9ac9af" />
          <Path
            d="m48 62 5 5 12-14"
            fill="none"
            stroke="#417e65"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </G>
      ) : kind === "calendar" ? (
        <G transform="rotate(-8 40 40)">
          <Rect x="15" y="15" width="51" height="51" rx="11" fill="#344a9e" />
          <Rect
            x="12"
            y="12"
            width="51"
            height="51"
            rx="11"
            fill="#f2f4ff"
            stroke="#dae0f5"
          />
          <Path
            d="M23 12h29a11 11 0 0 1 11 11v7H12v-7a11 11 0 0 1 11-11"
            fill={`url(#${id})`}
          />
          <Path
            d="M25 9v11M50 9v11"
            stroke="#334479"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {[25, 38, 51].map((x) =>
            [39, 51].map((y) => (
              <Circle
                key={`${x}-${y}`}
                cx={x}
                cy={y}
                r="3"
                fill={x === 38 && y === 39 ? "#ec986a" : "#b8c3e4"}
              />
            )),
          )}
        </G>
      ) : kind === "books" ? (
        <G transform="rotate(-10 40 40)">
          <Rect x="22" y="12" width="39" height="51" rx="5" fill="#c8d5f5" />
          <Rect x="14" y="19" width="40" height="48" rx="5" fill="#354d9e" />
          <Path d="M19 23h34v37H19a5 5 0 0 0 0 10h34v-7H19" fill="#f6f3e9" />
          <Path
            d="M19 19h35v41H19a5 5 0 0 0-5 5V24a5 5 0 0 1 5-5"
            fill={`url(#${id})`}
          />
          <Path d="M23 19v41" stroke="#ffffff" opacity=".35" strokeWidth="2" />
          <Path
            d="M31 31h14m-14 6h10"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <Path d="M43 59v13l-4-3-4 3V59" fill="#f3b376" />
        </G>
      ) : kind === "food" ? (
        <>
          <Ellipse cx="41" cy="44" rx="28" ry="23" fill="#d3dce8" />
          <Ellipse
            cx="40"
            cy="40"
            rx="28"
            ry="23"
            fill="#f6f8fc"
            stroke="#e0e6ef"
          />
          <Ellipse cx="40" cy="40" rx="21" ry="17" fill="#e8edf3" />
          <Path
            d="M22 44c0-20 35-22 36-1-7 12-28 14-36 1"
            fill={`url(#${id})`}
          />
          <Path
            d="M29 40c12-12 6 12 18 0m-18 6c7-7 12 6 20-5m-17-7c8-5 9 7 18 0"
            fill="none"
            stroke="#ffe4af"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <Path d="M44 25q13-9 13 1-8 8-13-1" fill="#65a17b" />
          <Path
            d="M8 21v17m5-17v17M8 30h5m-3 8v22M71 22v38"
            stroke="#8f9caf"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      ) : kind === "coffee" ? (
        <>
          <Ellipse cx="40" cy="62" rx="27" ry="7" fill="#e2dace" />
          <Path
            d="M54 29h8c15 0 10 23-7 21"
            fill="none"
            stroke="#ce7846"
            strokeWidth="7"
          />
          <Path
            d="M18 27h39v23a16 16 0 0 1-16 16h-7a16 16 0 0 1-16-16z"
            fill={`url(#${id})`}
          />
          <Ellipse cx="37" cy="28" rx="20" ry="7" fill="#f9d8ac" />
          <Ellipse cx="37" cy="28" rx="15" ry="4" fill="#76523c" />
          <Path
            d="M29 17c-6-8 6-8 0-15m13 15c-6-8 6-8 0-15"
            stroke="#c6cbd5"
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      ) : kind === "people" ? (
        <>
          <Circle cx="53" cy="25" r="12" fill="#e5b48c" />
          <Path d="M38 64V50c0-17 31-17 31 0v14" fill="#6482ca" />
          <Circle cx="30" cy="29" r="14" fill="#f3c7a3" />
          <Path
            d="M17 27c-1-20 28-21 28-2-11 2-14-7-17-7-1 6-6 9-11 9"
            fill="#514d64"
          />
          <Path d="M9 68V56c0-23 41-23 41 0v12" fill={`url(#${id})`} />
          <Path
            d="M26 48l4 8 4-8"
            stroke="#f5f9f7"
            strokeWidth="3"
            fill="none"
          />
        </>
      ) : kind === "ticket" ? (
        <G transform="rotate(-18 40 40)">
          <Path
            d="M14 19h52v15c-10 0-10 12 0 12v15H14V46c10 0 10-12 0-12z"
            fill="#bd713f"
          />
          <Path
            d="M10 15h52v15c-10 0-10 12 0 12v15H10V42c10 0 10-12 0-12z"
            fill="#f2c888"
          />
          <Line
            x1="46"
            y1="19"
            x2="46"
            y2="53"
            stroke="#bc8a51"
            strokeDasharray="3 3"
          />
          <Path
            d="m29 25 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z"
            fill="#fef6de"
          />
        </G>
      ) : kind === "shop" ? (
        <G transform="rotate(6 40 40)">
          <Path d="M19 27h42l6 39H13z" fill={`url(#${id})`} />
          <Path
            d="M28 30V19c0-15 24-15 24 0v11"
            stroke="#4257aa"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <Path d="M19 27h8l-5 39h-9z" fill="#ffffff" opacity=".25" />
          <Path
            d="m34 45 5 5 10-12"
            stroke="#fff"
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </G>
      ) : (
        <>
          <Path d="m16 33 7-16h34l8 16 7 6v22H8V39z" fill={`url(#${id})`} />
          <Path d="m26 22-5 12h39l-5-12z" fill="#d8f1ed" />
          <Rect x="13" y="44" width="11" height="7" rx="3" fill="#fff5d6" />
          <Rect x="56" y="44" width="11" height="7" rx="3" fill="#fff5d6" />
          <Rect x="29" y="48" width="22" height="4" rx="2" fill="#43836b" />
          <Path
            d="M16 60v7m48-7v7"
            stroke="#415464"
            strokeWidth="9"
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}
