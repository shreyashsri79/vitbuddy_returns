import { useTheme } from "./preferences";
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from "react-native-svg";
export function CampusArt({ size = 270 }: { size?: number }) {
  return (
    <Svg
      width={size}
      height={size * 0.8}
      viewBox="0 0 340 270"
      accessibilityLabel="Illustration of campus architecture, books and a sun"
    >
      <Ellipse
        cx="181"
        cy="241"
        rx="140"
        ry="16"
        fill="#D8D9BE"
        opacity="0.6"
      />
      <Circle cx="245" cy="64" r="39" fill="#F5734C" />
      <G stroke="#647B60" strokeWidth="1" opacity="0.35">
        <Ellipse
          cx="169"
          cy="141"
          rx="157"
          ry="95"
          transform="rotate(-20 169 141)"
          fill="none"
        />
        <Ellipse
          cx="169"
          cy="141"
          rx="133"
          ry="111"
          transform="rotate(25 169 141)"
          fill="none"
        />
      </G>
      <Path
        d="M80 226V120a58 58 0 0 1 116 0v106z"
        fill="#F5F3E6"
        stroke="#2E4436"
        strokeWidth="2"
      />
      <Path
        d="M105 226V124a33 33 0 0 1 66 0v102z"
        fill="#B5C7A3"
        stroke="#2E4436"
        strokeWidth="2"
      />
      <Line
        x1="138"
        y1="92"
        x2="138"
        y2="227"
        stroke="#2E4436"
        strokeWidth="2"
      />
      <Line
        x1="106"
        y1="152"
        x2="170"
        y2="152"
        stroke="#2E4436"
        strokeWidth="2"
      />
      <Path d="M63 227h153v10H63z" fill="#728A68" />
      <Path d="M54 238h173v9H54z" fill="#2E4436" />
      <G transform="rotate(-13 252 195)">
        <Rect
          x="206"
          y="174"
          width="91"
          height="56"
          rx="6"
          fill="#F49B73"
          stroke="#2E4436"
          strokeWidth="2"
        />
        <Path d="M208 210h86v15h-86z" fill="#FFF9EA" />
        <Line x1="216" y1="215" x2="283" y2="215" stroke="#BEBAAA" />
        <Line x1="216" y1="220" x2="283" y2="220" stroke="#BEBAAA" />
        <Path
          d="M213 169h80v33h-80z"
          fill="#B8A8CD"
          stroke="#2E4436"
          strokeWidth="2"
        />
        <Path d="M220 174v22" stroke="#2E4436" strokeWidth="2" />
      </G>
      <Path d="M45 153c-27-17-15-39 0-20 13-28 29-8 0 20z" fill="#2E4436" />
      <Path
        d="M45 149v62m0-34c-22-18-27 2 0 13m0-22c23-20 32-2 0 12"
        stroke="#2E4436"
        strokeWidth="2"
        fill="none"
      />
      <Path
        d="M32 207h27l-5 28H37z"
        fill="#F49B73"
        stroke="#2E4436"
        strokeWidth="2"
      />
      <Path
        d="M302 111v16m-8-8h16M57 64v12m-6-6h12"
        stroke="#2E4436"
        strokeWidth="2"
      />
      <Circle cx="273" cy="143" r="4" fill="#2E4436" />
      <Circle cx="80" cy="37" r="3" fill="#F5734C" />
    </Svg>
  );
}
export function EventArt({
  variant = 0,
  width = 130,
}: {
  variant?: number;
  width?: number;
}) {
  const { colors: c } = useTheme();
  return (
    <Svg
      width={width}
      height={110}
      viewBox="0 0 150 120"
      accessibilityLabel={
        variant === 0
          ? "Geometric creative building blocks"
          : "Abstract sound waves"
      }
    >
      {variant === 0 ? (
        <>
          <Rect
            x="30"
            y="29"
            width="58"
            height="58"
            rx="10"
            fill={c.signal}
            transform="rotate(-15 59 58)"
          />
          <Rect
            x="70"
            y="47"
            width="56"
            height="56"
            rx="28"
            fill={c.eventInk}
          />
          <Path
            d="M41 48l-12 10 12 10m29-20 12 10-12 10m-15-24-9 28"
            stroke="#fff"
            strokeWidth="3"
            fill="none"
          />
          <Path d="M112 20v18m-9-9h18" stroke={c.eventInk} strokeWidth="2" />
        </>
      ) : (
        <>
          <Circle cx="76" cy="62" r="40" fill={c.signal} />
          <Circle cx="76" cy="62" r="25" fill={c.eventInk} />
          <Circle cx="76" cy="62" r="9" fill={c.event} />
          <Path
            d="M109 17v62c-14-9-26 12-11 16 12 2 16-7 16-14V32l21-6V12z"
            fill={c.eventInk}
          />
        </>
      )}
    </Svg>
  );
}
export const photos = {
  noodles: require("../../assets/images/noodles.jpg"),
  coffee: require("../../assets/images/coffee.jpg"),
  sandwich: require("../../assets/images/sandwich.jpg"),
  pizza: require("../../assets/images/pizza.jpg"),
  headphones: require("../../assets/images/headphones.jpg"),
  books: require("../../assets/images/books.jpg"),
  bike: require("../../assets/images/bike.jpg"),
};
