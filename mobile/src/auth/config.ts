export const authConfig = {
  enabled: process.env.EXPO_PUBLIC_AUTH_MODE === "google",
  apiURL: (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, ""),
  webClientID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "",
  iosClientID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "",
};
export const googleConfigured = !!authConfig.apiURL && !!authConfig.webClientID;
