<script module lang="ts">
  import type { SearchSettled } from "@reintersect/backend/schema";
  import type { SimilarConversationHit } from "$lib/components/composer/similarConversationsQuery";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SimilarConversations from "$lib/components/composer/SimilarConversations.svelte";
  import BeforePostStrip from "./BeforePostStrip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Composer/Before you post",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto my-8 w-full max-w-[48rem] rounded-xl border border-border/70 p-3";
  const HINTS_REGION =
    "flex max-h-[calc((100dvh-3.5rem)/3)] min-h-0 w-full min-w-0 flex-col gap-2 overflow-y-auto overscroll-none [scrollbar-gutter:stable] [&:not(:has(>*))]:hidden";
  const CIRCLE_ID = "team-story";
  const QUERY = "Where should billing live now that invoicing moved";

  const ondismiss = () => undefined;

  const PEOPLE = [
    {
      memberId: "member-1",
      name: "Nadia Ali",
      fact: "Owns billing, invoicing, and the dunning emails",
      memoryId: "memory-1",
    },
    {
      memberId: "member-2",
      name: "Tomas Brandt",
      fact: "Keeps the pricing page and the plan copy in step with billing",
      memoryId: "memory-2",
    },
  ];

  const MEMBERS = [
    { id: "member-1", user: { firstName: "Nadia", lastName: "Ali", image: null } },
    { id: "member-2", user: { firstName: "Tomas", lastName: "Brandt", image: null } },
  ];

  const DECISIONS = [
    {
      kind: "decision" as const,
      decisionId: "decision-1",
      postId: "post-9",
      teamSlug: "platform",
      title: "Billing moves to the platform circle in March",
      permalink: "/circles/platform/conversation/post-9",
    },
    {
      kind: "decision" as const,
      decisionId: "decision-2",
      postId: "post-12",
      teamSlug: "platform",
      title: "Dunning emails keep sending from the notification service",
      permalink: "/circles/platform/conversation/post-12",
    },
    {
      kind: "decision" as const,
      decisionId: "decision-3",
      postId: "post-18",
      teamSlug: "growth",
      title: "Plan changes wait for a pricing page copy review",
      permalink: "/circles/growth/conversation/post-18",
    },
  ];

  const CALL_DECISIONS = [
    {
      kind: "call" as const,
      memoryId: "memory-call-1",
      callId: "call-partner-sync",
      title: "Ship the onboarding checklist behind a flag",
      permalink:
        "/circles/platform/conversation/post-7/call/call-partner-sync/summary?source=citation&segment=18",
      decidedOn: Date.UTC(2026, 2, 17),
      sourceLabel: "Call · Partner sync · 12:34",
      quote:
        "Okay, so we're agreed: the checklist ships behind a flag and we turn it on for the partner cohort first.",
    },
    {
      kind: "call" as const,
      memoryId: "memory-call-2",
      callId: "call-partner-sync",
      title: "Partners get the brief before the checklist goes live",
      permalink:
        "/circles/platform/conversation/post-7/call/call-partner-sync/summary?source=citation",
      decidedOn: Date.UTC(2026, 2, 17),
      sourceLabel: null,
      quote: null,
    },
  ];

  const ONE_DECISION = { decisions: DECISIONS.slice(0, 1), owners: [] } satisfies SearchSettled;
  const FROM_A_CALL = {
    decisions: [...CALL_DECISIONS, DECISIONS[0]],
    owners: PEOPLE.slice(0, 1),
  } satisfies SearchSettled;
  const THREE_DECISIONS = { decisions: DECISIONS, owners: [] } satisfies SearchSettled;
  const PEOPLE_ONLY = { decisions: [], owners: PEOPLE } satisfies SearchSettled;
  const ONE_DECISION_AND_PEOPLE = {
    decisions: DECISIONS.slice(0, 1),
    owners: PEOPLE,
  } satisfies SearchSettled;
  const EVERYTHING = { decisions: DECISIONS, owners: PEOPLE } satisfies SearchSettled;

  interface DecisionFixtureOptions {
    readonly decisionId: string;
    readonly postId: string;
    readonly circle: { readonly name: string; readonly emoji: string; readonly slug: string };
    readonly postTitle: string;
    readonly titleText: string;
    readonly summaryText: string;
    readonly resolvedBy: { readonly firstName: string; readonly lastName: string };
    readonly resolvedAt: number;
    readonly replyCount: number;
  }

  const richText = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  const decisionFixture = (options: DecisionFixtureOptions) => ({
    id: options.decisionId,
    postId: options.postId,
    titleText: options.titleText,
    summaryText: options.summaryText,
    document: richText(options.summaryText),
    createdAt: options.resolvedAt,
    updatedAt: options.resolvedAt,
    resolvedById: "member-1",
    resolvedBy: { id: "member-1", user: options.resolvedBy },
    sourceRunId: `run-${options.decisionId}`,
    sourceRun: {
      id: `run-${options.decisionId}`,
      commentCountAtResolve: options.replyCount,
      resolutionNote: null,
    },
    participants: MEMBERS.map((member, rank) => ({
      id: `participant-${options.decisionId}-${member.id}`,
      memberId: member.id,
      rank,
      member,
    })),
    post: {
      id: options.postId,
      title: richText(options.postTitle),
      currentDecisionId: options.decisionId,
      team: { id: CIRCLE_ID, ...options.circle },
    },
  });

  const DECISION_REVISIONS = [
    decisionFixture({
      decisionId: "decision-1",
      postId: "post-9",
      circle: { name: "Platform", emoji: "🧾", slug: "platform" },
      postTitle: "Who owns billing after the invoicing move",
      titleText: "Billing moves to the platform circle in March",
      summaryText:
        "Platform takes billing, invoicing, and the dunning emails from the first of March. Growth keeps the pricing page.",
      resolvedBy: { firstName: "Priya", lastName: "Raman" },
      resolvedAt: Date.UTC(2026, 2, 14),
      replyCount: 12,
    }),
    decisionFixture({
      decisionId: "decision-2",
      postId: "post-12",
      circle: { name: "Platform", emoji: "🧾", slug: "platform" },
      postTitle: "Where do dunning emails send from",
      titleText: "Dunning emails keep sending from the notification service",
      summaryText:
        "Dunning stays on the notification service so failed payments reuse the delivery and retry rules we already run.",
      resolvedBy: { firstName: "Tomas", lastName: "Brandt" },
      resolvedAt: Date.UTC(2026, 1, 2),
      replyCount: 7,
    }),
    decisionFixture({
      decisionId: "decision-3",
      postId: "post-18",
      circle: { name: "Growth", emoji: "📈", slug: "growth" },
      postTitle: "Pricing page copy before a plan change",
      titleText: "Plan changes wait for a pricing page copy review",
      summaryText:
        "Every plan change ships after growth reviews the pricing page copy, so the page and the invoice never disagree.",
      resolvedBy: { firstName: "Ines", lastName: "Duarte" },
      resolvedAt: Date.UTC(2026, 0, 8),
      replyCount: 5,
    }),
  ];

  const SIMILAR_HITS: SimilarConversationHit[] = [
    {
      id: "post-31",
      betterTitle: "Who sends the failed payment email",
      titleWithoutMarkdown: "Who sends the failed payment email",
      circle: { emoji: "🧾", id: "team-1", name: "Platform", slug: "platform" },
      _rankingScore: 0.82,
    },
    {
      id: "post-44",
      betterTitle: "Invoicing moved and nobody told support",
      titleWithoutMarkdown: "Invoicing moved and nobody told support",
      circle: { emoji: "🛟", id: "team-2", name: "Support", slug: "support" },
      _rankingScore: 0.71,
    },
    {
      id: "post-57",
      betterTitle: "Pricing page copy before the March plan change",
      titleWithoutMarkdown: "Pricing page copy before the March plan change",
      circle: { emoji: "📈", id: "team-3", name: "Growth", slug: "growth" },
      _rankingScore: 0.63,
    },
  ];

  const DRAFT_PARAGRAPHS = [
    "Invoicing moved to platform last week and the handover notes never made it out of the thread, so support is still guessing who to page when a payment fails.",
    "I want to write down where billing lives now, who owns the dunning emails, and what happens to the pricing page when a plan changes.",
    "If this is already settled somewhere, say so and I will link it instead of starting another thread about it.",
    "Otherwise I will draft the split tomorrow and put the owners next to each piece so the next person does not have to ask again.",
  ];
