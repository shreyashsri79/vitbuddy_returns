import { Platform } from "react-native";
import { authConfig } from "./config";
import {
  clearRefreshToken,
  readRefreshToken,
  writeRefreshToken,
} from "./token-storage";
import { SessionResponse } from "./types";
export class AuthError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}
let accessToken: string | null = null;
let expiresAt = 0;
let refreshFlight: Promise<void> | null = null;
let generation = 0;
let tokenWrites: Promise<void> = Promise.resolve();
const invalidations = new Set<() => void>();
export function onSessionInvalidated(listener: () => void) {
  invalidations.add(listener);
  return () => {
    invalidations.delete(listener);
  };
}
function queueTokenWrite(write: () => Promise<void>) {
  const operation = tokenWrites.catch(() => {}).then(write);
  tokenWrites = operation;
  return operation;
}
export function clearSessionMemory() {
  generation++;
  accessToken = null;
  expiresAt = 0;
}
async function fetchEnvelope<T>(
  path: string,
  body?: unknown,
  token?: string,
  method = "POST",
): Promise<T> {
  if (
    !authConfig.apiURL ||
    (!__DEV__ && !authConfig.apiURL.startsWith("https://"))
  )
    throw new Error("Secure sign-in is temporarily unavailable.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${authConfig.apiURL}${path}`, {
      method,
      credentials: Platform.OS === "web" ? "include" : "omit",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
      signal: controller.signal,
    });
    const envelope = await response.json();
    if (!response.ok)
      throw new AuthError(
        envelope.error?.message ?? "Sign-in could not be completed.",
        response.status,
        envelope.error?.code ?? "UNKNOWN",
      );
    return envelope.data as T;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new Error(
      "Could not reach VITBuddy. Check your connection and try again.",
    );
  } finally {
    clearTimeout(timeout);
  }
}
function request<T>(
  path: string,
  body?: unknown,
  token?: string,
  method = "POST",
): Promise<T> {
  const execute = () => fetchEnvelope<T>(path, body, token, method);
  return Platform.OS === "web" &&
    path.startsWith("/auth/") &&
    typeof navigator !== "undefined" &&
    navigator.locks
    ? navigator.locks.request("vitbuddy-auth-cookie", execute)
    : execute();
}
export async function acceptTokens(
  tokens: SessionResponse["tokens"],
  expectedGeneration = generation,
) {
  if (Platform.OS !== "web") {
    if (!tokens.refresh_token)
      throw new Error("The sign-in response is incomplete. Please try again.");
    const refresh = tokens.refresh_token;
    await queueTokenWrite(async () => {
      if (expectedGeneration === generation) await writeRefreshToken(refresh);
    });
  }
  if (expectedGeneration !== generation) return;
  accessToken = tokens.access_token;
  expiresAt = Date.now() + tokens.expires_in * 1000;
}
export function refreshSession(): Promise<void> {
  if (refreshFlight) return refreshFlight;
  const started = generation;
  const rotate = async () => {
    const refresh_token = await readRefreshToken();
    if (Platform.OS !== "web" && !refresh_token)
      throw new AuthError("Sign in to continue", 401, "UNAUTHENTICATED");
    const data = await request<{ tokens: SessionResponse["tokens"] }>(
      "/auth/refresh",
      Platform.OS === "web" ? {} : { refresh_token },
    );
    if (started !== generation) return;
    await acceptTokens(data.tokens, started);
  };
  const flight = rotate();
  refreshFlight = flight;
  void flight
    .finally(() => {
      if (refreshFlight === flight) refreshFlight = null;
    })
    .catch(() => {});
  return flight;
}
// Long-running, cancellable extraction requests use the same session without
// retrying an image upload after a 401 or transport failure.
export async function sessionAccessToken(): Promise<string> {
  if (!accessToken || Date.now() >= expiresAt - 30000) await refreshSession();
  if (!accessToken)
    throw new AuthError("Sign in to continue", 401, "UNAUTHENTICATED");
  return accessToken;
}
async function authenticatedRequest<T>(
  path: string,
  body?: unknown,
  method = "GET",
): Promise<T> {
  if (!accessToken || Date.now() >= expiresAt - 30000) await refreshSession();
  const payload = () =>
    typeof body === "function"
      ? (body as () => Promise<unknown>)()
      : Promise.resolve(body);
  try {
    return await request<T>(
      path,
      await payload(),
      accessToken ?? undefined,
      method,
    );
  } catch (error) {
    if (!(error instanceof AuthError) || error.status !== 401) throw error;
    await refreshSession();
    return request<T>(path, await payload(), accessToken ?? undefined, method);
  }
}
export async function authenticated<T>(
  path: string,
  body?: unknown,
  method = "GET",
): Promise<T> {
  try {
    return await authenticatedRequest<T>(path, body, method);
  } catch (error) {
    if (
      error instanceof AuthError &&
      (error.status === 401 || error.code === "BANNED")
    ) {
      await discardExpiredSession();
      invalidations.forEach((listener) => listener());
    }
    throw error;
  }
}
export const exchangeGoogle = <T>(id_token: string, reg_no?: string) =>
  request<T>("/auth/google", {
    id_token,
    reg_no,
    device: { platform: Platform.OS, device_name: "VITBuddy" },
  });
export async function logoutSession() {
  await authenticated(
    "/auth/logout",
    async () =>
      Platform.OS === "web" ? {} : { refresh_token: await readRefreshToken() },
    "POST",
  );
  clearSessionMemory();
  await queueTokenWrite(clearRefreshToken);
}
export async function discardExpiredSession() {
  clearSessionMemory();
  await queueTokenWrite(clearRefreshToken);
}
