import { type Page, type Request } from "@playwright/test";
import { expect, open, ready, test } from "./fixtures";

const card = (page: Page, title: string) =>
  page.locator(".tracking-card").filter({ has: page.getByText(title, { exact: true }) });
const DEMO_KEY = "trackit-demo-items-v1";

async function addItem(page: Page, fields: { title: string; category: string; author?: string }) {
  await page.getByRole("button", { name: "Add item" }).click();
  const dialog = page.locator(".tracking-modal");
  await dialog.locator('input[name="title"]').fill(fields.title);
  await dialog.locator('select[name="category"]').selectOption(fields.category);
  if (fields.author) await dialog.locator('input[name="author"]').fill(fields.author);
  await dialog.getByRole("button", { name: "Add Item" }).click();
}

test("signed out: the demo list opens, and search, category, status and favourites narrow it", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByText("Local demo mode")).toBeVisible();
  await expect(card(page, "Arcane")).toBeVisible();
  await expect(page.locator(".tracking-card")).toHaveCount(3);
  const totals = page.getByRole("region", { name: "Collection totals" });
  await expect(totals).toContainText("Total Items3");

  await page.getByLabel("Search the constellation").fill("kleppmann");
  await expect(page.locator(".tracking-card")).toHaveCount(1);
  await expect(card(page, "Designing Data-Intensive Applications")).toBeVisible();
  await page.getByLabel("Search the constellation").fill("zzz nothing");
  await expect(page.getByRole("heading", { name: "No items found" })).toBeVisible();
  await expect(page.getByText("Try adjusting your search or filters")).toBeVisible();
  await page.getByLabel("Search the constellation").fill("");

  await page.getByRole("tab", { name: "Movies" }).click();
  await expect(page.locator(".tracking-card")).toHaveCount(1);
  await expect(card(page, "Dune: Part Two")).toBeVisible();
  await page.getByRole("tab", { name: "All" }).click();
  await page.getByLabel("Filter by status").selectOption("COMPLETED");
  await expect(page.locator(".tracking-card")).toHaveCount(1);
  await expect(card(page, "Arcane")).toBeVisible();
  await page.getByLabel("Filter by status").selectOption("all");
  await page.getByRole("button", { name: "Favorites only" }).click();
  await expect(page.locator(".tracking-card")).toHaveCount(2);
  await expect(card(page, "Designing Data-Intensive Applications")).toHaveCount(0);
});

test("signed out: add, set status, rate and favourite an item; it is still there after reload", async ({
  page,
}) => {
  await open(page);
  await addItem(page, { title: "Spirited Away", category: "MOVIE", author: "Miyazaki" });
  await expect(page.getByRole("heading", { name: "Add New Tracking Item" })).toHaveCount(0);
  const item = card(page, "Spirited Away");
  await expect(item).toContainText("By Miyazaki");
  await expect(item).toContainText("Planned");

  await item.getByLabel("Status for Spirited Away").selectOption("COMPLETED");
  await item.getByLabel("Rating for Spirited Away").selectOption("EIGHT");
  await expect(item).toContainText("8/10");
  await item.getByRole("button", { name: "Add Spirited Away to favorites" }).click();
  const totals = page.getByRole("region", { name: "Collection totals" });
  await expect(totals).toContainText("Total Items4");
  await expect(totals).toContainText("Completed2");
  await expect(totals).toContainText("Favorites3");

  await page.reload();
  await ready(page);
  const again = card(page, "Spirited Away");
  await expect(again).toContainText("8/10");
  await expect(again.getByLabel("Status for Spirited Away")).toHaveValue("COMPLETED");
  await expect(
    again.getByRole("button", { name: "Remove Spirited Away from favorites" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("signed out: the form needs a title and a category, and Cancel adds nothing", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Add item" }).click();
  const dialog = page.locator(".tracking-modal");
  await dialog.getByRole("button", { name: "Add Item" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[name="title"]')).toHaveJSProperty(
    "validity.valueMissing",
    true,
  );
  await dialog.locator('input[name="title"]').fill("Half done");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".tracking-card")).toHaveCount(3);
});

test("signed out: damaged saved data falls back to the demo list", async ({ page }) => {
  await page.addInitScript((key) => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(key, "{broken");
    }
  }, DEMO_KEY);
  await open(page);
  await expect(page.locator(".tracking-card")).toHaveCount(3);
  await addItem(page, { title: "After the damage", category: "BOOK" });
  await expect(card(page, "After the damage")).toBeVisible();
});

type Row = {
  id: string;
  title: string;
  category: string;
  userTrackings: { status: string; rating: string | null; isFavorite: boolean }[];
} & Record<string, unknown>;

/** A signed-in visitor: the session and the tracking API are stubbed, so nothing reaches a real service. */
async function signedIn(page: Page, rows: Row[], seen: { method: string; body: unknown }[]) {
  await page.route("**/api/auth/session*", (route) =>
    route.fulfill({
      json: {
        user: { id: "user-1", name: "Test User", email: "test@example.com" },
        expires: new Date(Date.now() + 86_400_000).toISOString(),
      },
    }),
  );
  await page.route("**/api/tracking", async (route) => {
    const request: Request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: rows });
    const body = request.postDataJSON();
    seen.push({ method: request.method(), body });
    if (request.method() === "POST") {
      rows.unshift({
        id: `row-${rows.length + 1}`,
        description: null,
        imageUrl: null,
        externalUrl: null,
        author: body.author ?? null,
        year: null,
        genres: [],
        totalEpisodes: null,
        totalChapters: null,
        totalBooks: null,
        _count: { userTrackings: 1 },
        title: body.title,
        category: body.category,
        userTrackings: [{ status: "PLAN_TO_WATCH", rating: null, isFavorite: false }],
      });
    } else if (request.method() === "PUT") {
      const row = rows.find((entry) => entry.id === body.itemId);
      if (row && body.status) row.userTrackings[0].status = body.status;
      if (row && "isFavorite" in body) row.userTrackings[0].isFavorite = body.isFavorite;
    }
    return route.fulfill({ status: 200, json: {} });
  });
}

