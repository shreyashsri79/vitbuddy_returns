import { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { Check, Download, Plus, Upload } from "lucide-react-native";
import { useStudy } from "../../data/studyStore";
import { localId, useStore } from "../../data/store";
import {
  Option,
  autoPlan,
  conflicts,
  exportPlan,
  parsePlan,
  planIssue,
  slotsFromText,
  validateOption,
} from "../../lib/planner";
import { exportText, readPicked } from "../../lib/studyFiles";
import {
  Button,
  Card,
  Empty,
  Eyebrow,
  Field,
  IconButton,
  Row,
  SearchField,
  Tag,
  Txt,
} from "../../ui/primitives";
import { useLanguage, useTheme } from "../../ui/preferences";
import Schedule from "./Schedule";
import { LineTabs, courseTone } from "../../ui/workspace";
import { openDetail } from "../../ui/shell";
export default function FFCS() {
  const { state, commit } = useStudy();
  const wide = useWindowDimensions().width >= 1280;
  const { state: demo, toast } = useStore();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [tab, setTab] = useState("Build timetable");
  const [pane, setPane] = useState(
    state.draft.length ? "Your week" : "Courses",
  );
  const [search, setSearch] = useState("");
  const [name, setName] = useState("My next semester");
  const [credit, setCredit] = useState(String(state.credit_limit));
  const [add, setAdd] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([
    ...new Set(state.catalog.map((o) => o.course_code)),
  ]);
  const [deleting, setDeleting] = useState("");
  const codes = [...new Set(state.catalog.map((o) => o.course_code))];
  const totals = state.draft.reduce((n, o) => n + o.credits, 0);
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Could not save. Check device storage and retry.";
      setError(message);
      toast(message);
    } finally {
      setBusy(false);
    }
  }
  function choose(option: Option) {
    action(() =>
      commit((s) => {
        const next = s.draft.some((o) => o.id === option.id)
          ? s.draft.filter((o) => o.id !== option.id)
          : [
              ...s.draft.filter((o) => o.course_code !== option.course_code),
              option,
            ];
        const issue = planIssue(next, s.credit_limit);
        if (issue) throw new Error(issue);
        return { ...s, draft: next };
      }),
    );
  }
  async function importBackup() {
    await action(async () => {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/plain"],
        copyToCacheDirectory: true,
        base64: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.size ?? Infinity) > 500000)
        throw new Error("Choose a JSON backup smaller than 500 KB.");
      const plan = parsePlan(await readPicked(asset));
      await commit((s) => ({
        ...s,
        plans: [
          {
            ...plan,
            id: localId(),
            options: plan.options.map((o) => ({ ...o, id: localId() })),
          },
          ...s.plans,
        ],
      }));
      setTab("Saved plans");
      toast("Plan imported. Your current draft is unchanged.");
    });
  }
  const autoButton = (
    <Button
      label="Auto-build selected courses"
      disabled={busy || !selected.length}
      onPress={() =>
        action(async () => {
          const options = autoPlan(state.catalog, selected, state.credit_limit);
          if (!options)
            throw new Error(
              "No clash-free combination fits. Change the courses, options or credit limit.",
            );
          await commit((s) => ({ ...s, draft: options }));
          setPane("Your week");
          toast("A clash-free draft is ready.");
        })
      }
    />
  );
  return (
    <>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <View style={{ gap: 3 }}>
          <Txt size={20} weight="heading">
            Your week, worked out.
          </Txt>
          <Txt size={12} color={c.muted}>
            Mock planning only · works offline
          </Txt>
        </View>
        {wide && (
          <Button
            label="View my class timetable"
            small
            variant="ghost"
            onPress={() => router.setParams({ tab: "Timetable" })}
          />
        )}
      </Row>
      <Button
        label="Scan timetable image"
        icon={Upload}
        variant="secondary"
        onPress={() => openDetail("ffcs-scan")}
      />
      <LineTabs
        options={
          wide
            ? ["Build timetable", "Saved plans", "Slot notices"]
            : ["Courses", "Your week", "Saved plans", "Slot notices"]
        }
        value={tab === "Build timetable" && !wide ? pane : tab}
        onChange={(value) => {
          if (value === "Courses" || value === "Your week") {
            setPane(value);
            setTab("Build timetable");
          } else setTab(value);
        }}
      />
      {tab === "Build timetable" && (
        <View
          style={{
            flexDirection: wide ? "row" : "column",
            gap: 24,
            alignItems: "stretch",
          }}
        >
          {(wide || pane === "Your week") && (
            <View style={{ flex: 1, minWidth: 0, gap: 18 }}>
              <Card style={{ padding: wide ? 24 : 16, gap: 18 }}>
                <Row
                  style={{ justifyContent: "space-between", flexWrap: "wrap" }}
                >
                  <View style={{ gap: 4 }}>
                    <Eyebrow>YOUR DRAFT</Eyebrow>
                    <Txt size={22} weight="heading">
                      {state.draft.length} courses · {totals} credits
                    </Txt>
                  </View>
                  <Tag>
                    {state.draft.length ? "No clashes" : "Start with a course"}
                  </Tag>
                </Row>
                <Schedule options={state.draft} />
              </Card>
              <Card style={{ backgroundColor: c.lilac, borderColor: c.lilac }}>
                <Eyebrow color={c.purple}>
                  LET THE SLOTS FALL INTO PLACE
                </Eyebrow>
                <Txt>
                  Select courses in your shortlist, then find a clash-free
                  combination of faculty options. This replaces your draft.
                </Txt>
                {autoButton}
              </Card>
              <Card>
                <Field label="Plan name" value={name} onChangeText={setName} />
                <Row style={{ flexWrap: "wrap" }}>
                  <Button
                    label="Save a copy of this plan"
                    disabled={busy || !state.draft.length}
                    onPress={() =>
                      action(async () => {
                        if (!name.trim() || name.trim().length > 80)
                          throw new Error(
                            "Name your plan in 80 characters or fewer.",
                          );
                        await commit((s) => ({
                          ...s,
                          plans: [
                            {
                              id: localId(),
                              name: name.trim(),
                              options: s.draft.map((o) => ({
                                ...o,
                                slot_codes: [...o.slot_codes],
                              })),
                              credit_limit: s.credit_limit,
                            },
                            ...s.plans,
                          ],
                        }));
                        toast("Plan saved on this device.");
                      })
                    }
                  />
                  <Button
                    label="Export draft"
                    icon={Download}
                    variant="secondary"
                    disabled={!state.draft.length || busy}
                    onPress={() =>
                      action(() =>
                        exportText(
                          exportPlan({
                            id: "draft",
                            name: name.trim() || "My plan",
                            options: state.draft,
                            credit_limit: state.credit_limit,
                          }),
                        ),
                      )
                    }
                  />
                </Row>
              </Card>
            </View>
          )}
          {(wide || pane === "Courses") && (
            <View style={{ width: wide ? 330 : "100%", gap: 14 }}>
              {!wide && autoButton}
              <Card style={{ padding: 16, gap: 12 }}>
                <Row
                  style={{ justifyContent: "space-between", flexWrap: "wrap" }}
                >
                  <Txt size={20} weight="heading">
                    Build your shortlist
                  </Txt>
                  <IconButton
                    label={add ? "Close course form" : "Add course option"}
                    icon={Plus}
                    onPress={() => setAdd((v) => !v)}
                  />
                </Row>
                {add && <CourseForm onDone={() => setAdd(false)} />}
                <Txt size={12} color={c.muted}>
                  Starting courses and faculty are examples. Add your current
                  offerings. Theory slots only; lab mappings are not verified.
                </Txt>
                <SearchField
                  value={search}
                  onChange={setSearch}
                  placeholder="Find a course or faculty"
                />
                {codes
                  .filter((code) =>
                    state.catalog.some(
                      (o) =>
                        o.course_code === code &&
                        `${o.course_code} ${o.course_title} ${o.faculty_name}`
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                    ),
                  )
                  .map((code) => (
                    <View
                      key={code}
                      style={{
                        gap: 14,
                        paddingVertical: 20,
                        borderBottomWidth: 1,
                        borderColor: c.line,
                      }}
                    >
                      <Row style={{ justifyContent: "space-between" }}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <Row>
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 4,
                                backgroundColor: courseTone(code).accent,
                              }}
                            />
                            <Eyebrow>{code}</Eyebrow>
                          </Row>
                          <Txt size={20} weight="heading" translate={false}>
                            {
                              state.catalog.find((o) => o.course_code === code)!
                                .course_title
                            }
                          </Txt>
                        </View>
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityLabel={t(`Include ${code} in auto-plan`)}
                          accessibilityState={{
                            checked: selected.includes(code),
                          }}
                          aria-checked={selected.includes(code)}
                          onPress={() =>
                            setSelected((s) =>
                              s.includes(code)
                                ? s.filter((x) => x !== code)
                                : [...s, code],
                            )
                          }
                          style={{
                            minHeight: 44,
                            minWidth: 44,
                            justifyContent: "center",
                            alignItems: "center",
                            borderRadius: 10,
                            backgroundColor: selected.includes(code)
                              ? c.sage
                              : c.paper,
                          }}
                        >
                          {selected.includes(code) ? (
                            <Check size={20} color={c.green} />
                          ) : (
                            <Plus size={20} color={c.muted} />
                          )}
                        </Pressable>
                      </Row>
                      {state.catalog
                        .filter((o) => o.course_code === code)
                        .map((o) => {
                          const chosen = state.draft.some((d) => d.id === o.id);
                          const clash = state.draft.find(
                            (d) =>
                              d.course_code !== code && conflicts(d, o).length,
                          );
                          return (
                            <View
                              key={o.id}
                              style={{
                                borderTopWidth: 1,
                                borderColor: c.line,
                                paddingTop: 14,
                                gap: 9,
                              }}
                            >
                              <Row
                                style={{
                                  justifyContent: "space-between",
                                  flexWrap: "wrap",
                                }}
                              >
                                <View style={{ flex: 1, minWidth: 150 }}>
                                  <Txt weight="bold" translate={false}>
                                    {o.faculty_name || "—"}
                                  </Txt>
                                  <Txt
                                    size={12}
                                    color={c.muted}
                                    translate={false}
                                  >
                                    {o.slot_codes.join(" + ")} · {o.venue}
                                  </Txt>
                                </View>
                                <Button
                                  label={
                                    chosen
                                      ? "Remove from draft"
                                      : "Choose option"
                                  }
                                  small
                                  variant={chosen ? "primary" : "secondary"}
                                  disabled={busy}
                                  onPress={() => choose(o)}
                                />
                              </Row>
                              {clash && (
                                <Txt color={c.red} size={12}>
                                  Clashes with {clash.course_code}
                                </Txt>
                              )}
                            </View>
                          );
                        })}
                    </View>
                  ))}
              </Card>
              <Card>
                <Row style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
                  <View style={{ flex: 1, minWidth: 160 }}>
                    <Field
                      label="Credit limit (1–40)"
                      value={credit}
                      onChangeText={setCredit}
                      keyboardType="numeric"
                    />
                  </View>
                  <Button
                    label="Apply credit limit"
                    variant="secondary"
                    disabled={busy}
                    onPress={() =>
                      action(() =>
                        commit((s) => {
                          if (!/^\d+$/.test(credit))
                            throw new Error(
                              "Credit limit must be a whole number from 1 to 40.",
                            );
                          const n = Number(credit);
                          const issue = planIssue(s.draft, n);
                          if (issue) throw new Error(issue);
                          return { ...s, credit_limit: n };
                        }),
                      )
                    }
                  />
                </Row>
                <Txt size={12} color={c.muted}>
                  Applied limit: {state.credit_limit} credits. This is your
                  planning preference, not a university rule.
                </Txt>
              </Card>
            </View>
          )}
        </View>
      )}
      {tab === "Saved plans" && (
        <>
          <Button
            label="Import JSON plan"
            icon={Upload}
            variant="secondary"
            disabled={busy}
            onPress={importBackup}
          />
          <Txt size={12} color={c.muted}>
            Import a VITBuddy JSON export. Plans include course details, slots
            and the credit limit. Invalid or clashing plans are rejected.
          </Txt>
          {!state.plans.length && (
            <Empty
              title="Your next semester starts here."
              body="Build a draft, then save a named copy to compare your options."
            />
          )}
          {state.plans.map((plan) => (
            <Card key={plan.id}>
              <Txt size={24} weight="heading" translate={false}>
                {plan.name}
              </Txt>
              <Txt>
                {plan.options.length} courses ·{" "}
                {plan.options.reduce((s, o) => s + o.credits, 0)} credits
              </Txt>
              <Txt translate={false} size={12} color={c.muted}>
                {plan.options.map((o) => o.course_code).join(" · ")}
              </Txt>
              <Row style={{ flexWrap: "wrap" }}>
                <Button
                  label="Load into draft"
                  disabled={busy}
                  onPress={() =>
                    action(async () => {
                      await commit((s) => ({
                        ...s,
                        draft: plan.options,
                        credit_limit: plan.credit_limit,
                        catalog: [
                          ...s.catalog,
                          ...plan.options.filter(
                            (o) => !s.catalog.some((c) => c.id === o.id),
                          ),
                        ],
                      }));
                      setCredit(String(plan.credit_limit));
                      setName(plan.name);
                      setTab("Build timetable");
                      setPane("Your week");
                    })
                  }
                />
                <Button
                  label="Export plan"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => action(() => exportText(exportPlan(plan)))}
                />
                <Button
                  label={
                    deleting === plan.id ? "Confirm delete" : "Delete plan"
                  }
                  variant="ghost"
                  disabled={busy}
                  onPress={() =>
                    deleting === plan.id
                      ? action(() =>
                          commit((s) => ({
                            ...s,
                            plans: s.plans.filter((p) => p.id !== plan.id),
                          })),
                        )
                      : setDeleting(plan.id)
                  }
                />
                {deleting === plan.id && (
                  <Button
                    label="Cancel"
                    variant="ghost"
                    onPress={() => setDeleting("")}
                  />
                )}
              </Row>
            </Card>
          ))}
        </>
      )}
      {tab === "Slot notices" && (
        <>
          <Button
            label="Post a slot notice"
            icon={Plus}
            onPress={() => openDetail("compose", "slot_notice")}
          />
          {demo.posts
            .filter((p) => p.type === "slot_notice")
            .map((p) => (
              <Card key={p.id} onPress={() => openDetail("post", p.id)}>
                <Tag>{p.slot_code}</Tag>
                <Txt weight="heading" size={22} translate={false}>
                  {p.title}
                </Txt>
                <Txt translate={false}>{p.body}</Txt>
              </Card>
            ))}
        </>
      )}
      {!!error && (
        <Card style={{ borderColor: c.red }}>
          <Txt color={c.red}>{error}</Txt>
        </Card>
      )}
      <Txt size={12} color={c.muted}>
        Based on the public FFCS Timetable theory grid, snapshot 22 Oct 2026.
        Confirm current slots in VTOP. Mock plans do not change your registered
        courses.
      </Txt>
    </>
  );
}
function CourseForm({ onDone }: { onDone: () => void }) {
  const { commit } = useStudy();
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [faculty, setFaculty] = useState("");
  const [slots, setSlots] = useState("");
  const [venue, setVenue] = useState("");
  const [credits, setCredits] = useState("3");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <Eyebrow>YOUR COURSE OFFERING</Eyebrow>
      <Field label="Course code" value={code} onChangeText={setCode} />
      <Field label="Course title" value={title} onChangeText={setTitle} />
      <Field label="Faculty name" value={faculty} onChangeText={setFaculty} />
      <Field
        label="Slot codes"
        value={slots}
        onChangeText={setSlots}
        placeholder="A11+A12+A13"
      />
      <Field label="Venue" value={venue} onChangeText={setVenue} />
      <Field
        label="Credits"
        value={credits}
        onChangeText={setCredits}
        keyboardType="numeric"
      />
      {!!error && <Txt>{error}</Txt>}
      <Button
        label={busy ? "Saving…" : "Save course option"}
        disabled={busy}
        onPress={async () => {
          if (busy) return;
          setBusy(true);
          try {
            const option = validateOption({
              id: localId(),
              course_code: code.trim().toUpperCase(),
              course_title: title.trim(),
              faculty_name: faculty.trim(),
              slot_codes: slotsFromText(slots),
              credits: Number(credits),
              venue: venue.trim(),
            });
            await commit((s) => ({ ...s, catalog: [...s.catalog, option] }));
            onDone();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save this course.",
            );
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}
