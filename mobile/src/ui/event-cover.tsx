import { View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { Txt } from "./primitives";
const tones = [
  { bg: "#f4dfb8", ink: "#292622", accent: "#b74721" },
  { bg: "#263c46", ink: "#fff4dc", accent: "#f4ad76" },
  { bg: "#a83f22", ink: "#fff4dc", accent: "#f4cf88" },
];
export function EventCover({
  title,
  category,
  variant = 0,
  compact = false,
}: {
  title: string;
  category: string;
  variant?: number;
  compact?: boolean;
}) {
  const tone = tones[variant % tones.length];
  return (
    <View
      style={{
        minHeight: compact ? 156 : 190,
        overflow: "hidden",
        backgroundColor: tone.bg,
        padding: 20,
        justifyContent: "space-between",
        gap: 22,
        borderWidth: 1,
        borderColor: tone.ink,
      }}
    >
      <Txt
        size={11}
        weight="bold"
        color={tone.ink}
        style={{
          letterSpacing: 1.5,
          borderBottomWidth: 1,
          borderColor: tone.ink,
          paddingBottom: 8,
        }}
      >
        {category.toUpperCase()}
      </Txt>
      <Svg
        width={compact ? 120 : 160}
        height={compact ? 120 : 160}
        viewBox="0 0 160 160"
        style={{ position: "absolute", right: -6, bottom: -4 }}
        aria-hidden={true}
      >
        {[48, 59, 70].map((y) => (
          <G key={y}>
            {[30, 41, 52, 63, 74, 85].map((x) => (
              <Circle key={x} cx={x} cy={y} r="1.2" fill={tone.accent} />
            ))}
          </G>
        ))}
        <Circle
          cx="99"
          cy="100"
          r="59"
          fill="none"
          stroke={tone.accent}
          strokeWidth="1"
        />
        {variant % 3 === 0 ? (
          <G transform="rotate(-12 90 90)">
            <Rect x="48" y="41" width="93" height="72" rx="2" fill={tone.ink} />
            <Rect
              x="53"
              y="46"
              width="83"
              height="60"
              rx="1"
              fill={tone.accent}
            />
            <Path
              d="m75 63-12 13 12 12m38-25 12 13-12 12m-16-28-9 32"
              fill="none"
              stroke="#fff"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <Path d="M43 113h102l9 12H34z" fill={tone.ink} />
            <Path d="M36 125h117" stroke={tone.accent} strokeWidth="4" />
          </G>
        ) : variant % 3 === 1 ? (
          <>
            <Circle cx="99" cy="94" r="49" fill={tone.ink} />
            <Circle
              cx="99"
              cy="94"
              r="39"
              fill="none"
              stroke={tone.accent}
              strokeWidth="1"
            />
            <Circle
              cx="99"
              cy="94"
              r="30"
              fill="none"
              stroke={tone.accent}
              strokeWidth="1"
            />
            <Circle cx="99" cy="94" r="19" fill={tone.accent} />
            <Circle cx="99" cy="94" r="5" fill={tone.bg} />
            <Path
              d="M128 24v47c-14-8-27 11-11 15 11 2 16-6 16-15V39l20-6V18z"
              fill={tone.accent}
            />
          </>
        ) : (
          <>
            <Path
              d="m49 108 28-28 23 17 36-48"
              fill="none"
              stroke={tone.ink}
              strokeWidth="12"
              strokeLinejoin="round"
            />
            <Path
              d="m110 49 28-3-1 29"
              fill="none"
              stroke={tone.ink}
              strokeWidth="12"
              strokeLinejoin="round"
            />
            <Rect
              x="49"
              y="118"
              width="20"
              height="29"
              rx="4"
              fill={tone.accent}
            />
            <Rect
              x="82"
              y="108"
              width="20"
              height="39"
              rx="4"
              fill={tone.accent}
            />
            <Rect
              x="115"
              y="91"
              width="20"
              height="56"
              rx="4"
              fill={tone.accent}
            />
          </>
        )}
        <Path d="M30 28v18m-9-9h18" stroke={tone.accent} strokeWidth="2" />
        <Circle cx="146" cy="12" r="3" fill={tone.accent} />
        <Line
          x1="17"
          y1="76"
          x2="24"
          y2="71"
          stroke={tone.ink}
          strokeWidth="2"
        />
      </Svg>
      <Txt
        size={compact ? 23 : 27}
        weight="heading"
        color={tone.ink}
        translate={false}
        style={{
          maxWidth: "66%",
          lineHeight: compact ? 27 : 31,
          letterSpacing: -0.6,
        }}
      >
        {title}
      </Txt>
    </View>
  );
}
