import { Image, View } from "react-native";
import { photos } from "./art";
import { ServiceGlyph } from "./illustrations";
import { useTheme } from "./preferences";

/** Photography and illustration use the same paper edge and offset ink. */
export function PhotoPrint({
  photo,
  height,
  label,
  muted = false,
}: {
  photo: keyof typeof photos;
  height: number;
  label?: string;
  muted?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <View style={{ height: height + 12, paddingEnd: 5, paddingBottom: 5 }}>
      <View
        style={{
          position: "absolute",
          top: 5,
          bottom: 5,
          left: 5,
          right: 0,
          backgroundColor: c.orange,
        }}
      />
      <View
        style={{
          height,
          padding: 5,
          backgroundColor: "#fff4dc",
          borderWidth: 1,
          borderColor: "#292622",
        }}
      >
        <Image
          source={photos[photo]}
          accessibilityLabel={label}
          accessible={!!label}
          style={{ width: "100%", height: "100%", opacity: muted ? 0.5 : 1 }}
        />
      </View>
      <View
        pointerEvents="none"
        style={{ position: "absolute", bottom: 0, right: 3 }}
      >
        <ServiceGlyph kind={photo === "coffee" ? "coffee" : "food"} size={60} />
      </View>
    </View>
  );
}