const row = (id: string, title: string, category: string, status = "WATCHING"): Row => ({
  id,
  title,
  category,
  description: null,
  imageUrl: null,
  externalUrl: null,
  author: null,
  year: null,
  genres: [],
  totalEpisodes: null,
  totalChapters: null,
  totalBooks: null,
  userTrackings: [{ status, rating: null, isFavorite: false }],
  _count: { userTrackings: 1 },
});

test("signed in (stubbed): the saved list loads, changes go to the API, and never to demo storage", async ({
  page,
}) => {
  const rows = [row("r1", "Berserk", "MANGA")];
  const seen: { method: string; body: unknown }[] = [];
  await signedIn(page, rows, seen);
  await open(page);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByText("Local demo mode")).toHaveCount(0);
  await expect(page.locator(".tracking-card")).toHaveCount(1);

  await addItem(page, { title: "Vagabond", category: "MANGA", author: "Inoue" });
  await expect(card(page, "Vagabond")).toBeVisible();
  await card(page, "Berserk").getByLabel("Status for Berserk").selectOption("COMPLETED");
  await card(page, "Berserk").getByRole("button", { name: "Add Berserk to favorites" }).click();
  await expect(
    card(page, "Berserk").getByRole("button", { name: "Remove Berserk from favorites" }),
  ).toBeVisible();
  expect(seen.map((call) => call.method)).toEqual(["POST", "PUT", "PUT"]);
  expect(seen[0].body).toMatchObject({ title: "Vagabond", category: "MANGA", userId: "user-1" });
  expect(seen[1].body).toMatchObject({ itemId: "r1", status: "COMPLETED", userId: "user-1" });
  expect(await page.evaluate((key) => localStorage.getItem(key), DEMO_KEY)).toBeNull();
});

test("signed in (stubbed): a failed save and a failed load are said, and the list is kept", async ({
  browser,
  baseURL,
}) => {
  // This page is made by hand: the app logs these failures as console errors on purpose, which the shared fixture would flag.
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const rows = [row("r1", "Berserk", "MANGA")];
  await signedIn(page, rows, []);
  let fail = false;
  await page.route("**/api/tracking", (route) => {
    const method = route.request().method();
    if (fail) return route.fulfill({ status: 503, json: { error: "down" } });
    if (method === "GET") return route.fallback();
    return route.fallback();
  });
  await open(page);
  await expect(card(page, "Berserk")).toBeVisible();
  fail = true;
  await addItem(page, { title: "Lost", category: "BOOK" });
  await expect(
    page.getByText("That change could not be saved. Your saved list was not changed."),
  ).toBeVisible();
  await expect(card(page, "Lost")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Add New Tracking Item" })).toBeVisible();
  await expect(card(page, "Berserk")).toBeVisible();

  await page.reload();
  await ready(page);
  await expect(page.getByText("Sync problem")).toBeVisible();
  await expect(
    page.getByText("Your saved list could not be loaded. Try again in a moment."),
  ).toBeVisible();
  await expect(page.getByText("Local demo mode")).toHaveCount(0);
  await expect(page.locator(".tracking-card")).toHaveCount(0);
  await context.close();
});

test("the sign-in button leads to the sign-in page, and the API refuses a visitor without a session", async ({
  page,
  request,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/api\/auth\/signin/);
  await expect(page.getByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
  const read = await request.get("/api/tracking");
  expect(read.status()).toBe(401);
  const write = await request.post("/api/tracking", { data: { title: "x", category: "BOOK" } });
  expect(write.status()).toBe(401);
  const method = await request.fetch("/api/tracking", { method: "OPTIONS" });
  expect(method.status()).toBe(405);
});

test("health, headers and a real 404 page", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(await health.json()).toMatchObject({ status: "ok" });
  const home = await request.get("/");
  expect(home.headers()).toMatchObject({
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
  });
  expect(home.headers()["content-security-policy"]).toBe(
    "frame-ancestors 'self' https://bookchaowalit.com https://*.bookchaowalit.com",
  );
  const missing = await request.get("/no-such-page");
  expect(missing.status()).toBe(404);
});
