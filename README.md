# Tailor Business Management System

> A private, responsive business management application for a single tailoring business. It helps the tailor manage customers, measurements, clothing orders, invoices, payments, and receipts from one place.

This README is the product and engineering source of truth for Claude Code. Read it before making changes. Follow the scope, business rules, architecture, and milestone boundaries defined here.

---

## 1. Product overview

We are building a web-based Tailoring Business Management System for **one tailoring business and its owner**.

The tailor uses the application internally. Customers do not create accounts or log in.

The application must work well on:
- Desktop and laptop browsers.
- Tablets.
- Mobile browsers.

An internet connection is required. Offline mode and background synchronization are not part of the initial version.

### Primary goal

Support the tailor's everyday workflow:

1. Register a customer.
2. Save the customer's measurements.
3. Create a clothing order.
4. Generate an invoice for the order.
5. Record one or more payments.
6. Generate a receipt for every recorded payment.
7. Track the order until it is completed and delivered.

This is a business operations tool, not a full accounting platform.

### Explicitly out of scope

Do **not** build these unless the product owner later requests them:
- Financial reports or advanced financial analytics.
- Customer-facing accounts or portals.
- Multi-tenant SaaS functionality for multiple independent tailoring businesses.
- Online payment gateway integration.
- Inventory, fabric or material stock management.
- Expense management.
- Offline-first functionality or sync queues.
- Separate native iOS or Android applications.

The dashboard may show useful operational totals and outstanding payment summaries, but it must not become a financial reporting module.

---

## 2. Users and access model

### Initial user model

- One tailoring business.
- One owner account.
- The owner signs in to access the application.
- All business records belong to that business/owner.
- Customers are records managed by the tailor; they are not application users.

Design the data model so that records are securely scoped to the authenticated owner/business. Do not build a multi-tenant subscription or organization-management system.

If staff accounts are introduced in the future, the architecture should not make that impossible, but staff roles and permissions are not part of the current scope.

---

## 3. Technology stack

Use the following stack unless the existing repository has a sound, documented reason to use an equivalent already-installed technology.

| Area | Technology |
|---|---|
| Framework | Next.js with App Router |
| Language | TypeScript |
| Styling | Tailwind CSS |
| UI components | shadcn/ui |
| Backend | Supabase |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File storage | Supabase Storage |
| Forms | React Hook Form |
| Validation | Zod |
| PDF documents | Choose and consistently use a reliable PDF approach, such as `@react-pdf/renderer`, or a properly tested print-to-PDF implementation |
| Icons | Lucide icons |
| Date/time | Use a consistent date library if needed; store timestamps safely and display in Africa/Lagos time |

### Stack rules

- Supabase is the backend and source of truth for persisted application data.
- Use the current recommended Supabase SSR approach for Next.js server/client authentication.
- Never expose the Supabase service-role key in browser code.
- Keep secrets in environment variables.
- Include an `.env.example` with variable names only.
- Use server-side authorization for protected mutations and reads where appropriate.
- Validate input on the server even when forms also validate on the client.
- Use database migrations committed to the repository.
- Do not rely on manually editing the production database without a migration.
- Do not add unnecessary libraries or duplicate tools that solve the same problem.

---

## 4. Main application modules

### 4.1 Authentication

The owner must be able to:
- Sign in.
- Sign out.
- Recover access using the supported Supabase Auth recovery flow.
- Remain signed in securely across normal navigation and refreshes.

Requirements:
- Protect all application routes.
- Redirect unauthenticated users to the sign-in page.
- Do not expose private business data through public routes.
- Provide clear loading, validation and error states.

The initial application is for one owner account. Do not build customer login or a complex role-management system.

### 4.2 Dashboard

The dashboard is an operational overview, not a financial reports page.

It may display:
- Total customers.
- Total orders.
- Active orders.
- Completed orders.
- Outstanding payments summary.
- Recent orders.
- Recent invoices.
- Upcoming delivery dates.
- Useful quick actions.

Quick actions:
- Add customer.
- Create order.
- Create invoice.
- Record payment.

Avoid charts and financial analytics unless they are genuinely needed for a simple operational overview.

### 4.3 Customer management

The tailor must be able to:
- Create a customer.
- View a customer profile.
- Edit customer details.
- Search customers.
- Filter and paginate customer lists where useful.
- View a customer's measurements.
- View the customer's orders.
- View the customer's invoices and payment history.

