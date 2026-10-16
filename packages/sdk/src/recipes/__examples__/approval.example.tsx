import { createReintersectApp, defineMessageAction } from "@reintersect/sdk/app";
import { approval } from "@reintersect/sdk/recipes";

export const ExpenseApproval = approval({ type: "expense-approval", title: "Expense approval" });

export const RequestApproval = defineMessageAction(
  "request-approval",
  { label: "Request approval" },
  ({ message }) => ({
    visibility: "public",
    block: ExpenseApproval.insert({
      title: message.text,
      requestedBy: message.author.displayName,
      approvers: ["member_finance_lead"],
      facts: [{ label: "Cost center", value: "Engineering" }],
    }),
  }),
);

export const app = createReintersectApp({ name: "Expenses" })
  .addBlock(ExpenseApproval)
  .addMessageAction(RequestApproval);
