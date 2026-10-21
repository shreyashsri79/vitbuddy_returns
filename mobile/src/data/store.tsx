import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { Action, initialState, reducer } from "./demoReducer";
import { LocalState } from "./types";
const KEY = "vitbuddy:expo-demo:v1";
const Context = createContext<{
  state: LocalState;
  dispatch: React.Dispatch<Action>;
  toast: (message: string) => void;
  message: string | null;
  ready: boolean;
} | null>(null);
export function StoreProvider({ children }: React.PropsWithChildren) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const data = JSON.parse(raw);
        if (
          data.version === 1 &&
          data.profile &&
          Array.isArray(data.orders) &&
          Array.isArray(data.courses)
        )
          dispatch({ type: "hydrate", state: { ...initialState, ...data } });
      })
      .catch(() => {
        if (alive)
          setMessage("Saved demo could not be loaded. Starting fresh.");
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const raw = JSON.stringify(state);
    writes.current = writes.current
      .catch(() => {})
      .then(() => AsyncStorage.setItem(KEY, raw))
      .catch(() =>
        setMessage(
          "Changes are available this session, but could not be saved.",
        ),
      );
  }, [state, ready]);
  useEffect(() => {
    if (
      !ready ||
      !state.orders.some((o) =>
        ["placed", "accepted", "preparing"].includes(o.status),
      )
    )
      return;
    dispatch({ type: "tick", now: Date.now() });
    const timer = setInterval(
      () => dispatch({ type: "tick", now: Date.now() }),
      1000,
    );
    return () => clearInterval(timer);
  }, [ready, state.orders]);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  function toast(text: string) {
    setMessage(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setMessage(null), 4200);
  }
  return (
    <Context.Provider value={{ state, dispatch, ready, toast, message }}>
      {children}
    </Context.Provider>
  );
}
export function useStore() {
  const context = useContext(Context);
  if (!context) throw new Error("StoreProvider is required");
  return context;
}
export const localId = () =>
  `demo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
export const todayKey = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
