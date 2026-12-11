import React, { createContext, useContext, useEffect, useState } from "react";
import { authConfig, googleConfigured } from "./config";
import {
  acceptTokens,
  clearSessionMemory,
  onSessionInvalidated,
  authenticated,
  AuthError,
  discardExpiredSession,
  exchangeGoogle,
  logoutSession,
  refreshSession,
} from "./api";
import { Account, CampusProfile, GoogleProfile, GoogleResponse } from "./types";
const Context = createContext<{
  account: Account | null;
  ready: boolean;
  enabled: boolean;
  connectionError: string | null;
  pending: { credential: string; profile: GoogleProfile } | null;
  signIn: (
    credential: string,
    registration?: string,
  ) => Promise<Account | null>;
  saveProfile: (profile: CampusProfile) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
  cancelPending: () => void;
} | null>(null);
export function AuthProvider({ children }: React.PropsWithChildren) {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(!authConfig.enabled || !googleConfigured);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    credential: string;
    profile: GoogleProfile;
  } | null>(null);
  useEffect(
    () =>
      onSessionInvalidated(() => {
        setAccount(null);
        setPending(null);
      }),
    [],
  );
  useEffect(() => {
    if (!authConfig.enabled || !googleConfigured) return;
    let alive = true;
    (async () => {
      try {
        await refreshSession();
        const me = await authenticated<Account>("/me");
        if (alive) setAccount(me);
      } catch (error) {
        if (
          error instanceof AuthError &&
          (error.status === 401 || error.status === 403)
        ) {
          await discardExpiredSession();
        } else if (alive)
          setConnectionError(
            error instanceof Error
              ? error.message
              : "Could not restore your session.",
          );
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  async function retry() {
    setConnectionError(null);
    try {
      await refreshSession();
      setAccount(await authenticated<Account>("/me"));
    } catch (error) {
      if (
        error instanceof AuthError &&
        (error.status === 401 || error.status === 403)
      ) {
        await discardExpiredSession();
        setAccount(null);
      } else
        setConnectionError(
          error instanceof Error
            ? error.message
            : "Could not restore your session.",
        );
    }
  }
  async function signIn(credential: string, registration?: string) {
    const response = await exchangeGoogle<GoogleResponse>(
      credential,
      registration,
    );
    if (response.requires_registration) {
      setPending({ credential, profile: response.google_profile });
      return null;
    }
    clearSessionMemory();
    await acceptTokens(response.tokens);
    const me: Account = { user: response.user, profile: response.profile };
    setPending(null);
    setConnectionError(null);
    setAccount(me);
    return me;
  }
  async function saveProfile(profile: CampusProfile) {
    const saved = await authenticated<CampusProfile>(
      "/me/profile",
      profile,
      "PUT",
    );
    setAccount((current) => (current ? { ...current, profile: saved } : null));
  }
  async function signOut() {
    await logoutSession(); // Keep the session visible when remote revocation fails, so retry is possible.
    setAccount(null);
    setPending(null);
  }
  return (
    <Context.Provider
      value={{
        account,
        ready,
        enabled: authConfig.enabled,
        connectionError,
        pending,
        signIn,
        saveProfile,
        signOut,
        retry,
        cancelPending: () => setPending(null),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("AuthProvider is required");
  return value;
}
