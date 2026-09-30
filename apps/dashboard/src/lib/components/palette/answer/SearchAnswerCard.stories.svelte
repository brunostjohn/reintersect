<script module lang="ts">
  import type { SearchAnswer } from "@reintersect/backend/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SearchAnswerCard from "./SearchAnswerCard.svelte";
  import SearchAnswerPlayground from "./SearchAnswerPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Answer card",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "mx-auto mt-10 w-[min(calc(100vw-2rem),42rem)] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg";
  const QUERY = "who owns billing and invoicing";

  const retry = () => undefined;

  const ANSWERED = {
    answer:
      "**Billing and invoicing** sit with the platform circle, and Nadia signs off on the pricing changes.",
    citations: [
      {
        kind: "memory",
        memoryId: "memory-1",
        memoryKind: "knowledge",
        recordedOn: Date.UTC(2026, 2, 10),
        sourceLabel: "Conversation: Billing handover",
        text: "The platform circle owns billing, invoicing, and the dunning emails.",
        permalink: "/circles/platform/conversation/billing-handover",
      },
      {
        kind: "conversation",
        conversationId: "post-1",
        title: "Billing handover",
        snippet: "We agreed the platform circle takes billing and invoicing from March.",
        permalink: "/circles/platform/conversation/post-1",
        date: Date.UTC(2026, 2, 14),
      },
    ],
    modelProvider: "AnthropicClaudeCode",
    promptVersion: "search-answer-1",
    latencyMs: 820,
  } satisfies SearchAnswer;

  const MANY_CITATIONS = {
    ...ANSWERED,
    citations: [
      ...ANSWERED.citations,
      {
        kind: "memory",
        memoryId: "memory-2",
        memoryKind: "knowledge",
        recordedOn: Date.UTC(2026, 2, 10),
        sourceLabel: "Conversation: Billing handover",
        text: "Invoices go out on the first working day of the month, and nobody has moved that date since the rewrite.",
        permalink: null,
      },
      {
        kind: "conversation",
        conversationId: "post-2",
        title: "Pricing changes for the growth plan",
        snippet: "We agreed the platform circle takes billing and invoicing from March.",
        permalink: "/circles/platform/conversation/post-2",
        date: Date.UTC(2026, 1, 3),
      },
      {
        kind: "conversation",
        conversationId: "post-3",
        title: "Dunning emails, second pass",
        snippet: "We agreed the platform circle takes billing and invoicing from March.",
        permalink: "/circles/platform/conversation/post-3",
        date: Date.UTC(2025, 11, 19),
      },
    ],
  } satisfies SearchAnswer;

  const FROM_A_CALL = {
    ...ANSWERED,
    answer:
      "On Tuesday's partner sync the circle decided to ship the checklist behind a flag, and Bruno said he'd send the partner brief by tomorrow.",
    citations: [
      {
        kind: "memory",
        memoryId: "memory-call-1",
        memoryKind: "decision",
        recordedOn: Date.UTC(2026, 2, 17),
        sourceLabel: "Call · Partner sync · 12:34",
        sourceKind: "call",
        text: "Ship the onboarding checklist behind a flag.",
        permalink:
          "/circles/platform/conversation/post-7/call/call-1/summary?source=citation&segment=18",
      },
      {
        kind: "conversation",
        conversationId: "call-1",
        conversationKind: "call",
        title: "Partner sync",
        snippet:
          "I'll send the partner brief by tomorrow, and we keep the checklist behind a flag.",
        permalink: "/circles/platform/conversation/post-7/call/call-1/summary?segment=21",
        date: Date.UTC(2026, 2, 17),
      },
      ANSWERED.citations[0],
    ],
  } satisfies SearchAnswer;

  const MENTION_POST = {
    id: "post-1",
    title: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Billing handover" }] }],
    },
    content: { type: "doc", content: [] },
    commentCount: 4,
    createdAt: Date.UTC(2026, 2, 14),
    teamId: "team-1",
    team: { id: "team-1", slug: "platform", name: "Platform", emoji: "💳" },
    author: { id: "member-1", user: { id: "user-1", name: "Nadia Ali", image: null } },
  };

  const WITH_MARKDOWN = {
    ...ANSWERED,
    answer: `${ANSWERED.answer} The handover is written up in <Mention type="conversation" id="post-1" />.`,
    citations: [
      ANSWERED.citations[0],
      {
        kind: "conversation",
        conversationId: "post-1",
        title: "Billing handover",
        snippet:
          '- **Ownership:** Fabia Becaus owns billing and invoicing, and the dunning emails move with it <Mention type="conversation" id="post-1" />…',
        permalink: "/circles/platform/conversation/post-1",
        date: Date.UTC(2026, 2, 14),
      },
    ],
  } satisfies SearchAnswer;

  const LINKED = {
    ...ANSWERED,
    answer:
      "Failed payments retry on Stripe's smart schedule before the dunning emails go out, and the platform circle owns both.",
    citations: [
      {
        kind: "link",
        connectorResourceId: "resource-1",
        webPageId: "page-1",
        url: "https://docs.stripe.com/billing/revenue-recovery/smart-retries",
        title: "Smart Retries",
        siteName: "Stripe Documentation",
        snippet:
          "Smart Retries picks the best time to retry a failed payment, up to eight times within two weeks.",
        favicon: { id: "favicon-stripe", key: "web/favicons/favicon-stripe/0123456789abcdef" },
      },
      {
        kind: "link",
        connectorResourceId: "resource-2",
        webPageId: "page-2",
        url: "https://example.com/handbook/dunning",
        title: "Dunning handbook",
        siteName: "example.com",
      },
      ANSWERED.citations[0],
    ],
  } satisfies SearchAnswer;

  const DECISION_ID = "decision-1";
  const DECISION_POST_ID = "post-9";
  const DECISION_TITLE = "Billing moves to the platform circle in March";

  const DECIDED = {
    ...ANSWERED,
    answer: "Billing moves to the platform circle in March, with Nadia signing off on pricing.",
    citations: [
      {
        kind: "decision",
        decisionId: DECISION_ID,
        postId: DECISION_POST_ID,
        teamSlug: "platform",
        title: DECISION_TITLE,
        permalink: `/circles/platform/conversation/${DECISION_POST_ID}`,
      },
      ANSWERED.citations[1],
    ],
  } satisfies SearchAnswer;

  const DECISION_POST = {
    id: DECISION_POST_ID,
    currentDecision: {
      id: DECISION_ID,
      postId: DECISION_POST_ID,
      titleText: DECISION_TITLE,
      summaryText: "Platform owns billing, invoicing, and the dunning emails from March.",
      document: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Platform takes billing, invoicing, and the dunning emails from the first of March. Growth keeps the pricing page.",
              },
            ],
          },
        ],
      },
      createdAt: Date.UTC(2026, 2, 14),
      updatedAt: Date.UTC(2026, 2, 14),
      resolvedById: "member-1",
      resolvedBy: { id: "member-1", user: { firstName: "Nadia", lastName: "Ali" } },
      sourceRunId: "run-1",
      sourceRun: { id: "run-1", commentCountAtResolve: 12, resolutionNote: null },
      participants: [],
    },
  };
