import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
// The normal suite serves production transforms with cloud access disabled.
// These mocked proxy checks target the configured Expo Go development preview.
test.skip(
  !process.env.PREVIEW_URL,
  "Set PREVIEW_URL to the configured development preview for Gemini flow checks.",
);
const fixture = path.resolve("e2e/fixtures/ffcs-scan.png");
const courses = [
  {
    course_code: "CSE1001",
    course_title: "Programming",
    faculty_name: "Dr Rao",
    slots: "A11+A12+A13",
    venue: "AB101",
    credits: "3",
    source: "CSE1001 Programming 3 A11+A12+A13 Dr Rao AB101",
    warnings: [],
  },
];
async function choose(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/detail?kind=ffcs-scan");
  await page.getByRole("button", { name: "Gemini AI", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Choose timetable image", exact: true })
    .click();
  await (await chooser).setFiles(fixture);
}
test("Gemini sends only after explicit action, reviews results and saves", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/v1/dev/timetable/scan", async (route) => {
    calls++;
    const body = route.request().postDataJSON();
    expect(body.consent).toBe(true);
    expect(body.image).toMatch(/^data:image\/jpeg;base64,/);
    expect(Object.keys(body).sort()).toEqual(["consent", "image"]);
    expect(route.request().headers().authorization).toMatch(/^Bearer .+/);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { courses, model: "gemini-2.5-flash" } }),
    });
  });
  await choose(page);
  expect(calls).toBe(0);
  await expect(page.getByText(/Free-tier content may be used/)).toBeVisible();
  await page
    .getByRole("button", { name: "Send to Gemini", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Course code", exact: true }),
  ).toHaveValue("CSE1001", { timeout: 30000 });
  expect(calls).toBe(1);
  await expect(
    page.getByRole("button", { name: "Use this timetable", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      "AI suggestions can be wrong. Check this course against the image.",
    ),
  ).toBeVisible();
  await page
    .getByText("Review detected courses", { exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "screenshots/gemini-image-review.png" });
  await page
    .getByRole("button", {
      name: "I checked these courses against the image",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Use this timetable", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("vitbuddy:study:v1") || "{}")
            .draft?.[0]?.course_code,
      ),
    )
    .toBe("CSE1001");
});
test("Gemini quota errors do not silently retry or save", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/v1/dev/timetable/scan", async (route) => {
    calls++;
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "RATE_LIMITED", message: "quota" },
      }),
    });
  });
  await choose(page);
  await page
    .getByRole("button", { name: "Send to Gemini", exact: true })
    .click();
  await expect(
    page.getByText(
      "Gemini's quota is currently exhausted. Try local scanning or retry later.",
    ),
  ).toBeVisible({ timeout: 30000 });
  expect(calls).toBe(1);
  await expect(
    page.getByText("Review detected courses", { exact: true }),
  ).toHaveCount(0);
});
test("cancelling Gemini ignores late responses", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let started = false;
  await page.route("**/api/v1/dev/timetable/scan", async (route) => {
    started = true;
    await held;
    await route
      .fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: { courses } }),
      })
      .catch(() => {});
  });
  await choose(page);
  await page
    .getByRole("button", { name: "Send to Gemini", exact: true })
    .click();
  await expect.poll(() => started, { timeout: 30000 }).toBe(true);
  await page.getByRole("button", { name: "Cancel scan", exact: true }).click();
  release();
  await expect(
    page.getByRole("button", { name: "Send to Gemini", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Review detected courses", { exact: true }),
  ).toHaveCount(0);
});

test("malformed Gemini course data cannot enter review", async ({ page }) => {
  await page.route("**/api/v1/dev/timetable/scan", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { courses: [{ course_code: "CSE1001" }] } }),
    }),
  );
  await choose(page);
  await page
    .getByRole("button", { name: "Send to Gemini", exact: true })
    .click();
  await expect(
    page.getByText(
      "Gemini returned an incomplete timetable. Try a clearer crop.",
    ),
  ).toBeVisible({ timeout: 30000 });
  await expect(
    page.getByText("Review detected courses", { exact: true }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});
