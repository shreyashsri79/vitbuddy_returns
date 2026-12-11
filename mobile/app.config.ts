import type { ConfigContext, ExpoConfig } from "expo/config";
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const plugins = [...(config.plugins ?? [])];
  if (iosClientID?.endsWith(".apps.googleusercontent.com")) {
    plugins.push([
      "react-native-nitro-google-signin",
      {
        iosUrlScheme: `com.googleusercontent.apps.${iosClientID.replace(/\.apps\.googleusercontent\.com$/, "")}`,
      },
    ]);
  }
  return {
    ...config,
    name: config.name ?? "VITBuddy",
    slug: config.slug ?? "vitbuddy",
    plugins,
  };
};