</script>

<Story name="Loading, nothing shown yet">
  <div class={FRAME}>
    <SearchAnswerCard answer={null} query={QUERY} {retry} state="loading" />
  </div>
</Story>

<Story name="Failed">
  <div class={FRAME}>
    <SearchAnswerCard answer={null} query={QUERY} {retry} state="error" />
  </div>
</Story>

<Story name="Nothing to answer">
  <div class={FRAME}>
    <SearchAnswerCard answer={null} query={QUERY} {retry} state="hidden" />
  </div>
</Story>

<Story name="Answered">
  <SearchAnswerPlayground post={MENTION_POST}>
    <div class={FRAME}>
      <SearchAnswerCard answer={WITH_MARKDOWN} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>

<Story name="Answered with a decision">
  <SearchAnswerPlayground post={DECISION_POST}>
    <div class={FRAME}>
      <SearchAnswerCard answer={DECIDED} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>

<Story name="Decision loading">
  <SearchAnswerPlayground post={DECISION_POST} dataState="loading">
    <div class={FRAME}>
      <SearchAnswerCard answer={DECIDED} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>

<Story name="Decision error">
  <SearchAnswerPlayground post={DECISION_POST} dataState="error">
    <div class={FRAME}>
      <SearchAnswerCard answer={DECIDED} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>

<Story name="Decision unavailable">
  <SearchAnswerPlayground>
    <div class={FRAME}>
      <SearchAnswerCard answer={DECIDED} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>

<Story name="Answered with many citations">
  <div class={FRAME}>
    <SearchAnswerCard answer={MANY_CITATIONS} query={QUERY} {retry} state="populated" />
  </div>
</Story>

<Story name="Answered from a call">
  <SearchAnswerPlayground>
    <div class={FRAME}>
      <SearchAnswerCard answer={FROM_A_CALL} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>

<Story name="Answered with a link">
  <SearchAnswerPlayground>
    <div class={FRAME}>
      <SearchAnswerCard answer={LINKED} query={QUERY} {retry} state="populated" />
    </div>
  </SearchAnswerPlayground>
</Story>
