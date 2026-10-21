import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Material, seedOptions } from "./studySeed";
import {
  Option,
  Plan,
  parsePlan,
  exportPlan,
  validateOption,
  planIssue,
} from "../lib/planner";
import { Loading, Txt } from "../ui/primitives";
import { View } from "react-native";
export type Attempt = {
  id: string;
  material_id: string;
  title: string;
  completed_at: string;
  elapsed: number;
  answers: { answer: string; confidence: string }[];
};
export type Receipt = {
  material_id: string;
  title: string;
  price_paise: number;
  created_at: string;
};
type State = {
  version: 1;
  uploads: Material[];
  saved: string[];
  receipts: Receipt[];
  attempts: Attempt[];
  catalog: Option[];
  draft: Option[];
  plans: Plan[];
  credit_limit: number;
};
const initial: State = {
  version: 1,
  uploads: [],
  saved: [],
  receipts: [],
  attempts: [],
  catalog: seedOptions,
  draft: [],
  plans: [],
  credit_limit: 27,
};
const KEY = "vitbuddy:study:v1";
function restore(raw: string): State {
  const data = JSON.parse(raw) as State;
  if (
    data.version !== 1 ||
    ![
      "uploads",
      "saved",
      "receipts",
      "attempts",
      "catalog",
      "draft",
      "plans",
    ].every((k) => Array.isArray(data[k as keyof State]))
  )
    throw new Error("Invalid study data");
  data.catalog = data.catalog.map(validateOption);
  data.draft = data.draft.map(validateOption);
  data.plans = data.plans.map((p) => ({
    ...parsePlan(exportPlan(p)),
    id: p.id,
  }));
  if (planIssue(data.draft, data.credit_limit))
    throw new Error("Invalid saved schedule");
  if (
    data.uploads.some(
      (m) =>
        typeof m.id !== "string" ||
        typeof m.title !== "string" ||
        !["notes", "pyq"].includes(m.category) ||
        typeof m.file_key !== "string" ||
        !Number.isInteger(m.price_paise),
    )
  )
    throw new Error("Invalid saved resources");
  if (
    data.saved.some((id) => typeof id !== "string") ||
    data.receipts.some(
      (r) =>
        typeof r.material_id !== "string" ||
        typeof r.title !== "string" ||
        !Number.isInteger(r.price_paise),
    ) ||
    data.attempts.some(
      (a) =>
        typeof a.title !== "string" ||
        !Array.isArray(a.answers) ||
        a.answers.some(
          (x) =>
            typeof x.answer !== "string" || typeof x.confidence !== "string",
        ),
    )
  )
    throw new Error("Invalid study history");
  return data;
}
const Context = createContext<{
  state: State;
  commit: (update: (s: State) => State) => Promise<void>;
} | null>(null);
export function StudyProvider({ children }: React.PropsWithChildren) {
  const [state, setState] = useState(initial);
  const current = useRef(initial);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) current.current = restore(raw);
        if (active) setState(current.current);
      })
      .catch(() => {
        if (active)
          setError(
            "Study storage could not be loaded. Existing saved data has been kept. Restart the app to retry.",
          );
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  function commit(update: (s: State) => State) {
    const task = queue.current.then(async () => {
      const next = update(current.current);
      await AsyncStorage.setItem(KEY, JSON.stringify(next));
      current.current = next;
      setState(next);
    });
    queue.current = task.catch(() => {});
    return task;
  }
  if (!ready) return <Loading />;
  if (error)
    return (
      <View style={{ padding: 30 }}>
        <Txt>{error}</Txt>
      </View>
    );
  return (
    <Context.Provider value={{ state, commit }}>{children}</Context.Provider>
  );
}
export function useStudy() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing study provider");
  return value;
}
