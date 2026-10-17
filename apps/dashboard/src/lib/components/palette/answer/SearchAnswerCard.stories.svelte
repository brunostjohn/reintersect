<script module lang="ts">
  import type { SearchAnswer } from "@reintersect/backend/schema";
  import type { SearchAnswerState } from "./useSearchAnswer.svelte";
  import { Command } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { postCountsFixture } from "$lib/story/turnStateFixtures";
  import {
    LONG_DECISION_ANSWER,
    LONG_DECISION_POST,
    LONG_DECISION_QUERY,
  } from "./answerStoryFixtures";
  import SearchAnswerCard from "./SearchAnswerCard.svelte";
  import SearchAnswerPlayground from "./SearchAnswerPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Answer card",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "mx-auto mt-10 h-auto w-[min(calc(100vw-2rem),42rem)] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg";
  const PHONE_FRAME = "h-auto w-full rounded-none bg-primary-foreground text-primary";
  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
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
    ...postCountsFixture({ id: "post-1", commentCount: 4 }),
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

{#snippet card(answer: SearchAnswer | null, state: SearchAnswerState, phone = false)}
  <Command.Root shouldFilter={false} loop class={phone ? PHONE_FRAME : FRAME}>
    <SearchAnswerCard
      {answer}
      query={answer === LONG_DECISION_ANSWER ? LONG_DECISION_QUERY : QUERY}
      {retry}
      {state}
      {phone}
    />
  </Command.Root>
{/snippet}

<Story name="Loading, nothing shown yet">{@render card(null, "loading")}</Story>

<Story
  name="Answer on the way"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Finding the answer…",
    );
  }}
>
  {@render card(null, "answering")}
</Story>

<Story name="Answer on the way on a phone" globals={phoneViewport}>
  {@render card(null, "answering", true)}
</Story>

<Story name="Failed">{@render card(null, "error")}</Story>

<Story name="Nothing to answer">{@render card(null, "hidden")}</Story>

<Story name="Answered">
  <SearchAnswerPlayground post={MENTION_POST}>
    {@render card(WITH_MARKDOWN, "populated")}
  </SearchAnswerPlayground>
</Story>

<Story name="Answered with a decision">
  <SearchAnswerPlayground post={DECISION_POST}>
    {@render card(DECIDED, "populated")}
  </SearchAnswerPlayground>
</Story>

<Story
  name="Long decision answer"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = canvas.getByRole("region", { name: "Answer" });
    const root = canvasElement.querySelector<HTMLElement>("[data-command-root]");
    const viewport = canvasElement.querySelector<HTMLElement>("[data-scroll-area-viewport]");
    const [prose] = canvas.getAllByRole("option");

    await expect(region.getBoundingClientRect().height).toBeLessThan(window.innerHeight * 0.5);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    root?.focus();
    await userEvent.keyboard("{ArrowUp}");
    await expect(canvas.getAllByRole("option").at(-1)).toHaveAttribute("aria-selected", "true");

    await userEvent.keyboard("{ArrowDown}");
    await expect(prose).toHaveAttribute("aria-selected", "true");

    viewport?.scrollTo({ top: 0 });
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(viewport?.scrollTop).toBeGreaterThan(0));
    await expect(prose).toHaveAttribute("aria-selected", "true");

    viewport?.scrollTo({ top: viewport.scrollHeight });
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("option", { name: /Open the conversation/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  }}
>
  <SearchAnswerPlayground post={LONG_DECISION_POST}>
    {@render card(LONG_DECISION_ANSWER, "populated")}
  </SearchAnswerPlayground>
</Story>

<Story name="Long decision answer on a phone" globals={phoneViewport}>
  <SearchAnswerPlayground post={LONG_DECISION_POST}>
    {@render card(LONG_DECISION_ANSWER, "populated", true)}
  </SearchAnswerPlayground>
</Story>

<Story name="Decision loading">
  <SearchAnswerPlayground post={DECISION_POST} dataState="loading">
    {@render card(DECIDED, "populated")}
  </SearchAnswerPlayground>
</Story>

<Story name="Decision error">
  <SearchAnswerPlayground post={DECISION_POST} dataState="error">
    {@render card(DECIDED, "populated")}
  </SearchAnswerPlayground>
</Story>

<Story name="Decision unavailable">
  <SearchAnswerPlayground>{@render card(DECIDED, "populated")}</SearchAnswerPlayground>
</Story>

<Story name="Answered with many citations">{@render card(MANY_CITATIONS, "populated")}</Story>

<Story name="Answered from a call">
  <SearchAnswerPlayground>{@render card(FROM_A_CALL, "populated")}</SearchAnswerPlayground>
</Story>

<Story name="Answered with a link">
  <SearchAnswerPlayground>{@render card(LINKED, "populated")}</SearchAnswerPlayground>
</Story>