Customer fields:
- Full name (required).
- Phone number (required).
- Email (optional).
- Address (optional).
- Notes (optional).
- Created date.
- Updated date.

Do not permanently delete a customer if doing so would break or erase financial or order history. Prefer safe archival/deactivation, or prevent deletion when linked records exist. Explain the chosen behavior in the UI.

### 4.4 Measurement management

Each customer can have multiple dated measurement profiles. Measurements must be reusable when creating clothing orders.

#### Predefined measurement fields

Start with a useful default set, including:

- Chest
- Waist
- Shoulder
- Sleeve length
- Armhole
- Shirt length
- Neck
- Hip
- Thigh
- Trouser length
- Knee
- Ankle

These are defaults, not a limitation. The tailor must be able to create custom measurement fields.

#### Required behavior

- Create a measurement profile for a customer.
- Record values and optional notes.
- Record the measurement date.
- Edit measurements without destroying historical versions.
- View previous measurement profiles.
- Add custom measurement fields.
- Use a saved measurement profile when creating an order.
- Clearly show which measurement profile was used for an order.

Use a consistent unit system. For the initial version, use centimetres (cm) as the default and make the unit visible in the interface. If unit switching is implemented, store the unit with the measurement values/profile.

Do not silently change historical measurements when a template is edited.

### 4.5 Clothing order management

An order represents work the tailor has agreed to make for a customer.

The tailor must be able to:
- Create an order for an existing customer.
- Add one or more clothing items to an order.
- Edit order details.
- View order details.
- Update order status.
- Search and filter orders.
- See upcoming delivery dates.
- See a customer's order history.

#### Order information

- Unique order number.
- Customer.
- Order date.
- Expected delivery date.
- Clothing items.
- Clothing category/type.
- Item description or specifications.
- Quantity.
- Agreed unit price.
- Measurement profile reference, where applicable.
- Special instructions or notes.
- Order status.

#### Order statuses

- Pending
- In Progress
- Completed
- Delivered
- Cancelled

Use clear status labels and appropriate confirmation for consequential changes. A cancelled order must not silently erase associated financial records.

An order may contain multiple clothing items. Store item-level details rather than putting the entire order into one unstructured text field.

### 4.6 Invoice management

The tailor must be able to:
- Generate an invoice from an existing order.
- Create an invoice manually when needed.
- Add one or more invoice line items.
- Preview the invoice.
- Save and retrieve invoices.
- Download the invoice as a PDF.
- Print the invoice.
- Share the invoice using supported device/WhatsApp sharing flows.
- View invoice payment history.

#### Invoice contents

- Business name and logo.
- Business phone, email and address, if configured.
- Unique invoice number.
- Invoice date.
- Due date, if set.
- Customer name and contact information.
- Item/service description.
- Quantity.
- Unit price.
- Line total.
- Subtotal.
- Discount, if applicable.
- Grand total.
- Total amount paid.
- Outstanding balance.
- Payment status.

#### Invoice statuses

- Unpaid
- Partially Paid
- Paid
- Overdue

The status must be derived from the invoice due date and actual recorded payments. Do not let a user manually mark an unpaid invoice as paid without recording a payment.

#### Historical document integrity

An issued invoice is a historical business document. Later edits to a customer's profile, business settings, or order must not silently rewrite an already-issued invoice.

Store the relevant customer and business details as invoice snapshots at issuance time. If invoice correction is supported, use an explicit edit/void/reissue workflow and preserve the audit trail.

### 4.7 Payment management

Supported payment methods:
- Cash
- Bank transfer
- POS

Support:
- Full payment.
- Partial payment/deposit.
- Multiple installments against one invoice.
- Viewing all payments associated with an invoice.
- Viewing a customer's payment history.

Each payment must be a separate persisted transaction record containing:
- Unique payment reference.
- Invoice reference.
- Customer reference.
- Amount.
- Payment method.
- Payment date/time.
- Optional bank/POS transaction reference.
- Optional notes.
- Created timestamp.

#### Example

Invoice total: ₦100,000

- First payment: ₦40,000 by transfer.
- Second payment: ₦30,000 in cash.
- Outstanding balance: ₦30,000.

The application must show:
- Total invoice: ₦100,000.
- Total paid: ₦70,000.
- Balance due: ₦30,000.
- Invoice status: Partially Paid.
- Two individual payment records.
- Two individual receipts.

