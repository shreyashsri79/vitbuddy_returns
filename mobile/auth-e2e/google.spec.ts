import { expect, Page, test } from "@playwright/test";
import type { CampusProfile } from "../src/auth/types";
const user = {
  id: "00000000-0000-4000-8000-000000000123",
  full_name: "Asha Verma",
  email: "asha.26bce12345@vitbhopal.ac.in",
  reg_no: "26BCE12345",
  avatar_url: "https://lh3.googleusercontent.com/test-avatar",
  roles: ["student"],
  status: "active",
};
const campus: CampusProfile = {
  branch: "Computer Science",
  school: "SCOPE",
  hostel_block: "Block 2",
  room_no: "402",
  semester_index: 3,
  mess_type: "veg",
  mess_caterer: null,
};
async function mockGoogle(
  page: Page,
  initial: CampusProfile | null = null,
  blockPopup = false,
) {
  const state = {
    profile: initial,
    rejected: false,
    revoked: false,
    registrationRequired: false,
    networkFailed: false,
    logoutFailed: false,
    exchanges: 0,
    registrations: [] as (string | undefined)[],
  };
  await page.route("https://lh3.googleusercontent.com/test-avatar", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#345e4e"/></svg>',
    }),
  );
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `let callback;window.google={accounts:{id:{initialize(o){callback=o.callback},renderButton(el,o){el.replaceChildren();const button=document.createElement('button');button.textContent='Continue with Google';button.style.cssText='height:44px;width:'+o.width+'px;border:1px solid #bbb;border-radius:24px;background:white;font:500 14px sans-serif';button.onclick=()=>{o.click_listener?.();if(!${blockPopup})callback({credential:'test-google-token'})};el.append(button)},cancel(){},disableAutoSelect(){}}}};`,
    }),
  );
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const send = (data: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers,
        body: JSON.stringify({ data }),
      });
    const fail = (status: number, code: string, message: string) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ error: { code, message } }),
      });
    if (state.networkFailed)
      return fail(503, "INTERNAL", "Service temporarily unavailable");
    if (path.endsWith("/auth/refresh")) {
      if (state.revoked)
        return fail(401, "UNAUTHENTICATED", "Invalid refresh token");
      if (!(await request.allHeaders()).cookie?.includes("vitbuddy_refresh="))
        return fail(401, "UNAUTHENTICATED", "Sign in to continue");
      return send(
        { tokens: { access_token: "test-access-token", expires_in: 900 } },
        {
          "Set-Cookie":
            "vitbuddy_refresh=test-refresh-token; HttpOnly; SameSite=Lax; Path=/api/v1/auth",
        },
      );
    }
    if (path.endsWith("/auth/google")) {
      state.exchanges++;
      const body = request.postDataJSON();
      expect(body.id_token).toBe("test-google-token");
      expect(body.device.platform).toBe("web");
      state.registrations.push(body.reg_no);
      if (state.rejected)
        return fail(
          403,
          "FORBIDDEN",
          "Use your @vitbhopal.ac.in Google Workspace account.",
        );
      if (state.registrationRequired && !body.reg_no)
        return send({
          requires_registration: true,
          google_profile: {
            full_name: user.full_name,
            email: "asha@vitbhopal.ac.in",
            avatar_url: null,
          },
        });
      return send(
        {
          requires_registration: false,
          user,
          profile: state.profile,
          tokens: { access_token: "test-access-token", expires_in: 900 },
        },
        {
          "Set-Cookie":
            "vitbuddy_refresh=test-refresh-token; HttpOnly; SameSite=Lax; Path=/api/v1/auth",
        },
      );
    }
    if (
      (await request.allHeaders()).authorization !== "Bearer test-access-token"
    )
      return fail(401, "UNAUTHENTICATED", "Sign in to continue");
    if (path.endsWith("/me/profile")) {
      state.profile = request.postDataJSON();
      return send(state.profile);
    }
    if (path.endsWith("/auth/logout")) {
      if (state.logoutFailed)
        return fail(500, "INTERNAL", "Could not sign out. Try again.");
      return send(
        { logged_out: true },
        {
          "Set-Cookie":
            "vitbuddy_refresh=; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=0",
        },
      );
    }
    if (path.endsWith("/me")) return send({ user, profile: state.profile });
    return fail(404, "NOT_FOUND", "Not found");
  });
  return state;
}
async function fillCampus(page: Page) {
  await page.getByLabel("Branch", { exact: true }).fill("Computer Science");
  await page.getByLabel("School", { exact: true }).fill("SCOPE");
  await page.getByLabel("Hostel block", { exact: true }).fill("Block 2");
  await page.getByLabel("Room number", { exact: true }).fill("402");
  await page.getByLabel("Semester", { exact: true }).fill("3");
  await page
    .getByRole("button", { name: "Save campus details", exact: true })
    .click();
}
test("a blocked Google popup explains recovery and keeps sign-in available", async ({
  page,
}) => {
  const state = await mockGoogle(page, null, true);
  await page.goto("/login");
  const button = page.getByRole("button", {
    name: "Continue with Google",
    exact: true,
  });
  await button.click();
  await expect(
    page.getByText(
      "If Google did not open, allow pop-ups for this site and try again.",
    ),
  ).toBeVisible();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(/\/login/);
  expect(state.exchanges).toBe(0);
});

