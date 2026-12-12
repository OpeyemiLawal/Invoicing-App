/**
 * Accessibility (axe, WCAG 2.1 A/AA) and responsive layout checks across the
 * app's pages, using the records created by 01-workflow.spec.ts.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { settled, signIn, testUsers } from "./helpers";

test.describe.configure({ mode: "serial" });

let page: Page;
const pages: string[] = [];

/** First record link in a list page, e.g. "/customers/<id>". */
async function firstRecord(p: Page, list: string, pattern: RegExp) {
  await p.goto(list);
  await settled(p);
  const href = await p.locator("main a").evaluateAll(
    (links, source) => links.map((a) => a.getAttribute("href")).find((h) => h && new RegExp(source).test(h)) ?? null,
    pattern.source,
  );
  expect(href, `a record link on ${list}`).not.toBeNull();
  return href!;
}

test.beforeAll(async ({ browser }) => {
  // axe needs a page from an explicit browser context
  page = await (await browser.newContext()).newPage();
  await signIn(page, testUsers().owner);
  const customer = await firstRecord(page, "/customers", /^\/customers\/[0-9a-f-]{36}$/);
  const order = await firstRecord(page, "/orders", /^\/orders\/[0-9a-f-]{36}$/);
  const invoice = await firstRecord(page, "/invoices", /^\/invoices\/[0-9a-f-]{36}$/);
  const payment = await firstRecord(page, "/payments", /^\/payments\/[0-9a-f-]{36}$/);
  pages.push(
    "/dashboard",
    "/customers",
    "/customers/new",
    customer,
    `${customer}/edit`,
    `${customer}/measurements/new`,
    "/measurements",
    "/measurements?filter=not_measured",
    "/orders",
    "/orders/new",
    order,
    "/invoices",
    "/invoices?status=outstanding",
    "/invoices/new",
    invoice,
    "/payments",
    payment,
    "/settings",
    "/settings/measurements",
  );
});

test.afterAll(async () => {
  await page.context().close();
});

test("No serious or critical accessibility violations (WCAG 2.1 AA)", async () => {
  const problems: string[] = [];
  for (const path of pages) {
    await page.goto(path);
    await settled(page);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .exclude("nextjs-portal") // Next.js dev tools badge (development only)
      .analyze();
    for (const v of result.violations) {
      if (v.impact === "serious" || v.impact === "critical") {
        problems.push(`${path}: ${v.id} (${v.impact}) – ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`);
      }
    }
  }
  expect(problems).toEqual([]);
});

test("Sign-in page is accessible", async ({ browser }) => {
  const anonContext = await browser.newContext();
  const anon = await anonContext.newPage();
  await anon.goto("/sign-in");
  const result = await new AxeBuilder({ page: anon }).withTags(["wcag2a", "wcag2aa"]).exclude("nextjs-portal").analyze();
  expect(result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await anonContext.close();
});

for (const [label, width, height] of [
  ["phone", 375, 812],
  ["tablet", 768, 1024],
  ["desktop", 1280, 900],
] as const) {
  test(`No sideways scrolling on ${label} (${width}px)`, async () => {
    await page.setViewportSize({ width, height });
    const overflowing: string[] = [];
    for (const path of pages) {
      await page.goto(path);
      await settled(page);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      if (scrollWidth > width) overflowing.push(`${path} (${scrollWidth}px)`);
    }
    expect(overflowing).toEqual([]);
  });
}

test("Keyboard: skip link, then the main navigation", async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/dashboard");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
});

test("Mobile menu opens, navigates and closes with the keyboard", async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("dialog");
  await expect(menu.getByRole("link", { name: "Invoices" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Payments" }).click();
  await page.waitForURL(/\/payments$/);
  await expect(page.getByRole("dialog")).toBeHidden();
});
