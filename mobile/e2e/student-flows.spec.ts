import { test, expect } from "@playwright/test";
let consoleErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
});
test.afterEach(() => {
  expect(consoleErrors, "Browser console must be clean").toEqual([]);
});

test("desktop navigation, event registration and persistence", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByText("Your classes", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Campus", exact: true }).click();
  await page.getByRole("tab", { name: "Events", exact: true }).click();
  await page.getByRole("button", { name: "Count me in" }).first().click();
  await page.getByRole("button", { name: "Save me a spot" }).click();
  await expect(
    page.getByRole("button", {
      name: "You’re registered · Cancel registration",
    }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "You’re registered · Cancel registration",
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "You’re registered · Cancel registration" })
    .click();
  await expect(
    page.getByRole("button", { name: "Save me a spot" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("food supports a planning cart and old order links cannot place orders", async ({
  page,
}) => {
  await page.goto("/food?tab=Campus%20menus");
  await expect(
    page.getByText("Add favourites from different shops to one cart."),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Gatepass", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "My orders", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button").filter({ hasText: "The Noodle Stop" }).click();
  await expect(page.getByText("Classic Maggi", { exact: true })).toBeVisible();
  await expect(page.getByText("₹40", { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add Classic Maggi", exact: true }),
  ).toBeVisible();
  for (const kind of ["order", "orders"]) {
    await page.goto(`/detail?kind=${kind}`);
    await expect(page.getByText("Menus only, for now.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Place.*order/ }),
    ).toHaveCount(0);
  }
});

test("universal cart persists items grouped by shop and supports quantity edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/food?tab=Campus%20menus");
  await page.getByRole("button", { name: "Cart · 0", exact: true }).click();
  await expect(page.getByText("Your food run starts here.")).toBeVisible();
  await page.goto("/detail?kind=vendor&id=v1");
  await page
    .getByRole("button", { name: "Add Classic Maggi", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add one Classic Maggi", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Add Chilli Paneer", exact: true }),
  ).toBeDisabled();
  await page.goto("/detail?kind=vendor&id=v2");
  await page
    .getByRole("button", { name: "Add Cold Coffee", exact: true })
    .click();
  await page
    .getByRole("button", { name: "View cart · 3 items · ₹140", exact: true })
    .click();
  const coffee = page.getByTestId("cart-shop-v2");
  const noodles = page.getByTestId("cart-shop-v1");
  await expect(coffee.getByText("Cold Coffee", { exact: true })).toBeVisible();
  await expect(
    noodles.getByText("Classic Maggi", { exact: true }),
  ).toBeVisible();
  await expect(coffee.getByText("₹60", { exact: true }).last()).toBeVisible();
  await expect(noodles.getByText("₹80", { exact: true }).last()).toBeVisible();
  await expect(page.getByText("₹140", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("₹140", { exact: true })).toBeVisible();
  await noodles
    .getByRole("button", { name: "Remove one Classic Maggi" })
    .click();
  await expect(page.getByText("₹100", { exact: true })).toBeVisible();
  await coffee.getByRole("button", { name: "Remove one Cold Coffee" }).click();
  await expect(coffee).toHaveCount(0);
  await expect(noodles).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Clear cart", exact: true }).click();
  await expect(page.getByText("Your food run starts here.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Your food run starts here.")).toBeVisible();
});

test("day scholar signup skips hostel fields, persists and hides mess until changed back", async ({
  page,
}) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Meet your campus buddy" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("tab", { name: "Day scholar", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Room number" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Make it my campus" }).click();
  await expect(page.getByText("Your classes", { exact: true })).toBeVisible();
  await expect(page.getByText(/Today’s mess|Tomorrow’s mess/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Your classes", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Full menu", exact: true }),
  ).toHaveCount(0);
  await page.goto("/food?tab=Mess%20menu");
  await expect(
    page.getByText("Add favourites from different shops to one cart."),
  ).toBeVisible();
  await expect(page.getByText("Mess menu", { exact: true })).toHaveCount(0);
  await page.goto("/detail?kind=profile");
  await expect(
    page.getByRole("tab", { name: "Day scholar", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByText("Your demo profile is saved.")).toBeVisible();
  await page.getByRole("tab", { name: "Hosteler", exact: true }).click();
  await page.getByRole("textbox", { name: "Hostel block" }).fill("Block 2");
  await page.getByRole("textbox", { name: "Room number" }).fill("204");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await page.goto("/food");
  await expect(
    page.getByRole("tab", { name: "Mess menu", exact: true }),
  ).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(/Today’s mess|Tomorrow’s mess/)).toBeVisible();
});

test("attendance logs once and persists, composing supports replies", async ({
  page,
}) => {
  await page.goto("/study?tab=Attendance");
  await page
    .getByRole("button", { name: "Present today", exact: true })
    .first()
    .click();
  await expect(page.getByText("23 attended / 27 classes")).toBeVisible();
  await page
    .getByRole("button", { name: "Present · logged", exact: true })
    .click();
  await expect(page.getByText("23 attended / 27 classes")).toBeVisible();
  await page.reload();
  await expect(page.getByText("23 attended / 27 classes")).toBeVisible();
  await page.goto("/detail?kind=compose");
  await page
    .getByRole("textbox", { name: "Give it a title" })
    .fill("Anyone up for a study group?");
  await page
    .getByRole("textbox", { name: "The little details" })
    .fill("Library at five. Bring your DSA questions.");
  await page.getByRole("button", { name: "Post to the community" }).click();
  await expect(
    page.getByText("Anyone up for a study group?", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Your reply" })
    .fill("See you there!");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(page.getByText("See you there!", { exact: true })).toBeVisible();
});

test("mobile navigation, trip toggle, directory search, and no horizontal page overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("tab", { name: "Food", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Campus", exact: true }).click();
  await page.getByRole("tab", { name: "Cab share", exact: true }).click();
  await page.getByRole("button", { name: "View trip" }).first().click();
  await page.getByRole("button", { name: "I’m heading that way" }).click();
  await expect(page.getByText("1 seats left of 4")).toBeVisible();
  await page.getByRole("button", { name: "Leave this trip" }).click();
  await expect(page.getByText("2 seats left of 4")).toBeVisible();
  await page.goto("/detail?kind=faculty");
  await page
    .getByRole("textbox", { name: "Search faculty name or cabin" })
    .fill("Vinod");
  await expect(page.getByText("Dr. Vinod Bhatt")).toBeVisible();
  await expect(page.getByText("Cabin G-02")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});

test("onboarding validates campus details and completes a local profile", async ({
  page,
}) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Meet your campus buddy" }).click();
  await expect(
    page.getByRole("textbox", { name: "University email" }),
  ).toHaveValue("demo.22bce10045@vitbhopal.ac.in");
  await page.getByRole("textbox", { name: "Full name" }).fill("");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText(/Add your name, a @vitbhopal/)).toBeVisible();
  await page.getByRole("textbox", { name: "Full name" }).fill("Test Student");
  await page
    .getByRole("textbox", { name: "University email" })
    .fill("test@vitbhopal.ac.in");
  await page
    .getByRole("textbox", { name: "Registration number" })
    .fill("23BCE12345");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Demo verification code" })
    .fill("123456");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("textbox", { name: "Room number" }).fill("204");
  await page.getByRole("button", { name: "Make it my campus" }).click();
  await expect(
    page.getByText(/(Morning|Afternoon|Evening), Test/),
  ).toBeVisible();
});

test("marketplace listing validates price, persists, and can be marked sold", async ({
  page,
}) => {
  await page.goto("/campus?tab=Marketplace");
  await page.getByRole("button", { name: "List something" }).click();
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("A well-loved DSA textbook");
  await page
    .getByRole("textbox", { name: "Details", exact: true })
    .fill("Clean pages, campus pickup.");
  await page.getByRole("textbox", { name: "Price in rupees" }).fill("-20");
  await page.getByRole("button", { name: "Publish demo listing" }).click();
  await expect(page.getByText(/Enter a price from/)).toBeVisible();
  await page.getByRole("textbox", { name: "Price in rupees" }).fill("650.05");
  await page.getByRole("button", { name: "Publish demo listing" }).click();
  await expect(
    page.getByText("₹650.05", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("A well-loved DSA textbook")).toBeVisible();
  await page.getByRole("button", { name: "Mark as sold", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Marked as sold" }),
  ).toBeDisabled();
  await page.goto("/campus?tab=Marketplace");
  await expect(page.getByText("A well-loved DSA textbook")).toHaveCount(0);
});

test("trip creation checks future departure and supports owner cancellation", async ({
  page,
}) => {
  await page.goto("/campus?tab=Cab%20share");
  await page.getByRole("button", { name: "Offer a ride share" }).click();
  await page
    .getByRole("textbox", { name: "Destination", exact: true })
    .fill("Bhopal Junction");
  await page
    .getByRole("textbox", { name: "Details", exact: true })
    .fill("One suitcase each; split the actual fare.");
  await page
    .getByRole("textbox", { name: "Departure date (YYYY-MM-DD)", exact: true })
    .fill("2020-01-01");
  await page
    .getByRole("textbox", {
      name: "Departure time (HH:MM, India time)",
      exact: true,
    })
    .fill("06:30");
  await page.getByRole("button", { name: "Create demo trip" }).click();
  await expect(
    page.getByText(/Add a meeting point, a future date/),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Departure date (YYYY-MM-DD)", exact: true })
    .fill(new Date(Date.now() + 172800000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Create demo trip" }).click();
  await expect(page.getByText("3 seats left of 4")).toBeVisible();
  await page.getByRole("button", { name: "Cancel my trip" }).click();
  await expect(
    page.getByRole("button", { name: "Trip cancelled" }),
  ).toBeDisabled();
});

test("lost item report can be posted and resolved on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/detail?kind=lost");
  await page.getByRole("button", { name: "Report an item" }).click();
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Purple notebook");
  await page
    .getByRole("textbox", { name: "Details", exact: true })
    .fill("Graph paper with my initials on the cover.");
  await page
    .getByRole("textbox", { name: "Last seen / found at", exact: true })
    .fill("Library entrance");
  await page.getByRole("button", { name: "Post item report" }).click();
  await expect(
    page.getByText("Purple notebook").filter({ visible: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Purple notebook").filter({ visible: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mark as resolved" }).click();
  await expect(
    page.getByText("Purple notebook").filter({ visible: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
