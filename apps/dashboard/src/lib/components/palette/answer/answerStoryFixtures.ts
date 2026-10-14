import type { SearchAnswer, SearchAnswerCitation } from "@reintersect/backend/schema";

const DECISION_ID = "decision-long";
const POST_ID = "post-long";
const TITLE =
  "Billing, invoicing, dunning and the revenue recovery runbook move to the platform circle from the first of March, with Nadia signing off on every pricing change until the growth plan ships";
const LONG_URL =
  "https://docs.stripe.com/billing/revenue-recovery/smart-retries?utm_source=reintersect&utm_medium=decision&utm_campaign=platform-circle-billing-handover-2026-march";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const SOURCE_TITLES = [
  "Billing handover from growth to platform, second pass with the finance team",
  "Pricing changes for the growth plan and the annual discount nobody wants to own",
  "Dunning emails rewrite, including the Supercalifragilisticexpialidocious-retry-schedule-v2 experiment",
  "Revenue recovery runbook review",
  "Invoices on the first working day: keep or move",
  "Who signs off on refunds over a thousand euros",
];

export const LONG_DECISION_QUERY =
  "who decided that billing moves to the platform circle and what happens to dunning";

export const LONG_DECISION_ANSWER = {
  answer: [
    `**Billing moves to the platform circle in March.** Nadia signs off on pricing until the growth plan ships, the dunning emails move with billing, and the runbook lives at ${LONG_URL}.`,
    "The retry schedule is still called Supercalifragilisticexpialidocious-retry-schedule-v2 in the code, so search for that name when you look for it. Growth keeps the pricing page and the annual discount experiment, and finance still approves refunds over a thousand euros.",
    "Invoices keep going out on the first working day of the month. The handover conversation settled that nobody moves the date until the new ledger has run for a full quarter, and Ade owns the reconciliation report in the meantime.",
    "The decision gets a second look once the growth plan has been live for a full billing cycle, or sooner if failed payments climb above three percent. Until then, questions about dunning go to the platform circle and questions about pricing go to Nadia.",
    "Two things are still open. Nobody has picked the date the old invoice templates switch off, and the support macros still point at the growth circle's queue. Both were raised in the handover conversation and neither has an owner yet.",
    "If you're changing anything that touches a customer's bill, post it in the platform circle first. The circle agreed that a change without a post there gets rolled back, even when it looks small, because the last two billing incidents both started as small changes.",
  ].join("\n\n"),
  citations: [
    {
      kind: "decision",
      decisionId: DECISION_ID,
      postId: POST_ID,
      teamSlug: "platform",
      title: TITLE,
      permalink: `/circles/platform/conversation/${POST_ID}`,
    },
    ...SOURCE_TITLES.map(
      (title, index): SearchAnswerCitation => ({
        kind: "conversation",
        conversationId: `post-source-${index}`,
        title,
        snippet: `We agreed the platform circle takes billing and invoicing from March, see ${LONG_URL}.`,
        permalink: `/circles/platform/conversation/post-source-${index}`,
        date: Date.UTC(2026, 2, 14 - index),
      }),
    ),
    {
      kind: "memory",
      memoryId: "memory-long",
      memoryKind: "knowledge",
      recordedOn: Date.UTC(2026, 2, 10),
      sourceLabel:
        "Conversation: Billing handover from growth to platform, second pass with the finance team",
      text: "The platform circle owns billing, invoicing, the dunning emails and the revenue recovery runbook.",
      permalink: "/circles/platform/conversation/billing-handover",
    },
    {
      kind: "link",
      connectorResourceId: "resource-long",
      webPageId: "page-long",
      url: LONG_URL,
      title: LONG_URL,
      siteName: "Stripe Documentation",
      snippet: "Smart Retries picks the best time to retry a failed payment, up to eight times.",
    },
  ],
  modelProvider: "AnthropicClaudeCode",
  promptVersion: "search-answer-1",
  latencyMs: 2140,
} satisfies SearchAnswer;

export const LONG_DECISION_POST = {
  id: POST_ID,
  currentDecision: {
    id: DECISION_ID,
    postId: POST_ID,
    titleText: TITLE,
    summaryText: "Platform owns billing, invoicing, dunning and revenue recovery from March.",
    document: {
      type: "doc",
      content: [
        paragraph(
          "Platform takes billing, invoicing, the dunning emails and the revenue recovery runbook from the first of March. Growth keeps the pricing page and the annual discount experiment.",
        ),
        paragraph(`The retry schedule follows Stripe's Smart Retries, documented at ${LONG_URL}.`),
        paragraph(
          "Nadia signs off on every pricing change until the growth plan ships. Refunds over a thousand euros still need finance, and the invoice date stays on the first working day of the month.",
        ),
        paragraph(
          "We revisit this once the growth plan has been live for a full billing cycle, or sooner if failed payments climb above three percent.",
        ),
      ],
    },
    resources: [],
    createdAt: Date.UTC(2026, 2, 14),
    updatedAt: Date.UTC(2026, 2, 14),
    resolvedById: "member-1",
    resolvedBy: { id: "member-1", user: { firstName: "Nadia", lastName: "Ali" } },
    sourceRunId: "run-1",
    sourceRun: { id: "run-1", commentCountAtResolve: 31, resolutionNote: null },
    participants: [],
  },
};
