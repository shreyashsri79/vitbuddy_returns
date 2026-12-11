import { useState } from "react";
import { Platform } from "react-native";
import { Button } from "../ui/primitives";
import { authConfig, googleConfigured } from "./config";
export type GoogleButtonProps = {
  onCredential: (credential: string) => Promise<void>;
  onError: (message: string) => void;
  disabled?: boolean;
};
export default function GoogleButton({
  onCredential,
  onError,
  disabled,
}: GoogleButtonProps) {
  const [working, setWorking] = useState(false);
  async function signIn() {
    setWorking(true);
    try {
      const { GoogleOneTapSignIn } =
        await import("react-native-nitro-google-signin");
      GoogleOneTapSignIn.configure({
        webClientId: authConfig.webClientID,
        iosClientId: authConfig.iosClientID || undefined,
        hostedDomain: "vitbhopal.ac.in",
        autoSelectOnSignIn: false,
        offlineAccess: false,
      });
      if (Platform.OS === "android")
        await GoogleOneTapSignIn.checkPlayServices();
      const result = await GoogleOneTapSignIn.presentExplicitSignIn();
      if (result.type === "success" && result.data?.idToken)
        await onCredential(result.data.idToken);
      else if (result.type !== "cancelled")
        onError("Choose your @vitbhopal.ac.in Google account to continue.");
    } catch {
      onError(
        "Google sign-in could not finish. Try again using the installed VITBuddy app.",
      );
    } finally {
      setWorking(false);
    }
  }
  return (
    <Button
      label={working ? "Signing in…" : "Continue with Google"}
      variant="secondary"
      disabled={
        disabled ||
        working ||
        !googleConfigured ||
        (Platform.OS === "ios" && !authConfig.iosClientID)
      }
      onPress={signIn}
    />
  );
}
