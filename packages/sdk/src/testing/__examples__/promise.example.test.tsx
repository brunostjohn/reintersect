import { createReintersectApp } from "@reintersect/sdk/app";
import { approval } from "@reintersect/sdk/recipes";
import { createTestHost, testViewer, textOf } from "@reintersect/sdk/testing";
import { describe, expect, it } from "vitest";

const ExpenseApproval = approval({ type: "expense-approval" });
const app = createReintersectApp({ name: "Expenses" }).addBlock(ExpenseApproval);

const lead = testViewer("Ada");
const teammate = testViewer("Grace");

describe("expense approval", () => {
  it("lets the finance lead approve", async () => {
    const host = createTestHost(app, { actor: lead });
    const block = await host.insert(ExpenseApproval, {
      title: "New laptop",
      approvers: [lead.memberId],
    });

    expect(textOf(await host.as(teammate).visible(block))).not.toContain("Approve");

    const result = await host.press(block, "Approve");
    expect(result.final).toEqual({ summary: "Approved by Ada" });
  });
});
