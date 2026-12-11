import * as SecureStore from "expo-secure-store";
const key = "vitbuddy.auth.refresh.v1";
export const readRefreshToken = () => SecureStore.getItemAsync(key);
export const writeRefreshToken = (token: string) =>
  SecureStore.setItemAsync(key, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
export const clearRefreshToken = () => SecureStore.deleteItemAsync(key);
