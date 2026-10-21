// VIT Bhopal theory-slot grid, observed 2026-10-22 at ffcs-timetable.vercel.app.
// Mock planning only. Server /slots remains the authority for registration.
export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export const TIMES = [
  "08:30–10:00",
  "10:05–11:35",
  "11:40–13:10",
  "13:15–14:45",
  "14:50–16:20",
  "16:25–17:55",
  "18:00–19:30",
];
const rows = [
  "A11 B11 C11 A21 A14 B21 C21",
  "D11 E11 F11 D21 E14 E21 F21",
  "A12 B12 C12 A22 B14 B22 A24",
  "D12 E12 F12 D22 F14 E22 F22",
  "A13 B13 C13 A23 C14 B23 B24",
  "D13 E13 F13 D23 D14 D24 E23",
];
export const SLOTS = Object.fromEntries(
  rows.flatMap((row, day) =>
    row.split(" ").map((code, period) => [code, { day, period }]),
  ),
);
export type Option = {
  id: string;
  course_code: string;
  course_title: string;
  faculty_name: string;
  slot_codes: string[];
  credits: number;
  venue: string;
};
export type Plan = {
  id: string;
  name: string;
  options: Option[];
  credit_limit: number;
};
export function slotsFromText(text: string) {
  return [
    ...new Set(
      text
        .toUpperCase()
        .split(/[+,/\s]+/)
        .filter(Boolean),
    ),
  ];
}
export function validateOption(value: unknown): Option {
  if (!value || typeof value !== "object")
    throw new Error("Invalid course option.");
  const o = value as Option;
  if (
    typeof o.id !== "string" ||
    !o.id ||
    o.id.length > 100 ||
    typeof o.course_code !== "string" ||
    !/^[A-Z0-9-]{2,20}$/.test(o.course_code) ||
    typeof o.course_title !== "string" ||
    !o.course_title.trim() ||
    o.course_title.length > 160 ||
    typeof o.faculty_name !== "string" ||
    o.faculty_name.length > 120 ||
    typeof o.venue !== "string" ||
    o.venue.length > 100
  )
    throw new Error(
      "Enter a course code and title. Keep details under 100 characters.",
    );
  if (!Number.isInteger(o.credits) || o.credits < 1 || o.credits > 10)
    throw new Error("Credits must be a whole number from 1 to 10.");
  if (
    !Array.isArray(o.slot_codes) ||
    !o.slot_codes.length ||
    o.slot_codes.length > 12 ||
    o.slot_codes.some(
      (s) => typeof s !== "string" || !Object.hasOwn(SLOTS, s),
    ) ||
    new Set(o.slot_codes).size !== o.slot_codes.length
  )
    throw new Error("Use known VIT Bhopal theory slots, such as A11+A12+A13.");
  return {
    id: o.id,
    course_code: o.course_code,
    course_title: o.course_title.trim(),
    faculty_name: o.faculty_name.trim(),
    venue: o.venue.trim(),
    credits: o.credits,
    slot_codes: [...o.slot_codes],
  };
}
export function conflicts(a: Option, b: Option) {
  return a.slot_codes.filter((s) => b.slot_codes.includes(s));
}
export function planIssue(options: Option[], limit: number): string | null {
  if (!Number.isInteger(limit) || limit < 1 || limit > 40)
    return "Credit limit must be a whole number from 1 to 40.";
  if (options.reduce((sum, o) => sum + o.credits, 0) > limit)
    return "This selection exceeds your credit limit.";
  for (let i = 0; i < options.length; i++)
    for (let j = 0; j < i; j++) {
      if (options[i].course_code === options[j].course_code)
        return "Choose only one faculty option per course.";
      if (conflicts(options[i], options[j]).length)
        return `Clash: ${options[i].course_code} / ${options[j].course_code} · ${conflicts(options[i], options[j]).join(", ")}`;
    }
  return null;
}
export function autoPlan(
  catalog: Option[],
  codes: string[],
  limit: number,
): Option[] | null {
  const groups = [...new Set(codes)]
    .map((code) => catalog.filter((o) => o.course_code === code))
    .sort((a, b) => a.length - b.length);
  let steps = 0;
  function visit(index: number, selected: Option[]): Option[] | null {
    if (++steps > 50000)
      throw new Error(
        "Too many combinations. Narrow your course options and try again.",
      );
    if (index === groups.length) return selected;
    for (const option of groups[index])
      if (!planIssue([...selected, option], limit)) {
        const result = visit(index + 1, [...selected, option]);
        if (result) return result;
      }
    return null;
  }
  return visit(0, []);
}
export function parsePlan(text: string): Plan {
  if (text.length > 500000) throw new Error("This backup is too large.");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Choose a valid VITBuddy JSON plan.");
  }
  if (
    data?.version !== 1 ||
    data.slot_grid !== "vit-bhopal-theory-2026-10" ||
    typeof data.name !== "string" ||
    !data.name.trim() ||
    data.name.length > 80 ||
    !Array.isArray(data.options) ||
    data.options.length > 40
  )
    throw new Error("Choose a valid VITBuddy JSON plan.");
  const options = data.options.map(validateOption);
  if (new Set(options.map((o: Option) => o.id)).size !== options.length)
    throw new Error("Duplicate course option identifiers.");
  const issue = planIssue(options, data.credit_limit);
  if (issue) throw new Error(issue);
  return {
    id: "import",
    name: data.name.trim(),
    options,
    credit_limit: data.credit_limit,
  };
}
export function exportPlan(plan: Plan) {
  const text = JSON.stringify(
    {
      version: 1,
      slot_grid: "vit-bhopal-theory-2026-10",
      name: plan.name,
      options: plan.options,
      credit_limit: plan.credit_limit,
    },
    null,
    2,
  );
  parsePlan(text); // Never produce a backup that this version cannot restore.
  return text;
}
