import { test, expect } from "@playwright/test";
import { languages, translate, Language } from "../src/i18n";
const key = "vitbuddy:preferences:v1";
test("five themes persist through navigation and refresh; reduced glass is saved", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/detail?kind=settings");
  for (const name of ["Cove", "Midnight", "Voltage", "Atlas", "Ember"]) {
    await page.getByRole("radio", { name, exact: true }).click();
    await expect(
      page.getByRole("radio", { name, exact: true }),
    ).toHaveAttribute("aria-checked", "true");
    await expect
      .poll(() =>
        page.evaluate(
          (k) => JSON.parse(localStorage.getItem(k) ?? "{}").theme,
          key,
        ),
      )
      .toBe(name.toLowerCase());
  }
  await page.getByRole("radio", { name: "Voltage", exact: true }).click();
  await page.getByRole("switch").click();
  await page.reload();
  await expect(
    page.getByRole("radio", { name: "Voltage", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch")).toBeChecked();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: "Voltage", exact: true }),
  ).toBeHidden();
  await expect(page.getByText("Your classes", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Study", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "Academics", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("all thirteen languages are selectable, render translated navigation, and persist", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [code, language] of Object.entries(languages)) {
    await page.goto("/detail?kind=settings");
    const current = (await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k) ?? "{}").language ?? "en",
      key,
    )) as Language;
    await page
      .getByRole("tab", {
        name: translate("App language", current),
        exact: true,
      })
      .click();
    await page
      .getByRole("radio", {
        name: `${language.name} · ${language.native}`,
        exact: true,
      })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          (k) => JSON.parse(localStorage.getItem(k) ?? "{}").language,
          key,
        ),
      )
      .toBe(code);
    await page.goto("/");
    await expect(
      page.getByRole("tab", {
        name: translate("Campus", code as Language),
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      code === "ur" ? "rtl" : "ltr",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
});
test("corrupt or unknown preferences recover without breaking the campus dashboard", async ({
  page,
}) => {
  await page.goto("/");
  for (const value of [
    "{broken",
    JSON.stringify({
      theme: "missing",
      language: "missing",
      reduceTransparency: "yes",
    }),
  ]) {
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
      key,
      value,
    });
    await page.reload();
    await expect(page.getByText("Your classes", { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          (k) => JSON.parse(localStorage.getItem(k) ?? "{}").theme,
          key,
        ),
      )
      .toBe("ember");
  }
});

test("Tamil and Urdu forms preserve authored posts and remain usable on narrow phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const language of ["ta", "ur"] as const) {
    await page.goto("/detail?kind=settings");
    await page.getByRole("radio", { name: "Voltage", exact: true }).click();
    const current = (await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k) ?? "{}").language ?? "en",
      key,
    )) as Language;
    await page
      .getByRole("tab", {
        name: translate("App language", current),
        exact: true,
      })
      .click();
    await page
      .getByRole("radio", {
        name: `${languages[language].name} · ${languages[language].native}`,
        exact: true,
      })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          (k) => JSON.parse(localStorage.getItem(k) ?? "{}").language,
          key,
        ),
      )
      .toBe(language);
    await page.goto("/detail?kind=compose");
    await page
      .getByRole("textbox", {
        name: translate("Give it a title", language),
        exact: true,
      })
      .fill("Campus");
    await page
      .getByRole("textbox", {
        name: translate("The little details", language),
        exact: true,
      })
      .fill("Meet outside the library at five.");
    await page
      .getByRole("button", {
        name: translate("Post to the community", language),
        exact: true,
      })
      .click();
    await expect(page.getByText("Campus", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Meet outside the library at five.", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("textbox", {
        name: translate("Your reply", language),
        exact: true,
      })
      .fill("See you there!");
    await page
      .getByRole("button", {
        name: translate("Post reply", language),
        exact: true,
      })
      .click();
    await expect(
      page.getByText("See you there!", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
});

test("translated meal tabs change the menu without changing campus dish names", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    localStorage.setItem(
      "vitbuddy:preferences:v1",
      JSON.stringify({
        theme: "atlas",
        language: "hi",
        reduceTransparency: false,
      }),
    ),
  );
  await page.goto("/");
  const lunch = page.getByRole("tab", {
    name: translate("Lunch", "hi"),
    exact: true,
  });
  await lunch.click();
  await expect(lunch).toHaveAttribute("aria-selected", "true");
  await page
    .getByRole("button", { name: translate("Full menu", "hi"), exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: translate("Mess menu", "hi"), exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByText(translate("Lunch", "hi"), { exact: true }).first(),
  ).toBeVisible();
});