When the remaining ₦30,000 is paid, the invoice becomes Paid and its balance becomes zero.

#### Financial integrity rules

These are critical:

1. Never treat a manually edited `amount_paid` field as the source of truth.
2. The payment ledger is the source of truth for payments.
3. Calculate paid amount from valid payment records.
4. Calculate outstanding balance from invoice total minus valid payments.
5. Do not accept zero or negative payment amounts.
6. Prevent accidental overpayment. If overpayment handling is not explicitly designed, reject it with a clear validation message.
7. Prevent duplicate payment submissions using an appropriate idempotency strategy.
8. Use a database transaction or atomic database function for recording a payment and creating its corresponding receipt record.
9. Do not delete financial transactions as a normal edit operation. If reversal/correction is needed, use an explicit auditable reversal workflow.
10. Do not trust client-side calculations for persisted financial amounts.
11. Use appropriate numeric precision for NGN amounts; do not use floating-point arithmetic for money.
12. Ensure concurrent payment submissions cannot create an incorrect balance.

### 4.8 Receipt management

Every successfully recorded payment must produce one receipt.

A receipt must correspond to a real, persisted payment. It must not be possible to generate a receipt for an unrecorded payment.

Receipt contents:
- Business name and logo.
- Business contact information.
- Unique receipt number.
- Receipt date.
- Customer name and contact information.
- Payment reference.
- Related invoice number.
- Amount received.
- Payment method.
- Invoice total.
- Total paid to date.
- Remaining balance after this payment.

The receipt should make clear that it acknowledges the specific payment received, not necessarily that the entire invoice has been settled.

Support:
- Receipt preview.
- PDF download.
- Printing.
- Reprinting.
- Receipt history.
- Sharing through supported device/WhatsApp sharing flows.

A previously issued receipt should preserve its original details. Do not silently alter an old receipt if the customer or business profile changes.

### 4.9 Business settings and branding

The owner can configure:
- Business name.
- Logo.
- Phone number.
- Email.
- Address.
- Invoice footer/message.
- Receipt footer/message.

These details should automatically populate new invoices and receipts.

Use Supabase Storage for the business logo with appropriate access controls and file validation.

### 4.10 Document sharing

Provide:
- Download PDF.
- Print.
- Share using the device's native share capability where supported.
- WhatsApp sharing through a prepared message and a valid document-sharing approach.

Do not claim that a PDF has been sent directly through WhatsApp unless a real supported integration exists. A WhatsApp link can open a prepared message, but attaching a local PDF may require the user to select/share the file through the device.

---

## 5. Currency, dates and formatting

- Currency: Nigerian Naira (NGN).
- Display symbol: ₦.
- Format monetary values consistently using the `en-NG` locale where appropriate.
- Default timezone: `Africa/Lagos`.
- Store timestamps in a consistent database-safe format (normally UTC) and display them in Africa/Lagos time.
- Use a consistent date format throughout the application.
- Make currency and measurement units clear in forms, tables, invoices and receipts.

---

## 6. Database architecture

Use Supabase PostgreSQL. The exact schema may be refined during implementation, but it must support the following entities and relationships.

| Table | Responsibility |
|---|---|
| `profiles` | Owner profile linked to Supabase Auth |
| `business_settings` | Business identity, logo and document settings |
| `customers` | Customer records |
| `measurement_templates` | Predefined and custom measurement field definitions |
| `measurement_profiles` | Dated measurement sets for customers |
| `measurement_values` | Individual values belonging to a measurement profile |
| `orders` | Clothing orders |
| `order_items` | Individual clothing items in an order |
| `invoices` | Issued invoice records and immutable document snapshots |
| `invoice_items` | Individual invoice lines |
| `payments` | Individual payment transactions |
| `receipts` | Receipt records linked to payments |

### Database requirements

- Use UUID primary keys unless there is a strong reason otherwise.
- Add foreign keys and appropriate indexes.
- Use constraints for valid amounts and required fields.
- Store money using an exact numeric/decimal type, not floating point.
- Generate human-readable order, invoice, payment and receipt references safely at database level.
- Prevent duplicate document numbers within the appropriate business scope.
- Preserve historical measurements and issued document snapshots.
- Use database transactions or atomic Postgres functions for financial workflows.
- Avoid storing redundant calculated balances unless there is a clear consistency strategy.
- If derived totals are cached, ensure they are updated atomically and can be reconciled against the payment ledger.

### Security and Row Level Security

