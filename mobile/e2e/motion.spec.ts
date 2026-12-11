import { expect, Locator, test } from "@playwright/test";
import { translate } from "../src/i18n";

async function scaleOf(locator: Locator) {
  return locator.evaluate((element) => {
    const transform = getComputedStyle(element).transform;
    return transform === "none" ? 1 : new DOMMatrixReadOnly(transform).a;
  });
}

test("press feedback returns to rest and responds to reduced motion while held", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const profile = page.getByRole("button", {
    name: "Open profile",
    exact: true,
  });
  const box = await profile.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect.poll(() => scaleOf(profile)).toBeLessThan(0.99);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => scaleOf(profile)).toBe(1);
  // Cancel the press rather than activating the profile.
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect.poll(() => scaleOf(profile)).toBeLessThan(0.99);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect.poll(() => scaleOf(profile)).toBeCloseTo(1, 3);
});

test("dock settles on the latest tab through rapid changes, resizing and RTL", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("dock-selection")).toBeVisible();
  for (const name of ["Campus", "Study", "Food", "Today", "Study"]) {
    // Skip Playwright's stability wait to exercise overlapping transitions.
    await page.getByRole("tab", { name, exact: true }).dispatchEvent("click");
  }
  async function aligned(name: string) {
    const tab = await page
      .getByRole("tab", { name, exact: true })
      .boundingBox();
    const pill = await page.getByTestId("dock-selection").boundingBox();
    return (
      !!tab &&
      !!pill &&
      Math.abs(tab.x - pill.x) < 1 &&
      Math.abs(tab.width - pill.width) < 1
    );
  }
  await expect.poll(() => aligned("Study")).toBeTruthy();
  await page.setViewportSize({ width: 320, height: 844 });
  await expect.poll(() => aligned("Study")).toBeTruthy();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("tab", { name: "Campus", exact: true }).click();
  await expect.poll(() => aligned("Campus")).toBeTruthy();
  const content = page.getByTestId("route-content");
  await expect(content).toHaveCSS("opacity", "1");
  expect(
    await content.evaluate(
      (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
    ),
  ).toBe(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.addInitScript(() =>
    localStorage.setItem(
      "vitbuddy:preferences:v1",
      JSON.stringify({
        theme: "midnight",
        language: "ur",
        reduceTransparency: false,
      }),
    ),
  );
  await page.reload();
  await expect.poll(() => aligned(translate("Campus", "ur"))).toBeTruthy();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
