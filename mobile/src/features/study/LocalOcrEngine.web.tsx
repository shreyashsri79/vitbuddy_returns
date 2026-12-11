import { useEffect, useRef, useState } from "react";
import { Asset } from "expo-asset";
import type { EngineProps, OcrMessage } from "./ocrTypes";
export default function LocalOcrEngine(props: EngineProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  }, [props]);
  const [html, setHtml] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    const receive = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        typeof event.data !== "string"
      )
        return;
      try {
        const message = JSON.parse(event.data) as OcrMessage;
        if (message.source !== "vitbuddy-local-ocr") return;
        if (message.type === "ready")
          frame.current?.contentWindow?.postMessage(
            latest.current.request,
            "*",
          );
        else latest.current.onMessage(message);
      } catch {
        /* Ignore messages outside the local scanner protocol. */
      }
    };
    window.addEventListener("message", receive);
    void (async () => {
      try {
        const asset = Asset.fromModule(
          require("../../../assets/ocr/engine.html"),
        );
        const response = await fetch(asset.uri, { signal: abort.signal });
        if (!response.ok) throw new Error("Asset unavailable");
        const source = await response.text();
        if (!abort.signal.aborted) setHtml(source);
      } catch {
        if (!abort.signal.aborted)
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
      abort.abort();
      window.removeEventListener("message", receive);
    };
  }, []);
  return html ? (
    <iframe
      ref={frame}
      title="Local timetable scanner"
      sandbox="allow-scripts"
      srcDoc={html}
      aria-hidden
      tabIndex={-1}
      style={{
        position: "absolute",
        width: 1,
        height: 1,
        border: 0,
        opacity: 0,
        pointerEvents: "none",
      }}
    />
  ) : null;
}
