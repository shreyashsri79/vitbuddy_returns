import { authConfig } from "../auth/config";
import { sessionAccessToken } from "../auth/api";
import type { ScanEntry } from "./timetableScan";

const scanURL = (
  process.env.EXPO_PUBLIC_TIMETABLE_SCAN_URL ?? authConfig.apiURL
).replace(/\/$/, "");
const devToken = process.env.EXPO_PUBLIC_TIMETABLE_SCAN_TOKEN ?? "";

export async function scanWithGemini(
  image: string,
  signal: AbortSignal,
): Promise<ScanEntry[]> {
  if (!scanURL || (!__DEV__ && !scanURL.startsWith("https://")))
    throw new Error("Gemini scanning is not configured yet.");
  if (!authConfig.enabled && (!__DEV__ || !devToken))
    throw new Error("The development scanner is not connected.");
  const token = authConfig.enabled ? await sessionAccessToken() : devToken;
  if (signal.aborted) throw new Error("Scan cancelled.");
  const path = authConfig.enabled ? "/timetable/scan" : "/dev/timetable/scan";
  let response: Response;
  try {
    response = await fetch(`${scanURL}${path}`, {
      method: "POST",
      signal,
      credentials: "omit",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ image, consent: true }),
    });
  } catch {
    throw new Error(
      "Could not reach the Gemini scanner. Check your connection and try again.",
    );
  }
  let envelope;
  try {
    envelope = await response.json();
  } catch {
    throw new Error(
      "Gemini returned an incomplete timetable. Try a clearer crop.",
    );
  }
  if (!response.ok) {
    // Keep raw upstream messages and internals out of the UI.
    const code = envelope?.error?.code;
    if (code === "RATE_LIMITED")
      throw new Error(
        "Gemini's quota is currently exhausted. Try local scanning or retry later.",
      );
    if (code === "INVALID_STATE")
      throw new Error(
        "Gemini is not ready. Check the server API key and model access.",
      );
    if (code === "UNAUTHENTICATED")
      throw new Error(
        "The scanner is not connected. Reopen the app and try again.",
      );
    if (code === "VALIDATION_FAILED")
      throw new Error(
        "The image is unreadable or too large. Choose a clearer crop.",
      );
    throw new Error(
      "Gemini could not finish the scan. Try local scanning or retry later.",
    );
  }
  return cloudScanEntries(envelope?.data?.courses);
}

export function cloudScanEntries(courses: unknown): ScanEntry[] {
  const invalid = () =>
    new Error("Gemini returned an incomplete timetable. Try a clearer crop.");
  if (!Array.isArray(courses) || courses.length > 40) throw invalid();
  return courses.map((course, index) => {
    if (!course || typeof course !== "object") throw invalid();
    for (const field of [
      "course_code",
      "course_title",
      "faculty_name",
      "slots",
      "venue",
      "credits",
      "source",
    ]) {
      if (typeof course[field] !== "string" || course[field].length > 2000)
        throw invalid();
    }
    if (
      course.course_code.length > 40 ||
      course.credits.length > 10 ||
      !Array.isArray(course.warnings) ||
      course.warnings.length > 10 ||
      course.warnings.some(
        (warning: unknown) =>
          typeof warning !== "string" || warning.length > 500,
      )
    )
      throw invalid();
    return {
      id: `cloud-${index}`,
      course_code: course.course_code,
      course_title: course.course_title,
      faculty_name: course.faculty_name,
      slots: course.slots,
      venue: course.venue,
      credits: course.credits,
      source: course.source,
      warnings: [
        "AI suggestions can be wrong. Check this course against the image.",
        ...course.warnings,
      ],
    };
  });
}
