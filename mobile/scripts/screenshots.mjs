import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox"],
});
const errors = [];
for (const viewport of [
  { width: 1440, height: 1100 },
  { width: 390, height: 844 },
]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  for (const [name, path] of [
    ["today", "/"],
    ["campus", "/campus"],
    ["food", "/food"],
    ["study", "/study?tab=Attendance"],
  ]) {
    await page.goto(
      `${process.env.PREVIEW_URL || "http://localhost:8081"}${path}`,
      {
        waitUntil: "networkidle",
      },
    );
    await page.getByRole("tab", { name: "Today", exact: true }).waitFor();
    await page.screenshot({
      path: `screenshots/${name}-${viewport.width > 1000 ? "desktop" : "mobile"}.png`,
    });
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    if (width > viewport.width)
      errors.push(`${path}: page overflow ${width} > ${viewport.width}`);
  }
  await page.close();
}
console.log(JSON.stringify({ errors }, null, 2));
await browser.close();
if (errors.length) process.exitCode = 1;
