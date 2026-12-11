import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { useTheme } from "./preferences";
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
// Original campus-print family: two inks, cut-paper edge and offset print.
const silhouettes: Record<Glyph, string> = {
  calendar: "M18 16h7V9h6v7h19V9h6v7h7v51H14V16z",
  planner: "M15 12h48v53H15z",
  books: "M22 10h40v49h-8v10H13V20h9z",
  food: "M6 25h7v13h-2v24H6V38H4V25z M69 23h5v39h-5z M16 42a24 24 0 1 0 48 0 24 24 0 1 0-48 0",
  coffee: "M15 24h40v5h7c17 0 14 24-5 24-2 10-8 14-20 14H17V56h4z",
  people:
    "M9 69V52q0-13 11-17a13 13 0 1 1 23-11 12 12 0 1 1 21 9q10 5 10 18v18z",
  ticket: "M10 20h59v13q-12 7 0 14v14H10V47q12-7 0-14z",
  shop: "M20 28h8V18q0-16 24-7l4 17h7l5 41H13z",
  ride: "M8 38l9-5 9-17h29l10 17 8 5v24h-6v7H55v-7H25v7H13v-7H8z",
};
export function ServiceGlyph({
  kind,
  size = 52,
}: {
  kind: Glyph;
  size?: number;
}) {
  const { colors: c, dark } = useTheme();
  const ink = "#292622",
    paper = "#fff4dc";
  const accent = dark ? c.orangeBright : c.orange;
  const second = dark ? "#e7bd78" : c.peach;
  const edge = dark ? "#e5d8be" : "#fffaf0";
  const angle =
    kind === "ticket"
      ? -10
      : kind === "books"
        ? -7
        : kind === "planner"
          ? 6
          : 0;
  return (
    <Svg width={size} height={size} viewBox="0 0 88 88" aria-hidden={true}>
      <G transform="translate(4 4)">
        <Path d="M3 10h8M7 6v8M67 74h8" stroke={c.orange} strokeWidth="1.6" />
        {[0, 1, 2].map((i) => (
          <Circle key={i} cx={69 + i * 3} cy="14" r=".8" fill={c.ink} />
        ))}
        <G transform={`rotate(${angle} 40 40)`}>
          <Path
            d={silhouettes[kind]}
            transform="translate(3 4)"
            fill={accent}
            stroke={accent}
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <Path
            d={silhouettes[kind]}
            fill={paper}
            stroke={edge}
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <G
            stroke={ink}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {kind === "calendar" ? (
              <>
                <Rect
                  x="14"
                  y="16"
                  width="49"
                  height="51"
                  rx="2"
                  fill={paper}
                />
                <Path d="M14 16h49v15H14z" fill={accent} />
                <Path d="M27 10v12m26-12v12" stroke={paper} strokeWidth="4" />
                <Path
                  d="M22 39h33M22 48h33M32 36v23m12-23v23"
                  strokeWidth="1"
                  opacity=".3"
                />
                <Circle cx="43" cy="49" r="10" fill={second} />
                <Path d="m37 49 4 4 8-10" fill="none" />
                <Path d="M21 61h10" strokeWidth="3" />
              </>
            ) : kind === "planner" ? (
              <>
                <Rect
                  x="15"
                  y="12"
                  width="48"
                  height="53"
                  rx="2"
                  fill={paper}
                />
                <Path d="M15 23h48M25 23v42" fill="none" />
                <Path d="M32 18h23" />
                <Rect x="30" y="29" width="10" height="26" fill={accent} />
                <Rect x="45" y="29" width="12" height="10" fill={second} />
                <Rect x="45" y="44" width="12" height="11" fill={second} />
                <Path d="M19 32h2m-2 10h2m-2 10h2" />
                <Path
                  d="m47 63 6 5 13-14"
                  fill="none"
                  stroke={paper}
                  strokeWidth="7"
                />
                <Path d="m47 63 6 5 13-14" fill="none" strokeWidth="3" />
              </>
            ) : kind === "books" ? (
              <>
                <Rect
                  x="22"
                  y="10"
                  width="40"
                  height="49"
                  rx="2"
                  fill={second}
                />
                <Path d="M13 20h41v49H20q-7 0-7-7z" fill={paper} />
                <Path d="M13 20h41v40H20q-7 0-7 6z" fill={accent} />
                <Path d="M21 20v39" stroke={paper} strokeWidth="1" />
                <Path d="M28 30h18m-18 5h13" stroke={paper} />
                <Path d="m30 47 5-5 5 5-5 5z" fill={paper} stroke={paper} />
                <Path d="M21 64h31" strokeWidth="1" />
                <Path d="M45 60v13l-5-3-4 3V60" fill={second} />
              </>
            ) : kind === "food" ? (
              <>
                <Circle cx="40" cy="42" r="24" fill={paper} />
                <Circle cx="40" cy="42" r="18" fill={second} strokeWidth="1" />
                <Path
                  d="M25 45q-5-20 15-19 20 1 17 20-15 12-32-1"
                  fill={accent}
                  strokeWidth="1.5"
                />
                <Path
                  d="M29 38q5-7 8 0t9 0 7 0m-25 7q5-7 8 0t9 0 7 0"
                  fill="none"
                  stroke={paper}
                  strokeWidth="2.5"
                />
                <Path d="M43 27q0-13 12-9-1 10-12 9" fill={paper} />
                <Path
                  d="M5 23v15h7V23M8 23v39m63-39v39M68 24v18h3"
                  fill="none"
                />
                <Path d="M24 60l4 2m25-2 3-2" />
              </>
            ) : kind === "coffee" ? (
              <>
                <Path
                  d="M52 29h10c17 0 12 24-7 24v-7c12 0 15-11 5-11h-8"
                  fill={second}
                />
                <Path d="M15 24h40l-3 31q-2 12-16 12T21 55z" fill={accent} />
                <Ellipse cx="35" cy="25" rx="20" ry="6" fill={paper} />
                <Ellipse
                  cx="35"
                  cy="26"
                  rx="15"
                  ry="3"
                  fill={ink}
                  stroke="none"
                />
                <Path d="M20 37h33l-1 17H22z" fill={paper} />
                <Path d="m30 44 5 5 6-9" fill="none" />
                <Path
                  d="M28 16q-6-5 1-10m11 10q-6-5 1-10"
                  fill="none"
                  stroke={c.ink}
                />
              </>
            ) : kind === "people" ? (
              <>
                <Circle cx="55" cy="24" r="11" fill={second} />
                <Path d="M41 22q0-14 14-12 12 1 11 14l-8-5-7 4z" fill={ink} />
                <Path d="M41 69V48q0-15 14-15t18 15v21" fill={paper} />
                <Path d="M53 36v29m9-26v26" stroke={accent} strokeWidth="4" />
                <Circle cx="28" cy="25" r="13" fill={second} />
                <Path
                  d="M15 25q-5-18 13-17 18 1 13 18-10-4-13-12-4 9-13 11"
                  fill={ink}
                />
                <Path d="M9 69V52q0-16 19-16t20 16v17" fill={accent} />
                <Path
                  d="m22 38 6 9 6-9m-10 19h9"
                  fill="none"
                  stroke={paper}
                  strokeWidth="3"
                />
              </>
            ) : kind === "ticket" ? (
              <>
                <Path d={silhouettes.ticket} fill={accent} />
                <Path d="M51 21v39" stroke={paper} strokeDasharray="3 4" />
                <Circle cx="30" cy="40" r="12" fill={paper} />
                <Path d="m26 33 11 7-11 7z" fill={ink} stroke="none" />
                <Path d="M57 28h6m-6 24h6" stroke={paper} />
                <Path
                  d="M57 35v10m3-10v10m3-10v10"
                  stroke={paper}
                  strokeWidth="1"
                />
              </>
            ) : kind === "shop" ? (
              <>
                <Path d="M20 28h43l5 41H13z" fill={accent} />
                <Path
                  d="M28 31V18q0-16 24-7l4 20"
                  fill="none"
                  strokeWidth="4"
                />
                <Path d="M28 28v41M60 28l-2 41h10" fill={second} />
                <Path d="m34 40 17-4 5 15-17 4z" fill={paper} />
                <Path d="m39 45 4 3 6-6" fill="none" />
                <Circle cx="51" cy="40" r="1" fill={ink} stroke="none" />
              </>
            ) : (
              <>
                <Path d="M13 59v10h12V59m30 0v10h12V59" fill={ink} />
                <Path d="m8 38 9-5 9-17h29l10 17 8 5v24H8z" fill={accent} />
                <Path d="m28 22-7 13h39l-7-13z" fill={paper} />
                <Path d="M39 22v13" />
                <Rect x="13" y="44" width="12" height="8" rx="2" fill={paper} />
                <Rect x="56" y="44" width="12" height="8" rx="2" fill={paper} />
                <Path d="M32 48h17m-17 5h17" />
                <Path d="M12 58h57" stroke={paper} strokeWidth="1" />
              </>
            )}
          </G>
        </G>
      </G>
    </Svg>
  );
}
