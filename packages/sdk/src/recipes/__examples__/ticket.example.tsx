import { createReintersectApp, defineReference } from "@reintersect/sdk/app";
import { ticket } from "@reintersect/sdk/recipes";

export const Issue = ticket({ type: "issue", title: "Issue" });

export const IssueLink = defineReference("issue", {
  patterns: { issue: "https://tracker.example.com/:key" },
  block: Issue,
  resolve: ({ params }) => ({
    externalId: params.key,
    title: `Issue ${params.key}`,
    block: {
      props: {
        key: params.key,
        title: "Printer jam on floor 3",
        assignee: "Grace",
        priority: "high" as const,
        tags: [{ name: "hardware", color: "#d97706" as const }],
      },
      state: { status: "in_progress" as const },
    },
  }),
});

export const app = createReintersectApp({ name: "Tracker" })
  .addBlock(Issue)
  .addReference(IssueLink);