</script>

<script lang="ts">
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_COMPLETE, STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  const rowFor = (args: unknown) => {
    if (typeof args !== "object" || args === null) return undefined;
    if ("createdAfter" in args) return undefined;

    if ("decisionId" in args) {
      return DECISION_REVISIONS.find((revision) => revision.id === String(args.decisionId));
    }

    if ("postId" in args) {
      const revision = DECISION_REVISIONS.find((row) => row.postId === String(args.postId));

      return revision ? { id: revision.postId, currentDecision: revision } : undefined;
    }

    if ("memberId" in args) {
      return MEMBERS.find((member) => member.id === String(args.memberId));
    }

    return undefined;
  };

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: () => void, _options: unknown, args: unknown) => ({
      current: rowFor(args),
      details: STORY_COMPLETE,
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<Story name="Nothing settled">
  <div class={FRAME}>
    <BeforePostStrip
      targetCircleId={CIRCLE_ID}
      settled={{ decisions: [], owners: [] }}
      state="populated"
      query={QUERY}
      {ondismiss}
    />
  </div>
</Story>

<Story name="One decision">
  <div class={FRAME}>
    <BeforePostStrip
      targetCircleId={CIRCLE_ID}
      settled={ONE_DECISION}
      state="populated"
      query={QUERY}
      {ondismiss}
    />
  </div>
</Story>

<Story name="Three decisions">
  <div class={FRAME}>
    <BeforePostStrip
      targetCircleId={CIRCLE_ID}
      settled={THREE_DECISIONS}
      state="populated"
      query={QUERY}
      {ondismiss}
    />
  </div>
</Story>

<Story name="Settled on a call">
  <div class={FRAME}>
    <BeforePostStrip
      targetCircleId={CIRCLE_ID}
      settled={FROM_A_CALL}
      state="populated"
      query={QUERY}
      {ondismiss}
    />
  </div>
</Story>

<Story name="People only">
  <div class={FRAME}>
    <BeforePostStrip
      targetCircleId={CIRCLE_ID}
      settled={PEOPLE_ONLY}
      state="populated"
      query={QUERY}
      {ondismiss}
    />
  </div>
</Story>

<Story name="Decisions and people">
  <div class={FRAME}>
    <BeforePostStrip
      targetCircleId={CIRCLE_ID}
      settled={ONE_DECISION_AND_PEOPLE}
      state="populated"
      query={QUERY}
      {ondismiss}
    />
  </div>
</Story>

<Story name="Overflowing composer">
  <div class="flex min-h-screen items-center justify-center bg-background p-4">
    <div
      class="max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),48rem)] rounded-xl border border-border/70 bg-background p-3"
    >
      <div
        class="flex max-h-[calc(100dvh-3.5rem)] min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-none"
      >
        <div class="flex min-h-9 w-full items-center gap-2">
          <span
            class="inline-flex h-8 items-center rounded-full bg-muted/50 px-3 text-[13px] text-foreground"
          >
            🧾 Platform
          </span>
          <span class="ml-auto text-xs text-muted-foreground">Save as draft</span>
        </div>
        <div class="flex w-full min-w-0 flex-col overflow-x-hidden">
          <p class="mb-4 pl-2 text-xl font-semibold text-foreground">
            Where should billing live now that invoicing moved?
          </p>
          <div class="max-h-[60vh] w-full overflow-y-auto overscroll-none pl-2 pr-5">
            {#each DRAFT_PARAGRAPHS as paragraph (paragraph)}
              <p class="mb-3 text-sm leading-relaxed text-foreground">{paragraph}</p>
            {/each}
          </div>
        </div>
        <div class={HINTS_REGION}>
          <BeforePostStrip
            targetCircleId={CIRCLE_ID}
            settled={EVERYTHING}
            state="populated"
            query={QUERY}
            {ondismiss}
          />

          <SimilarConversations
            hits={SIMILAR_HITS}
            refreshFailed={false}
            teamId={CIRCLE_ID}
            onOpenConversation={() => undefined}
          />
        </div>
        <div class="flex w-full items-center justify-between gap-2">
          <span class="text-xs text-muted-foreground">Attach or react</span>
          <span
            class="inline-flex h-10 items-center rounded-md bg-brand-600 px-4 text-sm font-medium text-white"
          >
            Post
          </span>
        </div>
      </div>
    </div>
  </div>
</Story>