test("Google login imports basic identity and registration, completes profile, restores and signs out", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const state = await mockGoogle(page);
  await page.goto("/study");
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect(page.getByText(user.email, { exact: true })).toBeVisible();
  await expect(page.getByText(user.reg_no, { exact: true })).toBeVisible();
  await expect(
    page.locator('img[src="https://lh3.googleusercontent.com/test-avatar"]'),
  ).toHaveCount(1);
  await expect(
    page.getByLabel("Registration number", { exact: true }),
  ).toHaveCount(0);
  expect(state.registrations).toEqual([undefined]);
  await fillCampus(page);
  await expect(
    page.getByRole("tab", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/, Asha\./)).toBeVisible();
  expect(state.profile?.room_no).toBe("402");
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toMatch(
    /test-access-token|test-refresh-token|test-google-token|asha\.26bce12345/,
  );
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    "vitbuddy_refresh",
  );
  expect(
    (await page.context().cookies()).find((c) => c.name === "vitbuddy_refresh")
      ?.httpOnly,
  ).toBeTruthy();
  await page.reload();
  await expect(page.getByText(/, Asha\./)).toBeVisible();
  await page.getByRole("button", { name: "Open profile", exact: true }).click();
  await expect(page.getByText(user.email, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  await page.goto("/detail?kind=profile");
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("a rejected university account stays signed out and can choose again", async ({
  page,
}) => {
  const state = await mockGoogle(page, campus);
  state.rejected = true;
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBeTruthy();
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect(
    page.getByText("Use your @vitbhopal.ac.in Google Workspace account.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(await page.context().cookies()).toHaveLength(0);
  state.rejected = false;
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: "Today", exact: true }),
  ).toBeVisible();
});
test("missing registration suffix keeps the Google credential in memory until confirmation", async ({
  page,
}) => {
  const state = await mockGoogle(page, campus);
  state.registrationRequired = true;
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await page
    .getByLabel("Registration number", { exact: true })
    .fill("26BCE12345");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "Today", exact: true }),
  ).toBeVisible();
  expect(state.registrations).toEqual([undefined, "26BCE12345"]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("session recovery retains the HttpOnly cookie during a temporary API failure", async ({
  page,
}) => {
  const state = await mockGoogle(page, campus);
  state.networkFailed = true;
  await page.context().addCookies([
    {
      name: "vitbuddy_refresh",
      value: "test-refresh-token",
      domain: "localhost",
      path: "/api/v1/auth",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Retry connection", exact: true }),
  ).toBeVisible();
  state.networkFailed = false;
  await page
    .getByRole("button", { name: "Retry connection", exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: "Today", exact: true }),
  ).toBeVisible();
});
test("failed logout leaves the account available for a safe retry", async ({
  page,
}) => {
  const state = await mockGoogle(page, campus);
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await page.getByRole("button", { name: "Open profile", exact: true }).click();
  state.logoutFailed = true;
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByText("Could not sign out. Try again.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(user.email, { exact: true })).toBeVisible();
  state.logoutFailed = false;
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
});

test("an expired revoked session leaves protected screens instead of retaining a stale identity", async ({
  page,
}) => {
  await page.clock.install();
  const state = await mockGoogle(page, campus);
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await page.getByRole("button", { name: "Open profile", exact: true }).click();
  await page
    .getByRole("button", { name: "Edit campus details", exact: true })
    .click();
  state.revoked = true;
  await page.clock.fastForward(16 * 60 * 1000);
  await page
    .getByRole("button", { name: "Save campus details", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Continue with Google", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(user.email, { exact: true })).toHaveCount(0);
});