Enable RLS on all tables containing private business data.

Policies must ensure that the authenticated owner can only access records belonging to their business/owner. Do not rely on frontend filtering for security.

Test both authorized and unauthorized access. A user must not be able to read or mutate another owner's records by changing an ID in a request.

Use least-privilege access for Supabase Storage. Never expose service-role credentials to the browser.

---

## 7. User interface and design direction

The application should feel like a polished, premium business tool: calm, practical, clear and easy to use.

### Visual direction

- Clean, minimal layout.
- Warm off-white or neutral surfaces.
- Dark charcoal text.
- Muted beige, bronze or similarly restrained accent.
- Subtle borders.
- Clear typography hierarchy.
- Consistent spacing.
- Restrained shadows.
- Minimal animation.
- High-quality tables, forms, dialogs and document previews.

Avoid:
- Generic template-like dashboards.
- Excessive gradients.
- Heavy glassmorphism.
- Neon colors.
- Oversized decorative cards.
- Unnecessary charts.
- Cluttered forms.
- Decorative UI that makes everyday tasks slower.

### UX requirements

- Responsive sidebar/navigation.
- Mobile-friendly navigation and forms.
- Clear page titles and primary actions.
- Search and filters where they help.
- Useful empty states with a next action.
- Loading and error states.
- Success feedback after saves.
- Confirmation dialogs for destructive or consequential actions.
- Accessible labels, focus states and keyboard navigation.
- Consistent currency/date formatting.

### Main navigation

Use these primary sections:
1. Dashboard
2. Customers
3. Orders
4. Invoices
5. Payments
6. Settings

Receipts can be accessed from payment details and invoice/customer history. A separate Receipts navigation item may be added if it materially improves usability.

---

## 8. Application quality requirements

The application must be functional, not a static UI prototype.

- Persist all business data in Supabase.
- Use real database queries and mutations.
- Implement loading, empty, success and failure states.
- Validate user input on both client and server.
- Handle network and database errors gracefully.
- Avoid placeholder buttons and fake success messages.
- Avoid hardcoded business records or mock data in production flows.
- Keep components small and reusable.
- Keep business logic out of presentation components where practical.
- Use clear TypeScript types.
- Add automated tests for critical calculations and workflows.
- Document any required manual Supabase setup.

Do not claim that a feature works unless it has been implemented and tested.

---

## 9. Development milestones

Implement the application in exactly these four milestones. Work on only the current milestone unless the product owner explicitly changes the scope.

### Milestone 1 — Foundation and authentication

Scope:
- Inspect repository and existing implementation.
- Set up or verify Next.js, TypeScript and styling.
- Configure Supabase client/server integration.
- Add environment variable handling and `.env.example`.
- Create database migrations for the foundation.
- Implement owner authentication.
- Implement protected routes.
- Set up the responsive application shell and navigation.
- Implement business settings and logo upload.
- Establish reusable UI components, validation and error handling.
- Establish RLS policies and test access boundaries.

Acceptance criteria:
- Owner can sign in and sign out.
- Protected pages cannot be accessed without authentication.
- Business settings save to and load from Supabase.
- Logo upload works securely.
- Database migrations are committed and documented.
- RLS is enabled and tested.
- Application builds and runs without critical errors.

Do not implement the full customer, order, invoice or receipt workflows in this milestone.

### Milestone 2 — Customers, measurements and orders

Scope:
- Customer create, view, edit and safe archive/delete behavior.
- Customer search and list.
- Customer detail page and history sections.
- Predefined measurement fields.
- Custom measurement fields.
- Dated measurement profiles and history.
- Measurement notes and units.
- Clothing order creation and editing.
- Multiple clothing items per order.
- Order status workflow.
- Delivery dates.
- Order search and filtering.
- Associate a saved measurement profile with an order.

Acceptance criteria:
- Customer records persist correctly.
- Measurement history is preserved.
- Custom measurement fields work.
- Orders can contain multiple items.
- Order totals are calculated correctly.
- Order statuses and delivery dates can be updated.
- Customer/order/measurement relationships are correct.
- All relevant screens work on desktop and mobile.

Do not implement the complete invoice/payment/receipt engine in this milestone.

### Milestone 3 — Invoices, payments and receipts

