import { describe, expect, it } from "vitest";

import { nextOrderStep } from "@/lib/orders/next-step";

const draft = { status: "draft", balance_due: null } as const;
const owing = { status: "issued", balance_due: "60000.00" } as const;
const paid = { status: "issued", balance_due: "0.00" } as const;

describe("next step on an order", () => {
  it("guides an order from start to finish", () => {
    expect(nextOrderStep("pending", draft).title).toBe("Issue the invoice");
    expect(nextOrderStep("pending", owing).title).toBe("Start the work");
    expect(nextOrderStep("in_progress", owing).title).toBe("Finish the work");
    expect(nextOrderStep("completed", owing).title).toBe("Collect the balance");
    expect(nextOrderStep("completed", paid).title).toBe("Deliver the order");
    expect(nextOrderStep("delivered", paid)).toMatchObject({ area: null, title: "All done" });
  });

  it("never calls an order done while its invoice is missing, a draft or unpaid", () => {
    expect(nextOrderStep("delivered", null).area).toBe("payment");
    expect(nextOrderStep("delivered", draft).area).toBe("payment");
    expect(nextOrderStep("delivered", owing).title).toBe("Collect the balance");
  });

  it("suggests nothing for a cancelled order", () => {
    for (const invoice of [null, draft, owing, paid]) {
      expect(nextOrderStep("cancelled", invoice).area).toBeNull();
    }
  });
});
