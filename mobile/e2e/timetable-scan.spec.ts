import { test, expect } from "@playwright/test";
import path from "node:path";
const fixture = path.resolve("e2e/fixtures/ffcs-scan.png");
test("real local OCR reviews and fills FFCS without uploading the image", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      new URL(request.url()).hostname !== "localhost"
    )
      external.push(request.url());
    if (["POST", "PUT"].includes(request.method()))
      external.push(request.method() + " " + request.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/study?tab=FFCS");
  await page
    .getByRole("button", { name: "Auto-build selected courses", exact: true })
    .click();
  await expect(page.getByText("A clash-free draft is ready.")).toBeVisible();
  const previousDraft = await page.evaluate(
    () => JSON.parse(localStorage.getItem("vitbuddy:study:v1") ?? "{}").draft,
  );

  await page
    .getByRole("button", { name: "Scan timetable image", exact: true })
    .click();
  const choose = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Choose timetable image", exact: true })
    .click();
  await (await choose).setFiles(fixture);
  await page
    .getByRole("button", { name: "Read timetable", exact: true })
    .click();
  await expect(
    page.getByText("Review detected courses", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await expect(
    page.getByRole("textbox", { name: "Course code", exact: true }).first(),
  ).toHaveValue("CSE1001");
  await expect(
    page.getByRole("textbox", { name: "Course title", exact: true }).first(),
  ).toHaveValue("Programming");
  await expect(
    page.getByRole("textbox", { name: "Credits", exact: true }).nth(1),
  ).toHaveValue("4");
  await expect(
    page.getByRole("button", { name: "Use this timetable", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("textbox", { name: "Slot codes", exact: true })
    .first()
    .fill("L31");
  await page
    .getByRole("button", {
      name: "I checked these courses against the image",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Use this timetable", exact: true })
    .click();
  await expect(
    page.getByText(/Use known VIT Bhopal theory slots/),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Slot codes", exact: true })
    .first()
    .fill("A11+A12+A13");
  await page
    .getByRole("button", {
      name: "I checked these courses against the image",
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Timetable name", exact: true })
    .fill("Scanned semester");
  await page
    .getByRole("button", { name: "Use this timetable", exact: true })
    .click();
  await expect(
    page
      .getByText("2 courses · 7 credits", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByText("2 courses · 7 credits", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("vitbuddy:study:v1") ?? "{}"),
  );
  expect(
    stored.draft.map((o: { course_code: string }) => o.course_code),
  ).toEqual(["CSE1001", "MAT1001"]);
  expect(stored.plans[0].name).toBe("Scanned semester");
  expect(stored.plans[1].options).toEqual(previousDraft);
  expect(JSON.stringify(stored)).not.toContain("data:image");
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("cancelling a scan does not replace the current draft or leave a running frame", async ({
  page,
}) => {
  await page.goto("/detail?kind=ffcs-scan");
  const before = await page.evaluate(() =>
    localStorage.getItem("vitbuddy:study:v1"),
  );
  const choose = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Choose timetable image", exact: true })
    .click();
  await (await choose).setFiles(fixture);
  await page
    .getByRole("button", { name: "Read timetable", exact: true })
    .click();
  await page.getByRole("button", { name: "Cancel scan", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Read timetable", exact: true }),
  ).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("vitbuddy:study:v1")),
  ).toBe(before);
});

test("rotation and crop read a sideways timetable and reject invalid crop settings", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/detail?kind=ffcs-scan");
  const choose = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Choose timetable image", exact: true })
    .click();
  await (
    await choose
  ).setFiles(path.resolve("e2e/fixtures/ffcs-scan-rotated.png"));
  await page.getByRole("button", { name: "Rotate image", exact: true }).click();
  await page.getByRole("button", { name: "Adjust crop", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Top crop (%)", exact: true })
    .fill("80");
  await page
    .getByRole("button", { name: "Read timetable", exact: true })
    .click();
  await expect(
    page.getByText("Crop values must be between 0 and 40 percent."),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Top crop (%)", exact: true })
    .fill("5");
  await page
    .getByRole("button", { name: "Read timetable", exact: true })
    .click();
  await expect(
    page.getByText("Review detected courses", { exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await expect(
    page.getByRole("textbox", { name: "Course code", exact: true }).first(),
  ).toHaveValue("CSE1001");
  await expect(
    page.getByRole("textbox", { name: "Course code", exact: true }).nth(1),
  ).toHaveValue("MAT1001");
});