Scope:
- Invoice creation from orders.
- Manual invoice creation.
- Invoice items, discounts and due dates.
- Unique invoice numbering.
- Immutable issued-document snapshots.
- Payment recording for cash, bank transfer and POS.
- Full and partial payments.
- Multiple installments.
- Atomic balance and payment handling.
- Unique receipt generation for every payment.
- Invoice and receipt PDF previews.
- Download and print.
- Supported sharing/WhatsApp workflow.
- Invoice, payment and receipt history.

Acceptance criteria:
- Invoice totals and discounts are correct.
- Every payment is stored as its own transaction.
- Partial payments update balances correctly.
- Multiple installments work.
- Each successful payment creates exactly one receipt.
- Duplicate payment submissions are safely handled.
- Overpayments are rejected unless a deliberate supported workflow is added.
- Issued invoices and receipts preserve historical details.
- PDF documents are readable and print correctly.
- Unauthorized access is prevented.

Do not build financial reports.

### Milestone 4 — Dashboard, refinement and production readiness

Scope:
- Operational dashboard.
- Customer/order/invoice/payment search and filters.
- Recent activity and upcoming deliveries.
- Outstanding payment overview.
- Responsive design review.
- Loading, empty, success and error states.
- Accessibility and usability review.
- Security and RLS review.
- Data-integrity review.
- Automated and manual tests.
- Build and deployment preparation.
- Setup and deployment documentation.

Acceptance criteria:
- Dashboard values reflect actual persisted records.
- The complete end-to-end business workflow works.
- Critical calculations and permissions are tested.
- Desktop, tablet and mobile layouts are usable.
- No critical or high-priority known bugs remain.
- Production environment variables and Supabase setup are documented.
- Production build succeeds.

Do not add financial reports or unrelated features.

---

## 10. Required end-to-end workflow test

Before declaring the project complete, verify this exact workflow:

1. Sign in as the owner.
2. Create a customer.
3. Add a measurement profile.
4. Add at least one custom measurement field and value.
5. Create a clothing order with multiple items.
6. Associate the customer's measurement profile with the order.
7. Generate an invoice from the order.
8. Record a ₦40,000 deposit by bank transfer.
9. Verify that a receipt is generated for ₦40,000.
10. Verify the invoice shows the correct amount paid and outstanding balance.
11. Record a second payment of ₦30,000 by cash.
12. Verify that a second receipt is generated.
13. Verify the invoice now shows ₦70,000 paid and the correct remaining balance.
14. Record the final payment.
15. Verify the invoice status becomes Paid and the balance becomes zero.
16. Download and print the invoice and receipts.
17. Update the customer's current measurements and verify the order's historical measurement reference remains intact.
18. Mark the order Completed and then Delivered.
19. Verify the customer profile shows the correct order and financial history.
20. Verify that unauthorized access to another owner's data is blocked.

Use realistic test data in a test environment. Do not use production customer or payment data for automated tests.

---

## 11. How Claude Code must work

At the start of every milestone:

1. Read this README completely.
2. Inspect the repository and existing code.
3. Identify the current milestone and its scope.
4. Review relevant database migrations and existing functionality.
5. Present a concise implementation plan before substantial changes.

During implementation:

- Follow the existing architecture where it is sound.
- Do not rewrite working features without a clear reason.
- Do not silently change product requirements.
- Do not implement future milestones early.
- Do not introduce unrelated features.
- Keep migrations, types and documentation in sync.
- Run relevant tests and checks after changes.
- Fix errors introduced by the implementation.

At the end of each milestone, report:

1. What was implemented.
2. Files created or modified.
3. Database migrations and schema changes.
4. Tests and commands run.
5. Actual test results.
6. Known issues or incomplete work.
7. Required manual setup.
8. Whether the milestone acceptance criteria are satisfied.

**Stop after the current milestone.** Wait for the product owner to review and approve before starting the next milestone.

If a requirement is ambiguous or a decision could materially affect data integrity, security, cost or future architecture, ask before making the decision. For minor implementation details, choose a sensible maintainable default and document it.

---

## 12. Definition of done

The product is complete when the tailor can reliably manage the full workflow from customer registration to clothing delivery and final payment, with accurate invoices and receipts.

The application must be:
- Functional.
- Secure.
- Responsive.
- Connected to Supabase.
- Tested for critical business logic.
- Easy for a non-technical tailor to use.
- Ready for deployment with documented setup instructions.

**Product principle:** Make everyday tailoring-business tasks faster, clearer and more reliable. Do not add complexity that does not help the tailor serve customers or manage orders and payments.
