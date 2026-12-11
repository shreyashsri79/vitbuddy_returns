import { strict as assert } from "node:assert";
import { test } from "node:test";
import fixture from "../../e2e/fixtures/ffcs-ocr.json";
import {
  parseTimetableScan,
  reviewedScanOptions,
  ScanResult,
} from "./timetableScan";
const textScan = (text: string): ScanResult => ({
  text,
  words: [],
  width: 1000,
  height: 1000,
  elapsed_ms: 0,
});
test("OCR geometry reconstructs table columns into validated FFCS options", () => {
  const entries = parseTimetableScan(fixture);
  const options = reviewedScanOptions(entries, 27);
  assert.equal(options.length, 2);
  assert.deepEqual(options[0], {
    id: "scan-0",
    course_code: "CSE1001",
    course_title: "Programming",
    faculty_name: "Dr Rao",
    slot_codes: ["A11", "A12", "A13"],
    venue: "AB101",
    credits: 3,
  });
  assert.equal(options[1].credits, 4);
  assert.equal(options[1].venue, "AB202");
});
test("missing credits and unsupported lab slots remain editable and cannot silently import", () => {
  const rows = parseTimetableScan(
    textScan("CSE1001 Programming | L31+L32 | Faculty: Dr Rao"),
  );
  assert.equal(rows[0].credits, "");
  assert.equal(rows[0].slots, "L31 + L32");
  assert(rows[0].warnings.some((w) => w.includes("unsupported")));
  assert.throws(() => reviewedScanOptions(rows, 27));
  rows[0].credits = "3";
  assert.throws(() => reviewedScanOptions(rows, 27), /known VIT/);
});
test("suggested OCR slot repairs retain the source and surface a review warning", () => {
  const rows = parseTimetableScan(
    textScan("CSE1001 Programming | A1I+A12 | Credits: 3"),
  );
  assert.equal(rows[0].slots, "A11 + A12");
  assert(rows[0].source.includes("A1I"));
  assert(rows[0].warnings.some((w) => w.includes("corrected")));
});
test("review blocks duplicate courses, clashes and excess credits without mutating entries", () => {
  const rows = parseTimetableScan(fixture);
  const original = JSON.stringify(rows);
  assert.throws(() => reviewedScanOptions(rows, 6), /credit limit/);
  assert.equal(JSON.stringify(rows), original);
  assert.throws(
    () => reviewedScanOptions([rows[0], { ...rows[1], slots: "A11" }], 27),
    /Clash/,
  );
  assert.throws(
    () =>
      reviewedScanOptions(
        [rows[0], { ...rows[1], course_code: rows[0].course_code }],
        27,
      ),
    /one faculty/,
  );
  assert.deepEqual(
    parseTimetableScan(textScan("No timetable in this picture")),
    [],
  );
});
