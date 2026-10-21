import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  autoPlan,
  conflicts,
  exportPlan,
  parsePlan,
  planIssue,
  SLOTS,
  slotsFromText,
  validateOption,
  type Option,
} from "./planner";
const course = (
  id: string,
  code: string,
  slots: string,
  credits = 3,
): Option => ({
  id,
  course_code: code,
  course_title: code,
  faculty_name: "Example",
  slot_codes: slotsFromText(slots),
  credits,
  venue: "AB-1",
});
test("Bhopal theory grid has 42 distinct slots and normalizes composite slots", () => {
  assert.equal(Object.keys(SLOTS).length, 42);
  assert.deepEqual(SLOTS.A11, { day: 0, period: 0 });
  assert.deepEqual(SLOTS.D24, { day: 5, period: 5 });
  assert.deepEqual(slotsFromText("a11 + A12 / A11"), ["A11", "A12"]);
  assert.throws(() => validateOption(course("a", "CSE3001", "L31")));
  assert.throws(() => validateOption(course("a", "CSE3001", "A11", 2.5)));
});
test("clashes, duplicate courses and credit limits block invalid drafts", () => {
  const a = course("a", "CSE3001", "A11+A12");
  const b = course("b", "CSE2001", "A12");
  assert.deepEqual(conflicts(a, b), ["A12"]);
  assert.match(planIssue([a, b], 27)!, /Clash/);
  assert.match(planIssue([a, { ...a, id: "other" }], 27)!, /one faculty/);
  assert.match(planIssue([a], 2)!, /credit limit/);
  assert.match(planIssue([], 0)!, /whole number/);
  assert.equal(planIssue([a, course("c", "MAT2002", "B11")], 6), null);
});
test("auto planner backtracks instead of getting stuck on first faculty option", () => {
  const a = course("a", "CSE3001", "A11");
  const b = course("b", "CSE3001", "B11");
  const c = course("c", "CSE2001", "A11");
  const d = course("d", "CSE2001", "A11+C11");
  assert.deepEqual(
    autoPlan([a, b, c, d], ["CSE3001", "CSE2001"], 6)?.map((o) => o.id),
    ["b", "c"],
  );
  assert.equal(autoPlan([a, c], ["CSE3001", "CSE2001"], 27), null);
  assert.equal(autoPlan([a, b, c, d], ["CSE3001", "CSE2001"], 5), null);
  assert.equal(autoPlan([a], ["MISSING"], 27), null);
});
test("plan backup round-trips snapshots and rejects corrupt or clashing input atomically", () => {
  const p = {
    id: "plan1",
    name: "Next semester",
    credit_limit: 27,
    options: [course("a", "CSE3001", "A11")],
  };
  const text = exportPlan(p);
  assert.deepEqual(parsePlan(text), { ...p, id: "import" });
  assert.throws(() => parsePlan("{bad json"));
  assert.throws(() =>
    parsePlan(
      JSON.stringify({
        ...JSON.parse(text),
        options: [p.options[0], course("b", "CSE2001", "A11")],
      }),
    ),
  );
  assert.throws(() =>
    parsePlan(
      JSON.stringify({
        ...JSON.parse(text),
        options: [{ ...p.options[0], slot_codes: ["constructor"] }],
      }),
    ),
  );
  assert.throws(() => exportPlan({ ...p, name: "x".repeat(81) }));
  assert.throws(() =>
    parsePlan(
      JSON.stringify({ ...JSON.parse(text), slot_grid: "unknown-grid" }),
    ),
  );
  assert.equal(p.options.length, 1);
});
