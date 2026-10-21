import { test, expect } from "@playwright/test";
const tinyPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=",
  "base64",
);
let errors: string[] = [];
test.afterEach(() => expect(errors).toEqual([]));
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://res.cloudinary.com/**", (r) =>
    r.fulfill({ contentType: "image/png", body: tinyPng }),
  );
});
test("PYQ search, bookmark, paper practice and persistent review", async ({
  page,
}) => {
  await page.goto("/study?tab=Resources");
  await page
    .getByRole("textbox", { name: "Search course code, subject or title" })
    .fill("CSE3001");
  const paper = page.getByRole("button", { name: /CSE3001 ·/ }).first();
  await paper.click();
  await page
    .getByRole("button", { name: "Save resource", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Saved to library", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Practise this paper" }).click();
  await page
    .getByRole("textbox", { name: "Number of questions (1–30)" })
    .fill("2");
  await page
    .getByRole("button", { name: "Start practice", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Your answer or working" })
    .fill("HAVING filters groups after aggregation.");
  await page.getByRole("tab", { name: "Confident", exact: true }).click();
  await page.getByRole("button", { name: "Next question" }).click();
  await page
    .getByRole("textbox", { name: "Your answer or working" })
    .fill("A left join retains unmatched rows.");
  await page.getByRole("button", { name: "Finish and save practice" }).click();
  await expect(
    page.getByText("1 / 2 confident", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("HAVING filters groups after aggregation.", { exact: true }),
  ).toBeVisible();
  await page.goto("/study?tab=Resources");
  await page.getByRole("tab", { name: "My library", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Review practice" }),
  ).toBeVisible();
});
test("notes demo purchase snapshots price and survives reload without duplicates", async ({
  page,
}) => {
  await page.goto("/detail?kind=study-material&id=note-dsa");
  await expect(
    page.getByText("01 / Count the growing work", { exact: false }),
  ).not.toBeVisible();
  await page.getByRole("button", { name: "Buy notes · demo" }).click();
  await page.getByRole("button", { name: "Confirm demo purchase" }).click();
  await expect(
    page.getByText("01 / Count the growing work", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Demo purchase saved · ₹49 · no charge"),
  ).toBeVisible();
  const receipts = await page.evaluate(
    () => JSON.parse(localStorage.getItem("vitbuddy:study:v1")!).receipts,
  );
  expect(receipts).toHaveLength(1);
  expect(receipts[0].price_paise).toBe(4900);
});
test("real image upload is persisted outside metadata and opens after reload", async ({
  page,
}) => {
  await page.goto("/detail?kind=study-upload&id=notes");
  await page
    .getByRole("textbox", { name: "Resource title" })
    .fill("My database revision");
  await page
    .getByRole("textbox", { name: "Course code", exact: true })
    .fill("CSE3001");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose PDF or image" }).click();
  await (
    await chooser
  ).setFiles({ name: "notes.png", mimeType: "image/png", buffer: tinyPng });
  await page.getByRole("button", { name: "Save to my library" }).click();
  await expect(
    page.getByText("Your upload · only on this device"),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("img", { name: "My database revision" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.parse(
        localStorage.getItem("vitbuddy:study:v1")!,
      ).uploads[0].file_key.startsWith("data:"),
    ),
  ).toBe(false);
});
test("FFCS rejects clashes, auto-builds and saves, exports, imports, works offline", async ({
  page,
  context,
}) => {
  await page.goto("/study?tab=FFCS");
  await page
    .getByRole("button", { name: "Choose option", exact: true })
    .nth(0)
    .click();
  await page
    .getByRole("button", { name: "Choose option", exact: true })
    .nth(1)
    .click();
  await expect(
    page.getByText("Clash: CSE2001 / CSE3001 · A11, A12, A13").first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Auto-build selected courses" })
    .click();
  await expect(
    page.getByText("4 courses · 12 credits", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Plan name" })
    .fill("Balanced semester");
  await page.getByRole("button", { name: "Save a copy of this plan" }).click();
  await page.getByRole("tab", { name: "Saved plans", exact: true }).click();
  await expect(
    page.getByText("Balanced semester", { exact: true }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export plan", exact: true }).click();
  const path = await (await download).path();
  expect(path).toBeTruthy();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import JSON plan" }).click();
  await (await chooser).setFiles(path!);
  await expect(
    page.getByRole("button", { name: "Load into draft" }),
  ).toHaveCount(2);
  await page.reload();
  await page.getByRole("tab", { name: "Saved plans", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Load into draft" }),
  ).toHaveCount(2);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Load into draft" }).first().click();
  await page.getByRole("tab", { name: "Agenda", exact: true }).click();
  await expect(
    page.getByText("4 courses · 12 credits", { exact: true }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Plan name" }).fill("Offline copy");
  await page.getByRole("button", { name: "Save a copy of this plan" }).click();
  await page.getByRole("tab", { name: "Saved plans", exact: true }).click();
  await expect(page.getByText("Offline copy", { exact: true })).toBeVisible();
});
test("phone study screens fit viewport and reject invalid course slots", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/study?tab=FFCS");
  await page.getByRole("button", { name: "Add course option" }).click();
  await page
    .getByRole("textbox", { name: "Course code", exact: true })
    .fill("TEST1001");
  await page
    .getByRole("textbox", { name: "Course title", exact: true })
    .fill("Test course");
  await page
    .getByRole("textbox", { name: "Slot codes", exact: true })
    .fill("L99");
  await page.getByRole("button", { name: "Save course option" }).click();
  await expect(
    page.getByText("Use known VIT Bhopal theory slots, such as A11+A12+A13."),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Slot codes", exact: true })
    .fill("F11+F12");
  await page.getByRole("button", { name: "Save course option" }).click();
  await expect(page.getByText("Test course", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.goto("/study?tab=Resources");
  await expect(
    page.getByRole("textbox", { name: "Search course code, subject or title" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("uploaded PDF opens in the document viewer and retains its bytes after reload", async ({
  page,
}) => {
  const stream = "BT /F1 16 Tf 30 250 Td (Study notes) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  await page.goto("/detail?kind=study-upload&id=notes");
  await page
    .getByRole("textbox", { name: "Resource title" })
    .fill("Offline PDF revision");
  await page
    .getByRole("textbox", { name: "Course code", exact: true })
    .fill("CSE3001");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose PDF or image" }).click();
  await (
    await picker
  ).setFiles({
    name: "revision.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(pdf),
  });
  await page.getByRole("button", { name: "Save to my library" }).click();
  await expect(page.locator('iframe[title="Document preview"]')).toBeVisible();
  await page.reload();
  const frame = page.locator('iframe[title="Document preview"]');
  await expect(frame).toBeVisible();
  const url = await frame.getAttribute("src");
  expect(
    await page.evaluate(async (url) => (await fetch(url!)).text(), url),
  ).toBe(pdf);
});

// Subject browsing must narrow real catalog results, then return to the full library.
test("subject tiles filter the paper list and can be cleared", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/study?tab=Resources");
  await page
    .getByRole("button", { name: "Browse CHY1006", exact: true })
    .click();
  const papers = page.getByRole("button", {
    name: / · .* · (CAT 1|CAT 2|MTE|TEE)$/,
  });
  await expect(papers.first()).toBeVisible();
  for (const name of await papers.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("aria-label")),
  )) {
    expect(name).toMatch(/^CHY1006 ·/);
  }
  await page
    .getByRole("button", { name: "All subjects", exact: true })
    .first()
    .click();
  await expect(page.getByText("566 resources", { exact: true })).toBeVisible();
});

test("phone FFCS connects course choices with the week without a long scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/study?tab=FFCS");
  await expect(
    page.getByRole("tab", { name: "Courses", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page
    .getByRole("button", { name: "Choose option", exact: true })
    .first()
    .click();
  await page.getByRole("tab", { name: "Your week", exact: true }).click();
  await expect(
    page.getByText("1 courses · 3 credits", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show Tuesday", exact: true }).click();
  await page.getByRole("tab", { name: "Courses", exact: true }).click();
  await page
    .getByRole("button", { name: "Remove from draft", exact: true })
    .click();
  await page.getByRole("tab", { name: "Your week", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Save a copy of this plan" }),
  ).toBeDisabled();
});
