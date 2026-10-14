<script module lang="ts">
  import type { DecisionRunStatus } from "@reintersect/decisions/utils";
  import type { Snippet } from "svelte";
  import type { DecisionPublicLink } from "./decisionBlockContext.svelte";
  import type { PostDecisionModel } from "./postDecisionState.svelte";
  import type { DecisionRunRecord, PublishedDecisionRecord } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionBlockView from "./DecisionBlockView.svelte";

  type StoryState =
    | "loading"
    | "empty"
    | "queued"
    | "gathering"
    | "extracting"
    | "composing"
    | "insufficient"
    | "failed"
    | "published"
    | "updating";

  interface StoryArgs {
    state: StoryState;
    withResolutionNote: boolean;
  }

  const NOW = new Date("2026-08-24T18:00:00.000Z").getTime();
  const POST_ID = "post-decision-story";

  const user = (id: string, firstName: string, lastName: string) => ({
    id: `user-${id}`,
    name: `${firstName} ${lastName}`,
    email: `${id}@example.com`,
    emailVerified: true,
    image: null,
    imageTransformedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    stripeCustomerId: null,
    role: null,
    banned: null,
    banReason: null,
    banExpires: null,
    twoFactorEnabled: null,
    normalizedEmail: null,
    firstName,
    lastName,
    productsUsed: [],
  });

  const member = (id: string, firstName: string, lastName: string) => ({
    id: `member-${id}`,
    organizationId: "organization-story",
    userId: `user-${id}`,
    role: "member",
    subtitle: null,
    teamId: null,
    slug: null,
    timeZone: null,
    deactivated: false,
    agentInitiationsEnabled: true,
    setupChecklistDismissedAt: null,
    setupChecklistCompletedAt: null,
    setupSkippedItems: [],
    presenceOverride: null,
    presenceOverrideUntil: null,
    customStatusEmoji: null,
    customStatusText: null,
    customStatusUntil: null,
    dndCallsRing: true,
    inCallSince: null,
    sortName: `${firstName} ${lastName}`.toLowerCase(),
    createdAt: NOW,
    updatedAt: NOW,
    user: user(id, firstName, lastName),
  });

  const requester = member("austin", "Austin", "Powers");
  const fabia = member("fabia", "Fabia", "Becaus");
  const bruno = member("bruno", "Bruno", "St John");
  const resolutionNote = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Use the two-minute threshold for launch. Austin owns the first runbook draft.",
          },
        ],
      },
    ],
  };
  const sourceRun = {
    id: "decision-run-published",
    postId: POST_ID,
    requestedByMemberId: requester.id,
    commentCountAtResolve: 15,
    resultDecisionId: "decision-story-published",
    resolutionNote,
    status: "published",
    failureReason: null,
    completedAt: NOW - 2 * 60 * 60 * 1000,
    createdAt: NOW - 2 * 60 * 60 * 1000,
    updatedAt: NOW - 2 * 60 * 60 * 1000,
  } satisfies NonNullable<PublishedDecisionRecord["sourceRun"]>;
  const decision = {
    id: "decision-story-published",
    postId: POST_ID,
    sourceRunId: sourceRun.id,
    titleText: "Ship a replication-lag alarm and a manual reset runbook this sprint",
    document: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "A replica-cache drift left workspaces without sync updates and no internal signal. The team will page after two minutes of lag and document the manual reset so the failure is caught before customers report it.",
            },
          ],
        },
        {
          type: "details",
          attrs: { open: false },
          content: [
            {
              type: "detailsSummary",
              content: [{ type: "text", text: "Context" }],
            },
            {
              type: "detailsContent",
              content: [
                {
                  type: "heading",
                  attrs: { level: 3 },
                  content: [{ type: "text", text: "Incident specifics" }],
                },
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: "The replica cache drifted from the source of truth for eleven minutes, leaving affected workspaces without sync updates.",
                    },
                  ],
                },
                {
                  type: "heading",
                  attrs: { level: 3 },
                  content: [{ type: "text", text: "Detection gap" }],
                },
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: "No internal alert covered sustained replica lag, so the team learned about the outage from customer reports.",
                    },
                  ],
                },
                {
                  type: "heading",
                  attrs: { level: 3 },
                  content: [{ type: "text", text: "Rationale and tradeoffs" }],
                },
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: "A two-minute threshold catches material lag without paging on ordinary replication jitter, while the manual runbook provides a recovery path before automation is ready.",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    summaryText: "Add a replication-lag alarm and document the manual reset.",
    crossable: false,
    resolvedById: requester.id,
    createdAt: NOW - 2 * 60 * 60 * 1000,
    updatedAt: NOW - 2 * 60 * 60 * 1000,
    sourceRun,
    resolvedBy: requester,
    resources: [],
    participants: [
      {
        id: "participant-fabia",
        decisionId: "decision-story-published",
        memberId: fabia.id,
        role: "contributor",
        rank: 0,
        member: fabia,
      },
      {
        id: "participant-bruno",
        decisionId: "decision-story-published",
        memberId: bruno.id,
        role: "contributor",
        rank: 1,
        member: bruno,
      },
      {
        id: "participant-austin",
        decisionId: "decision-story-published",
        memberId: requester.id,
        role: "contributor",
        rank: 2,
        member: requester,
      },
    ],
  } satisfies PublishedDecisionRecord;

  const failureReason = (state: StoryState) => {
    if (state === "insufficient") {
      return "The conversation surfaced several options, but no clear choice was made.";
    }
    if (state === "failed") return "We couldn't finish this decision. Try again in a moment.";

    return null;
  };

  const run = (state: StoryState) => {
    if (state === "published" || state === "loading" || state === "empty") return null;
    const status = state === "updating" ? "gathering" : state;

    return {
      id: `decision-run-${state}`,
      postId: POST_ID,
      requestedByMemberId: requester.id,
      commentCountAtResolve: 15,
      resultDecisionId: `decision-result-${state}`,
      resolutionNote: null,
      status: status satisfies DecisionRunStatus,
      failureReason: failureReason(state),
      completedAt: null,
      createdAt: NOW - 4 * 60 * 1000,
      updatedAt: NOW - 4 * 60 * 1000,
      requestedByMember: requester,
    } satisfies DecisionRunRecord;
  };

  const isFailed = (state: StoryState) => state === "failed" || state === "insufficient";
  const isPending = (state: StoryState) =>
    state !== "published" && state !== "loading" && state !== "empty" && !isFailed(state);
  const isDecided = (state: StoryState) => state === "published" || state === "updating";
  const decisionModel = (state: StoryState, withResolutionNote: boolean) =>
    ({
      decision: isDecided(state)
        ? {
            ...decision,
            sourceRun: {
              ...sourceRun,
              resolutionNote: withResolutionNote ? resolutionNote : null,
            },
          }
        : null,
      latestRun: run(state),
      enabled: true,
      loading: state === "loading",
      pending: isPending(state),
      failed: isFailed(state),
      decided: isDecided(state),
      removing: false,
      resolve: () => Promise.resolve(true),
      remove: () => Promise.resolve(true),
    }) satisfies PostDecisionModel;

  const publicLink = (shared: boolean): DecisionPublicLink => ({
    shared,
    shareable: true,
    open: () => undefined,
  });

  const { Story } = defineMeta<Snippet<[StoryArgs]> & StoryArgs, typeof DecisionBlockView>({
    title: "Dashboard/Decisions/Decision block",
    component: DecisionBlockView,
    args: {
      state: "gathering",
      withResolutionNote: true,
    },
    argTypes: {
      state: {
        control: "select",
        options: [
          "loading",
          "empty",
          "queued",
          "gathering",
          "extracting",
          "composing",
          "insufficient",
          "failed",
          "published",
          "updating",
        ] satisfies StoryState[],
      },
      withResolutionNote: {
        control: "boolean",
      },
    },
    parameters: {
      controls: {
        include: ["state", "withResolutionNote"],
      },
      layout: "fullscreen",
    },
  });
</script>

<script lang="ts">
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";

  setIsPhoneContext();
</script>

<Story name="Transition playground">
  {#snippet template({ state, withResolutionNote })}
    <div class="min-h-screen bg-background px-6 py-10 text-foreground">
      <div class="mx-auto max-w-3xl">
        <DecisionBlockView decisions={decisionModel(state, withResolutionNote)} />
      </div>
    </div>
  {/snippet}
</Story>

<Story name="Published, shared publicly">
  {#snippet template({ withResolutionNote })}
    <div class="min-h-screen bg-background px-6 py-10 text-foreground">
      <div class="mx-auto max-w-3xl">
        <Tooltip.Provider>
          <DecisionBlockView
            decisions={decisionModel("published", withResolutionNote)}
            publicLink={publicLink(true)}
          />
        </Tooltip.Provider>
      </div>
    </div>
  {/snippet}
</Story>

<Story name="Published, shareable">
  {#snippet template({ withResolutionNote })}
    <div class="min-h-screen bg-background px-6 py-10 text-foreground">
      <div class="mx-auto max-w-3xl">
        <DecisionBlockView
          decisions={decisionModel("published", withResolutionNote)}
          publicLink={publicLink(false)}
        />
      </div>
    </div>
  {/snippet}
</Story>
