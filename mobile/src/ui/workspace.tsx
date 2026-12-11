import { MotionPressable as Pressable } from "./motion";
import { ScrollView } from "react-native";
import { ServiceGlyph, Glyph } from "./illustrations";
import { campusParts } from "../lib/domain";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import { Row, Txt } from "./primitives";
import { useLanguage, useTheme } from "./preferences";
export function DestinationNav({
  items,
  value,
  onChange,
}: {
  items: { label: string; glyph: Glyph }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  return (
    <Row
      style={{
        alignItems: "stretch",
        gap: 4,
        borderBottomWidth: 1,
        borderColor: c.line,
      }}
    >
      {items.map((item) => (
        <Pressable
          key={item.label}
          accessibilityRole="tab"
          accessibilityLabel={t(item.label)}
          accessibilityState={{ selected: value === item.label }}
          aria-selected={value === item.label}
          onPress={() => onChange(item.label)}
          style={({ pressed }) => ({
            flex: 1,
            alignItems: "center",
            paddingTop: 4,
            paddingBottom: 12,
            gap: 5,
            opacity: pressed ? 0.65 : 1,
            borderBottomWidth: 2,
            borderColor: value === item.label ? c.ink : "transparent",
          })}
        >
          <ServiceGlyph kind={item.glyph} size={58} />
          <Txt
            size={12}
            weight={value === item.label ? "bold" : "medium"}
            color={value === item.label ? c.ink : c.muted}
            style={{ textAlign: "center" }}
          >
            {item.label}
          </Txt>
        </Pressable>
      ))}
    </Row>
  );
}
export function WorkspaceNav({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <DestinationNav
      items={[
        { label: "Academics", glyph: "calendar" },
        { label: "Resources", glyph: "books" },
        { label: "FFCS", glyph: "planner" },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
export function WeekStrip({
  value,
  onChange,
  now,
}: {
  value: string;
  onChange: (v: string) => void;
  now: Date;
}) {
  const { colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const days = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ];
  const current = days.indexOf(campusParts(now).day);
  return (
    <Row style={{ gap: 4, justifyContent: "space-between" }}>
      {days.map((day, i) => {
        const date = new Date(now.getTime() + (i - current) * 86400000);
        const selected = day === value;
        return (
          <Pressable
            key={day}
            accessibilityRole="tab"
            accessibilityLabel={t(day)}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => onChange(day)}
            style={{
              flex: 1,
              minHeight: 66,
              borderRadius: 16,
              paddingVertical: 9,
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              backgroundColor: selected ? c.action : "transparent",
            }}
          >
            <Txt
              size={11}
              color={selected ? c.onAction : c.muted}
              translate={false}
            >
              {new Intl.DateTimeFormat(locale, {
                weekday: "short",
                timeZone: "Asia/Kolkata",
              }).format(date)}
            </Txt>
            <Txt
              size={18}
              weight="bold"
              color={selected ? c.onAction : c.ink}
              translate={false}
            >
              {new Intl.DateTimeFormat(locale, {
                day: "numeric",
                timeZone: "Asia/Kolkata",
              }).format(date)}
            </Txt>
          </Pressable>
        );
      })}
    </Row>
  );
}
export function LineTabs({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const { colors: c } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{
        gap: 24,
        borderBottomWidth: 1,
        borderColor: c.line,
      }}
    >
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="tab"
          accessibilityState={{ selected: option === value }}
          aria-selected={option === value}
          onPress={() => onChange(option)}
          style={{
            minHeight: 47,
            paddingHorizontal: 2,
            justifyContent: "center",
            borderBottomWidth: 2,
            borderColor: option === value ? c.action : "transparent",
          }}
        >
          <Txt
            weight={option === value ? "bold" : "medium"}
            size={14}
            color={option === value ? c.ink : c.muted}
          >
            {option}
          </Txt>
        </Pressable>
      ))}
    </ScrollView>
  );
}
const colors = [
  { bg: "#dcebe8", ink: "#22594e", accent: "#58a18d" },
  { bg: "#e3e7fc", ink: "#33457e", accent: "#7c8ed6" },
  { bg: "#f7e6d7", ink: "#794923", accent: "#cf976a" },
  { bg: "#f1dfe7", ink: "#7a3555", accent: "#bd7996" },
  { bg: "#e6e6de", ink: "#515643", accent: "#93997d" },
];
export function courseTone(code: string) {
  let hash = 0;
  for (const char of code) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}
/** Original diagrams: database relations, a plotted curve and a network. */
export function SubjectArt({
  code,
  size = 86,
}: {
  code: string;
  size?: number;
}) {
  const tone = courseTone(code);
  const variant =
    code === "CSE3001"
      ? 0
      : code.startsWith("MAT")
        ? 1
        : code.startsWith("CHY")
          ? 2
          : code.split("").reduce((n, c) => n + c.charCodeAt(0), 0) % 3;
  return (
    <Svg
      width={size}
      height={size * 0.7}
      viewBox="0 0 140 98"
      aria-hidden={true}
    >
      {variant === 0 ? (
        <>
          <Rect
            x="12"
            y="12"
            width="44"
            height="62"
            rx="8"
            fill="none"
            stroke={tone.ink}
            strokeWidth="1.5"
          />
          <Rect
            x="84"
            y="32"
            width="44"
            height="54"
            rx="8"
            fill="none"
            stroke={tone.ink}
            strokeWidth="1.5"
          />
          {[28, 42, 56].map((y) => (
            <Line
              key={y}
              x1="23"
              y1={y}
              x2="44"
              y2={y}
              stroke={tone.ink}
              strokeOpacity=".5"
            />
          ))}
          <Path
            d="M56 36 H70 V57 H84"
            stroke={tone.ink}
            strokeWidth="1.5"
            fill="none"
          />
          <Circle cx="70" cy="36" r="4" fill={tone.accent} />
        </>
      ) : variant === 1 ? (
        <>
          <Path
            d="M16 8 V82 H132"
            stroke={tone.ink}
            strokeOpacity=".5"
            fill="none"
          />
          <Path
            d="M20 69 C45 69 40 15 67 29 S94 82 127 13"
            stroke={tone.ink}
            strokeWidth="2.5"
            fill="none"
          />
          <Line
            x1="20"
            y1="46"
            x2="127"
            y2="46"
            stroke={tone.ink}
            strokeOpacity=".25"
            strokeDasharray="3 5"
          />
          <Circle cx="67" cy="29" r="5" fill={tone.accent} />
        </>
      ) : (
        <>
          <Path
            d="M22 52 L70 15 L121 51 L72 86 Z M22 52 H121 M70 15 L72 86"
            stroke={tone.ink}
            strokeWidth="1.5"
            strokeOpacity=".55"
            fill="none"
          />
          {[
            [22, 52],
            [70, 15],
            [121, 51],
            [72, 86],
            [71, 51],
          ].map(([x, y], i) => (
            <Circle
              key={i}
              cx={x}
              cy={y}
              r={i === 4 ? 9 : 6}
              fill={i === 4 ? tone.ink : tone.bg}
              stroke={tone.ink}
              strokeWidth="1.5"
            />
          ))}
        </>
      )}
    </Svg>
  );
}
