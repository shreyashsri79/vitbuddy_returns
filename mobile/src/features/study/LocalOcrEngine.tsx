import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import type { EngineProps, OcrMessage } from "./ocrTypes";
export default function LocalOcrEngine(props: EngineProps) {
  const [html, setHtml] = useState("");
  const webview = useRef<WebView>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  }, [props]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const asset = await Asset.fromModule(
          require("../../../assets/ocr/engine.html"),
        ).downloadAsync();
        const source = await new File(asset.localUri ?? asset.uri).text();
        if (alive) setHtml(source);
      } catch {
        if (alive)
          latest.current.onMessage({
            source: "vitbuddy-local-ocr",
            id: latest.current.request.id,
            type: "error",
            message:
              "The local scanner could not load. Reconnect to the preview and try again.",
          });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <View
      style={{ height: 1, opacity: 0, overflow: "hidden" }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {!!html && (
        <WebView
          ref={webview}
          source={{ html }}
          originWhitelist={["*"]}
          javaScriptEnabled
          domStorageEnabled={false}
          mixedContentMode="never"
          thirdPartyCookiesEnabled={false}
          onShouldStartLoadWithRequest={(navigation) =>
            navigation.url === "about:blank" ||
            navigation.url.startsWith("data:text/html")
          }
          onMessage={(event) => {
            try {
              const message = JSON.parse(event.nativeEvent.data) as OcrMessage;
              if (message.source !== "vitbuddy-local-ocr") return;
              if (message.type === "ready")
                webview.current?.injectJavaScript(
                  `window.vitbuddyScan(${JSON.stringify(latest.current.request)}); true;`,
                );
              else latest.current.onMessage(message);
            } catch {
              /* Ignore malformed bridge messages. */
            }
          }}
          onError={() =>
            latest.current.onMessage({
              source: "vitbuddy-local-ocr",
              id: latest.current.request.id,
              type: "error",
              message: "The local scanner could not start on this device.",
            })
          }
        />
      )}
    </View>
  );
}
