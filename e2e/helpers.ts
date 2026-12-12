import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

import type { TestUser } from "./global-setup";

export function testUsers(): { owner: TestUser; other: TestUser } {
  return JSON.parse(readFileSync("e2e/.auth/users.json", "utf8"));
}

/** Records page errors and console errors so a test can assert none happened. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 300)}`);
  });
  return errors;
}

export async function signIn(page: Page, user: TestUser) {
  await page.goto("/sign-in");
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill(user.password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
}

/** First sign-in of a new owner: create the business. */
export async function signInAndSetUp(page: Page, user: TestUser, businessName: string) {
  await signIn(page, user);
  // /setup asks for a business name, or sends owners who have one to the dashboard
  await page.goto("/setup");
  const name = page.locator("#businessName");
  const dashboard = page.getByRole("heading", { name: "Dashboard" });
  await expect(name.or(dashboard)).toBeVisible();
  if (await name.isVisible()) {
    await name.fill(businessName);
    await page.locator("button[type=submit]").click();
  }
  await page.waitForURL(/\/dashboard$/);
  await expect(dashboard).toBeVisible();
}

export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

export const idFromUrl = (url: string, segment: string) => {
  const m = new RegExp(`/${segment}/([0-9a-f-]{36})`).exec(url);
  if (!m) throw new Error(`No ${segment} id in ${url}`);
  return m[1];
};

/** Waits until the page has finished streaming (no loading skeletons left). */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
}

/** Visible text of <main> once loaded, whitespace-normalised. */
export async function mainText(page: Page) {
  await settled(page);
  return (await page.locator("main").innerText()).replace(/\s+/g, " ");
}

/** Records a payment from an invoice page through the dialog. */
export async function recordPayment(
  page: Page,
  { amount, method, reference = "" }: { amount: string; method: "cash" | "bank_transfer" | "pos"; reference?: string },
) {
  await page.getByRole("button", { name: "Record payment" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.locator("#amount").fill(amount);
  await dialog.locator("#method").selectOption(method);
  if (reference) await dialog.locator("#reference").fill(reference);
  await dialog.locator("button[type=submit]").click();
  await expectToast(page, "Payment recorded");
}

/**
 * Opens the receipt of the payment just recorded: from the dialog's
 * "View receipt" link, or, after a final payment (which closes the dialog as
 * the invoice becomes Paid), from the success toast.
 */
export async function openReceipt(page: Page) {
  const dialogLink = page.getByRole("alertdialog").getByRole("link", { name: "View receipt" });
  const toastButton = page.locator("[data-sonner-toast]").getByRole("button", { name: "View receipt" }).first();
  await expect(dialogLink.or(toastButton).first()).toBeVisible();
  await page.waitForLoadState("networkidle"); // let the invoice page refresh settle
  // The dialog can still close at this moment (final payment): then use the toast.
  try {
    await (await dialogLink.isVisible() ? dialogLink : toastButton).click({ timeout: 3_000 });
  } catch {
    await toastButton.click();
  }
  await page.waitForURL(/\/payments\/[0-9a-f-]{36}/);
}

/** Fetches a PDF route with the page's session and checks it is a real PDF. */
export async function expectPdf(page: Page, url: string, { download = false } = {}) {
  const res = await page.request.get(download ? `${url}?download=1` : url);
  expect(res.status(), `${url} status`).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(res.headers()["content-disposition"]).toContain(download ? "attachment" : "inline");
  const body = await res.body();
  expect(body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(body.length).toBeGreaterThan(2_000);
}
