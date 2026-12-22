/**
 * README §10 — the required end-to-end business workflow, steps 1 to 20,
 * plus dashboard checks against the same persisted records.
 *
 * Runs against the LOCAL Supabase stack only (see e2e/env.ts).
 * Printing on paper can't be automated: the test checks that the printable
 * PDF opens; printing it is in the manual checklist (docs/DEPLOYMENT.md).
 */
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

import { e2eEnv } from "./env";
import {
  expectPdf,
  expectToast,
  idFromUrl,
  mainText,
  openReceipt,
  recordPayment,
  settled,
  signInAndSetUp,
  testUsers,
  watchErrors,
} from "./helpers";

test.describe.configure({ mode: "serial" });

const lagosDate = (offsetDays = 0) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};
const YEAR = lagosDate().slice(0, 4);

let page: Page;
let errors: string[];
const ids: Record<string, string> = {};
const receiptPdfs: string[] = [];

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  errors = watchErrors(page);
});

test.afterAll(async () => {
  await page.close();
});

test("1. Sign in as the owner", async () => {
  await signInAndSetUp(page, testUsers().owner, "Ade Couture (E2E)");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  // A brand-new business starts empty
  await expect(page.getByRole("link", { name: /^Customers 0/ })).toBeVisible();
});

test("2. Create a customer", async () => {
  await page.goto("/customers/new");
  await page.locator("#fullName").fill("Adebayo Ogunleye");
  await page.locator("input[name=gender][value=male]").check();
  await page.locator("#phone").fill("0803 123 4567");
  await page.getByRole("button", { name: "Add customer" }).click();
  await page.waitForURL(/\/customers\/[0-9a-f-]{36}/);
  ids.customer = idFromUrl(page.url(), "customers");
  await expectToast(page, "Customer added.");
});

test("4. Set up garments: a custom field and a new trouser style", async () => {
  await page.goto("/settings/measurements");
  // Default garments are ready to use
  await expect(page.getByRole("heading", { name: "Shirt / top" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trousers" })).toBeVisible();

  await page.locator("#add-field-other").fill("Agbada length");
  await page.locator("form").filter({ has: page.locator("#add-field-other") }).getByRole("button", { name: "Add field" }).click();
  await expectToast(page, '"Agbada length" added.');

  await page.getByLabel("New style for Trousers").fill("Slim fit");
  await page.getByLabel("New style for Trousers").press("Enter");
  await expectToast(page, '"Slim fit" added.');
  await expect(page.getByRole("button", { name: /^Slim fit/ })).toBeVisible();
});

test("3-4. Add a measurement profile with the custom field", async () => {
  await page.goto(`/customers/${ids.customer}/measurements/new`);
  const shirt = page.getByRole("group", { name: "Shirt / top" });
  const trousers = page.getByRole("group", { name: "Trousers" });
  await shirt.getByLabel("Chest", { exact: true }).fill("102.5");
  await shirt.getByLabel("Sleeve length Long sleeve", { exact: true }).fill("62.5");
  await shirt.getByLabel("Sleeve length Short sleeve", { exact: true }).fill("25");
  await trousers.getByLabel("Waist", { exact: true }).fill("86");
  await trousers.getByLabel("Trouser length Bootcut", { exact: true }).fill("101.5");
  await trousers.getByLabel("Trouser length Slim fit", { exact: true }).fill("99");
  await page.getByRole("group", { name: "Other" }).getByLabel("Agbada length", { exact: true }).fill("150");
  await expect(page.getByText("3 filled")).toHaveCount(2); // Shirt / top and Trousers
  await expect(page.getByText("1 filled")).toBeVisible(); // Other
  await page.getByRole("button", { name: "Save measurements" }).click();
  await page.waitForURL(new RegExp(`/customers/${ids.customer}`));
  await expectToast(page, "Measurements saved.");
});

test("Measurements page shows the latest set and filters", async () => {
  await page.goto("/measurements");
  const row = page.locator("main tbody tr").filter({ hasText: "Adebayo Ogunleye" });
  await expect(row).toContainText("Chest");
  await expect(row).toContainText("102.5");
  await expect(row).toContainText("1 set");

  await page.goto("/measurements?filter=not_measured");
  await expect(page.locator("main")).not.toContainText("Adebayo Ogunleye");
  await page.goto("/measurements?filter=measured&q=0803");
  await expect(page.locator("main tbody tr").filter({ hasText: "Adebayo Ogunleye" })).toBeVisible();

  // Dashboard quick action leads here
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Take measurements" }).click();
  await page.waitForURL(/\/measurements$/);
});

test("5-6. Create an order with several items, linked to the measurements", async () => {
  await page.goto(`/orders/new?customer=${ids.customer}`);
  await expect(page.locator("#measurementProfileId")).not.toHaveValue(""); // latest set preselected
  await page.locator("#items-0-category").fill("Agbada");
  await page.locator("#items-0-description").fill("Cream lace");
  await page.locator("#items-0-quantity").fill("2");
  await page.locator("#items-0-unitPrice").fill("35000");
  await page.getByRole("button", { name: "Add another item" }).click();
  // Picking a style fills an empty clothing type from the garment
  await page.locator("#items-1-styleId").selectOption({ label: "Bootcut" });
  await expect(page.locator("#items-1-category")).toHaveValue("Trousers");
  await page.locator("#items-1-unitPrice").fill("30000");
  await page.locator("#expectedDeliveryDate").fill(lagosDate(5));
  await page.getByRole("button", { name: "Create order" }).click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}/);
  ids.order = idFromUrl(page.url(), "orders");
  await expectToast(page, "Order created with a draft invoice.");

  const text = await mainText(page);
  expect(text).toMatch(new RegExp(`ORD-${YEAR}-0001`));
  expect(text).toContain("₦100,000.00");
  const used = page.locator("[data-slot=card]").filter({ hasText: "Measurements used" });
  await expect(used).toContainText("102.5");
  await expect(used).toContainText("Agbada length");

  // The trousers item shows its style and only the Bootcut length
  await expect(page.locator("main tbody")).toContainText("Style: Bootcut");
  const bootcut = used.getByRole("region", { name: "Trousers, Bootcut" });
  await expect(bootcut).toContainText("Trouser length");
  await expect(bootcut).toContainText("101.5");
  await expect(bootcut).not.toContainText("99.0");
  await expect(bootcut).not.toContainText("Chest");
});

test("Dashboard shows the new order as active and due this week", async () => {
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /^Customers 1/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Total orders 1/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Active orders 1/ })).toBeVisible();
  const deliveries = page.locator("[data-slot=card]").filter({ hasText: "Upcoming deliveries" });
  await expect(deliveries).toContainText(`ORD-${YEAR}-0001`);
  await expect(deliveries).toContainText("In 5 days");
});

