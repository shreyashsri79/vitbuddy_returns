import {
  Option,
  SLOTS,
  planIssue,
  slotsFromText,
  validateOption,
} from "./planner";

export type OcrWord = {
  text: string;
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};
export type ScanResult = {
  text: string;
  words: OcrWord[];
  width: number;
  height: number;
  elapsed_ms: number;
};
export type ScanEntry = {
  id: string;
  course_code: string;
  course_title: string;
  faculty_name: string;
  slots: string;
  venue: string;
  credits: string;
  source: string;
  warnings: string[];
};
type Row = { words: OcrWord[]; text: string; y: number; height: number };
const COURSE = /\b[A-Z]{2,5}\s?\d{3,4}[A-Z]?\b/i;
const SLOT = /\b(?:[A-F][12I][0-9IL]|L\d{1,3}|T[A-F]\d{1,2}|[A-F]\d)\b/g;

export function ocrRows(words: OcrWord[]): Row[] {
  const rows: Row[] = [];
  for (const word of [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const y = (word.y0 + word.y1) / 2,
      height = Math.max(1, word.y1 - word.y0);
    const row = rows.find(
      (r) => Math.abs(r.y - y) <= Math.max(4, Math.min(height, r.height) * 0.5),
    );
    if (row) {
      row.y = (row.y * row.words.length + y) / (row.words.length + 1);
      row.words.push(word);
    } else rows.push({ words: [word], text: "", y, height });
  }
  return rows
    .sort((a, b) => a.y - b.y)
    .map((row) => ({
      ...row,
      words: row.words.sort((a, b) => a.x0 - b.x0),
      text: row.words.map((w) => w.text).join(" "),
    }));
}

export function parseTimetableScan(result: ScanResult): ScanEntry[] {
  if (result.text.length > 100000 || result.words.length > 8000)
    throw new Error("The scan is too large. Use one timetable image.");
  const rows = result.words.length
    ? ocrRows(result.words)
    : result.text
        .split(/\n/)
        .filter(Boolean)
        .map((text, y) => ({ words: [], text, y, height: 1 }));
  const header = rows.find(
    (row) =>
      /course/i.test(row.text) &&
      /title|name/i.test(row.text) &&
      /slot/i.test(row.text),
  );
  const names: Record<string, RegExp> = {
    course_title: /^(title|name)$/i,
    faculty_name: /^(faculty|teacher)$/i,
    slots: /^slots?$/i,
    venue: /^(venue|room)$/i,
    credits: /^(credits?|c)$/i,
  };
  const starts = header
    ? Object.entries(names)
        .flatMap(([key, pattern]) => {
          const word = header.words.find((w) =>
            pattern.test(w.text.replace(/[:.]/g, "")),
          );
          const index = word ? header.words.indexOf(word) : -1;
          const previous = index > 0 ? header.words[index - 1] : null;
          const x =
            key === "course_title" && /^course$/i.test(previous?.text ?? "")
              ? previous!.x0
              : word?.x0;
          return x !== undefined ? [{ key, x }] : [];
        })
        .sort((a, b) => a.x - b.x)
    : [];
  const field = (row: Row, key: string) => {
    const index = starts.findIndex((s) => s.key === key);
    if (index < 0) return "";
    const start = starts[index].x - 8,
      end = starts[index + 1]?.x - 8 || Infinity;
    return row.words
      .filter((w) => (w.x0 + w.x1) / 2 >= start && (w.x0 + w.x1) / 2 < end)
      .map((w) => w.text)
      .join(" ")
      .trim();
  };
  const entries: ScanEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      match = row.text.match(COURSE);
    if (!match) continue;
    const course_code = match[0].replace(/\s/g, "").toUpperCase();
    const following = rows
      .slice(i + 1, i + 5)
      .findIndex((r) => COURSE.test(r.text));
    const continuation = rows
      .slice(i + 1, following < 0 ? i + 5 : i + 1 + following)
      .filter((r) => r.y - row.y < row.height * 5);
    const source = [row.text, ...continuation.map((r) => r.text)].join("\n");
    const warnings: string[] = [];
    const rawSlots =
      (field(row, "slots") || row.text).toUpperCase().match(SLOT) ?? [];
    const slots = [
      ...new Set(
        rawSlots.map((slot) => {
          const corrected = slot.replace(/[IL]/g, "1");
          if (!Object.hasOwn(SLOTS, slot) && Object.hasOwn(SLOTS, corrected)) {
            warnings.push(
              "A slot character was corrected. Check it against the image.",
            );
            return corrected;
          }
          return slot;
        }),
      ),
    ];
    if (!slots.length) warnings.push("Add the slot codes from the image.");
    if (slots.some((s) => !Object.hasOwn(SLOTS, s)))
      warnings.push(
        "This includes an unsupported slot. Lab mappings must be verified before import.",
      );
    const labelled = (label: string) =>
      source
        .match(new RegExp(`(?:${label})\\s*:\\s*([^|\\n]+)`, "i"))?.[1]
        ?.trim() ?? "";
    let course_title = field(row, "course_title");
    if (!course_title)
      course_title = row.text
        .slice((match.index ?? 0) + match[0].length)
        .split(
          /\||\b(?:Faculty|Room|Venue|Credits?)\s*:|\b[A-F][12I][0-9IL]\b|\bL\d{1,3}\b/i,
        )[0]
        .trim();
    course_title = course_title.replace(/^[\s|:\-]+|[\s|:\-]+$/g, "");
    const credits =
      (field(row, "credits") || labelled("Credits?")).match(
        /^(10|[1-9])(?:\.0)?$/,
      )?.[1] ?? "";
    if (!credits)
      warnings.push("Credits were not clear. Enter them before saving.");
    if (row.words.some((w) => w.confidence >= 0 && w.confidence < 65))
      warnings.push("Some text was unclear. Compare this row with the image.");
    const entry: ScanEntry = {
      id: `scan-${entries.length}`,
      course_code,
      course_title,
      faculty_name: field(row, "faculty_name") || labelled("Faculty|Teacher"),
      slots: slots.join(" + "),
      venue: field(row, "venue") || labelled("Room|Venue"),
      credits,
      source,
      warnings,
    };
    const previous = entries.find(
      (e) =>
        e.course_code === entry.course_code &&
        e.course_title === entry.course_title &&
        e.faculty_name === entry.faculty_name &&
        e.venue === entry.venue,
    );
    if (previous) {
      previous.slots = [
        ...new Set([...slotsFromText(previous.slots), ...slots]),
      ].join(" + ");
      previous.source += "\n" + source;
      previous.warnings = [...new Set([...previous.warnings, ...warnings])];
    } else entries.push(entry);
  }
  if (entries.length > 40)
    throw new Error(
      "The scan has too many course rows. Crop it to one timetable.",
    );
  return entries;
}

export function reviewedScanOptions(
  entries: ScanEntry[],
  creditLimit: number,
): Option[] {
  if (!entries.length || entries.length > 40)
    throw new Error("Keep between 1 and 40 courses in the import.");
  const options = entries.map((entry) =>
    validateOption({
      id: entry.id,
      course_code: entry.course_code.trim().toUpperCase(),
      course_title: entry.course_title.trim(),
      faculty_name: entry.faculty_name.trim(),
      venue: entry.venue.trim(),
      credits: Number(entry.credits),
      slot_codes: slotsFromText(entry.slots),
    }),
  );
  const issue = planIssue(options, creditLimit);
  if (issue) throw new Error(issue);
  return options;
}
