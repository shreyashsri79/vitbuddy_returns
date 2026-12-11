import { ComponentRef, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button, Txt } from "../ui/primitives";
import { authConfig, googleConfigured } from "./config";
import type { GoogleButtonProps } from "./GoogleButton";
type IdentityAPI = {
  initialize: (options: {
    client_id: string;
    callback: (result: { credential: string }) => void;
    hd: string;
    auto_select: boolean;
    ux_mode: "popup";
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: Record<string, string | number | (() => void)>,
  ) => void;
  cancel: () => void;
  disableAutoSelect: () => void;
};
type GoogleWindow = Window & { google?: { accounts: { id: IdentityAPI } } };
let initializedClientID: string | null = null;
let credentialListener: ((credential: string) => void) | null = null;
let scriptPromise: Promise<void> | null = null;
function loadGoogle() {
  if ((window as GoogleWindow).google?.accounts.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      if ((window as GoogleWindow).google?.accounts.id) resolve();
      else {
        script.remove();
        scriptPromise = null;
        reject(new Error("Google sign-in could not load. Try again."));
      }
    };
    script.onerror = () => {
      script.remove();
      scriptPromise = null;
      reject(
        new Error(
          "Google could not load. Check your connection and try again.",
        ),
      );
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}
export default function GoogleButton({
  onCredential,
  onError,
  disabled,
}: GoogleButtonProps) {
  const host = useRef<ComponentRef<typeof View> | null>(null);
  const callbacks = useRef({ onCredential, onError, disabled });
  const [loadError, setLoadError] = useState("");
  const [wasClicked, setWasClicked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    callbacks.current = { onCredential, onError, disabled };
  }, [onCredential, onError, disabled]);
  useEffect(() => {
    if (!googleConfigured) return;
    let alive = true;
    let active = false;
    let resize: ResizeObserver | undefined;
    const element = host.current as unknown as HTMLElement | null;
    loadGoogle()
      .then(() => {
        if (!alive || !element) return;
        setLoadError("");
        const identity = (window as GoogleWindow).google?.accounts.id;
        if (!identity) throw new Error("Google sign-in could not load.");
        const listener = (credential: string) => {
          if (!alive || active || callbacks.current.disabled) return;
          active = true;
          setWasClicked(false);
          void callbacks.current
            .onCredential(credential)
            .catch(() =>
              callbacks.current.onError(
                "Google sign-in could not finish. Try again.",
              ),
            )
            .finally(() => {
              active = false;
            });
        };
        credentialListener = listener;
        if (initializedClientID !== authConfig.webClientID) {
          identity.initialize({
            client_id: authConfig.webClientID,
            hd: "vitbhopal.ac.in",
            auto_select: false,
            ux_mode: "popup",
            callback: (result) => credentialListener?.(result.credential),
          });
          initializedClientID = authConfig.webClientID;
        }
        let previousWidth = 0;
        const render = () => {
          const width = Math.min(
            320,
            Math.floor(element.getBoundingClientRect().width),
          );
          if (!alive || width <= 0 || width === previousWidth) return;
          previousWidth = width;
          element.replaceChildren();
          identity.renderButton(element, {
            type: "standard",
            theme: "outline",
            size: "large",
            text: "continue_with",
            shape: "pill",
            width,
            click_listener: () => {
              if (alive && !callbacks.current.disabled) setWasClicked(true);
            },
          });
        };
        render();
        resize = new ResizeObserver(render);
        resize.observe(element);
      })
      .catch((error) => {
        if (alive) setLoadError(error.message);
      });
    return () => {
      alive = false;
      resize?.disconnect();
      credentialListener = null;
      (window as GoogleWindow).google?.accounts.id.cancel();
      element?.replaceChildren();
    };
  }, [attempt]);
  if (!googleConfigured)
    return (
      <Button
        label="Continue with Google"
        variant="secondary"
        disabled
        onPress={() => {}}
      />
    );
  return (
    <View style={{ minHeight: 44, maxWidth: "100%", alignItems: "center" }}>
      <View
        ref={host}
        style={{
          width: "100%",
          maxWidth: 320,
          minHeight: 44,
          opacity: disabled ? 0.6 : 1,
        }}
        pointerEvents={disabled ? "none" : "auto"}
      />
      {wasClicked && !loadError && (
        <Txt
          size={13}
          style={{ maxWidth: 320, textAlign: "center", marginTop: 12 }}
        >
          If Google did not open, allow pop-ups for this site and try again.
        </Txt>
      )}
      {!!loadError && (
        <>
          <Txt size={13}>{loadError}</Txt>
          <Button
            label="Try again"
            variant="secondary"
            onPress={() => setAttempt((v) => v + 1)}
          />
        </>
      )}
    </View>
  );
}