test("7. Generate an invoice from the order", async () => {
  await page.goto(`/orders/${ids.order}`);
  // The order already has its draft invoice
  await expect(page.getByRole("link", { name: "Draft invoice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create invoice" })).toHaveCount(0);
  // It can be issued from here, or opened first
  await expect(page.getByRole("region", { name: "Order progress" })).toContainText("Next: Issue the invoice");
  await expect(page.getByRole("button", { name: "Issue invoice" })).toBeVisible();
  await page.getByRole("link", { name: "Draft invoice" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  ids.invoice = idFromUrl(page.url(), "invoices");
  await expect(page.locator("main")).toContainText("Editing the order updates its items.");
  await page.goto(`/invoices/${ids.invoice}/edit`);
  await expect(page.locator("#items-0-description")).toHaveValue("Agbada – Cream lace");
  await expect(page.locator("#items-1-description")).toHaveValue("Trousers (Bootcut)");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(new RegExp(`/invoices/${ids.invoice}(\\?|$)`));

  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Issue invoice" }).click();
  await expectToast(page, /issued\./);
  await page.reload();
  const text = await mainText(page);
  expect(text).toMatch(new RegExp(`INV-${YEAR}-0001`));
  expect(text).toContain("Unpaid");
  expect(text).toContain("₦100,000.00");
});

test("8-10. Record a ₦40,000 bank-transfer deposit; receipt and balance", async () => {
  await recordPayment(page, { amount: "40000", method: "bank_transfer", reference: "TRF-E2E-1" });
  await openReceipt(page);
  const receipt = await mainText(page);
  expect(receipt).toMatch(new RegExp(`Receipt RCT-${YEAR}-0001`));
  expect(receipt).toContain("₦40,000.00");
  expect(receipt).toContain("₦60,000.00"); // balance after
  await settled(page);
  receiptPdfs.push(/\/receipts\/[0-9a-f-]{36}\/pdf/.exec(await page.content())![0]);

  await page.goto(`/invoices/${ids.invoice}`);
  const invoice = await mainText(page);
  expect(invoice).toContain("Partially Paid");
  expect(invoice).toContain("₦40,000.00");
  expect(invoice).toContain("₦60,000.00");
});

test("Dashboard and 'Record payment' list reflect the balance owed", async () => {
  await page.goto("/dashboard");
  const owed = page.locator("[data-slot=card]").filter({ hasText: "Outstanding payments" });
  await expect(owed).toContainText("₦60,000.00");
  await expect(owed).toContainText("across 1 invoice");

  await page.getByRole("link", { name: "Record payment" }).click();
  await page.waitForURL(/\/invoices\?status=outstanding/);
  await expect(page.locator("main table")).toContainText(`INV-${YEAR}-0001`);
});

test("11-13. Record ₦30,000 cash; second receipt; ₦70,000 paid", async () => {
  await page.goto(`/invoices/${ids.invoice}`);
  await recordPayment(page, { amount: "30000", method: "cash" });
  await openReceipt(page);
  const receipt = await mainText(page);
  expect(receipt).toMatch(new RegExp(`Receipt RCT-${YEAR}-0002`));
  expect(receipt).toContain("₦30,000.00");
  await settled(page);
  receiptPdfs.push(/\/receipts\/[0-9a-f-]{36}\/pdf/.exec(await page.content())![0]);

  await page.goto(`/invoices/${ids.invoice}`);
  const invoice = await mainText(page);
  expect(invoice).toContain("₦70,000.00");
  expect(invoice).toContain("₦30,000.00");
});

test("Overpayment is rejected", async () => {
  await page.getByRole("button", { name: "Record payment" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.locator("#amount").fill("30000.01");
  await dialog.locator("#method").selectOption("cash");
  await dialog.locator("button[type=submit]").click();
  await expect(dialog.getByRole("alert")).toContainText("more than the balance");
  await page.keyboard.press("Escape");
});

test("14-15. Final payment: invoice Paid, balance zero", async () => {
  await page.goto(`/invoices/${ids.invoice}`);
  await recordPayment(page, { amount: "30000", method: "pos", reference: "POS-E2E-3" });
  await openReceipt(page);
  await settled(page);
  receiptPdfs.push(/\/receipts\/[0-9a-f-]{36}\/pdf/.exec(await page.content())![0]);

  await page.goto(`/invoices/${ids.invoice}`);
  const invoice = await mainText(page);
  expect(invoice).toMatch(/\bPaid\b/);
  expect(invoice).toContain("₦0.00");
  await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
});

test("16. Download and print the invoice and receipts (PDFs)", async () => {
  await page.goto(`/invoices/${ids.invoice}`);
  await expect(page.getByRole("link", { name: "View / print" })).toBeVisible();
  await expectPdf(page, `/invoices/${ids.invoice}/pdf`);
  await expectPdf(page, `/invoices/${ids.invoice}/pdf`, { download: true });
  expect(receiptPdfs).toHaveLength(3);
  for (const url of receiptPdfs) {
    await expectPdf(page, url);
    await expectPdf(page, url, { download: true });
  }
});

test("17. Update measurements; the order keeps its original set", async () => {
  await page.goto(`/customers/${ids.customer}/measurements/new`);
  await page.getByRole("button", { name: /Start from/ }).click();
  const chest = page.getByRole("group", { name: "Shirt / top" }).getByLabel("Chest", { exact: true });
  await expect(chest).toHaveValue("102.5");
  await expect(page.getByLabel("Trouser length Bootcut", { exact: true })).toHaveValue("101.5");
  await chest.fill("104");
  await page.getByRole("button", { name: "Save measurements" }).click();
  await page.waitForURL(new RegExp(`/customers/${ids.customer}`));
  await expectToast(page, "Measurements saved.");

  await page.goto(`/orders/${ids.order}`);
  const used = page.locator("[data-slot=card]").filter({ hasText: "Measurements used" });
  await expect(used).toContainText("102.5");
  await expect(used).not.toContainText("104");

  // The Measurements page now shows the newer set
  await page.goto("/measurements");
  const row = page.locator("main tbody tr").filter({ hasText: "Adebayo Ogunleye" });
  await expect(row).toContainText("104");
  await expect(row).toContainText("2 sets");
});

test("18. Mark the order Completed, then Delivered", async () => {
  await page.goto(`/orders/${ids.order}`);
  await page.getByRole("button", { name: "Start work" }).click();
  await expectToast(page, "Order marked as In Progress.");
  await page.getByRole("button", { name: "Mark completed" }).click();
  await expectToast(page, "Order marked as Completed.");
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Mark delivered" }).click();
  await expectToast(page, "Order marked as Delivered.");
});

test("19. Customer profile shows the order and financial history", async () => {
  await page.goto(`/customers/${ids.customer}`);
  const text = await mainText(page);
  expect(text).toContain("Outstanding: ₦0.00");
  expect(text).toMatch(new RegExp(`ORD-${YEAR}-0001`));
  expect(text).toMatch(new RegExp(`INV-${YEAR}-0001`));
  expect(text.match(new RegExp(`PAY-${YEAR}-\\d{4}`, "g")) ?? []).toHaveLength(3);
  expect(text).toContain("Delivered");
});

test("Dashboard reflects the finished workflow", async () => {
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: /^Total orders 1 1 delivered/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Active orders 0/ })).toBeVisible();
  const owed = page.locator("[data-slot=card]").filter({ hasText: "Outstanding payments" });
  await expect(owed).toContainText("₦0.00");
  await expect(owed).toContainText("Every issued invoice is fully paid.");
  const activity = page.locator("[data-slot=card]").filter({ hasText: "Recent activity" });
  await expect(activity).toContainText(`PAY-${YEAR}-0003`);
});

test("20. Another owner cannot see or change this owner's data", async ({ browser }) => {
  const other = await browser.newPage();
  const otherErrors = watchErrors(other);
  await signInAndSetUp(other, testUsers().other, "Other Shop (E2E)");

  // Pages: every record looks like it doesn't exist
  for (const path of [
    `/customers/${ids.customer}`,
    `/orders/${ids.order}`,
    `/invoices/${ids.invoice}`,
    `/invoices/${ids.invoice}/edit`,
  ]) {
    await other.goto(path);
    await expect(other.getByRole("heading", { name: "Not found" }), path).toBeVisible();
  }
  for (const url of [`/invoices/${ids.invoice}/pdf`, ...receiptPdfs]) {
    expect((await other.request.get(url)).status(), url).toBe(404);
  }

  // Their dashboard and lists contain nothing of owner A's
  await other.goto("/dashboard");
  await expect(other.getByRole("link", { name: /^Customers 0/ })).toBeVisible();
  await other.goto("/invoices");
  await expect(other.locator("main")).not.toContainText(`INV-${YEAR}-0001`);
  await other.goto("/measurements");
  await expect(other.locator("main")).not.toContainText("Adebayo Ogunleye");

  // Direct API access with their own session (the browser key + their login)
  const { url, publishableKey } = e2eEnv();
  const api = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInError } = await api.auth.signInWithPassword(testUsers().other);
  expect(signInError).toBeNull();
  for (const [table, id] of [
    ["customers", ids.customer],
    ["orders", ids.order],
    ["invoices", ids.invoice],
  ] as const) {
    const { data } = await api.from(table).select("id").eq("id", id);
    expect(data ?? [], `${table} read`).toHaveLength(0);
  }
  const { data: payments } = await api.from("payments").select("id").eq("invoice_id", ids.invoice);
  expect(payments ?? []).toHaveLength(0);
  const { error: payError } = await api.rpc("record_payment", {
    p_invoice_id: ids.invoice,
    p_amount: "1000",
    p_method: "cash",
    p_paid_at: new Date().toISOString(),
    p_transaction_reference: null,
    p_notes: null,
  });
  expect(payError, "paying another owner's invoice must fail").not.toBeNull();
  const { data: renamed } = await api.from("customers").update({ full_name: "Hacked" }).eq("id", ids.customer).select("id");
  expect(renamed ?? []).toHaveLength(0);

  // And owner A's records are untouched
  await page.goto(`/customers/${ids.customer}`);
  await expect(page.getByRole("heading", { name: "Adebayo Ogunleye" })).toBeVisible();

  expect(otherErrors).toEqual([]);
  await other.close();
});

test("No page or console errors during the workflow", async () => {
  expect(errors).toEqual([]);
});

test("Sign out ends the session", async () => {
  await page.goto("/dashboard");
  await page.locator("aside").getByRole("button", { name: testUsers().owner.email }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(/\/sign-in/);
  await page.goto("/invoices");
  await page.waitForURL(/\/sign-in/); // app pages need a session again
});
