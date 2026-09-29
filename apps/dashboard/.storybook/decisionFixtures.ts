export type DecisionStoryState =
  | "loading"
  | "error"
  | "unavailable"
  | "populated"
  | "long-history"
  | "superseded"
  | "successor-loading"
  | "successor-error"
  | "removed";

const NOW = new Date("2026-09-17T18:00:00.000Z").getTime();
const POST_ID = "post-resolved-decision-story";
const TEAM_ID = "team-resolved-decision-story";
const DECISION_ID = "decision-resolved-story";

const member = (id: string, firstName: string, lastName: string) => ({
  id: `member-${id}`,
  user: {
    id: `user-${id}`,
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    image: null,
  },
});

const resolver = member("austin", "Austin", "Powers");
const participant = member("morgan", "Morgan", "Lee");
const resolutionNote = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Austin will share the first runbook draft on Friday." }],
    },
  ],
};
const sourceRun = {
  id: "decision-run-resolved-story",
  postId: POST_ID,
  resultDecisionId: DECISION_ID,
  resolutionNote,
  commentCountAtResolve: 12,
};
const decisionDocument = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Ship a replication-lag alarm and document the manual reset path this sprint.",
        },
      ],
    },
    {
      type: "details",
      attrs: { open: false },
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "Context" }] },
        {
          type: "detailsContent",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "The team chose a small, observable recovery path before investing in full automation.",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
const decision = {
  id: DECISION_ID,
  postId: POST_ID,
  sourceRunId: sourceRun.id,
  titleText: "Ship a replication-lag alarm and a manual reset runbook",
  summaryText:
    "Page after two minutes of lag and document the manual reset so the failure is caught before customers report it.",
  document: decisionDocument,
  resolvedById: resolver.id,
  createdAt: NOW - 2 * 60 * 60 * 1000,
  updatedAt: NOW - 2 * 60 * 60 * 1000,
  resolvedBy: resolver,
  participants: [
    {
      id: "participant-morgan",
      decisionId: DECISION_ID,
      memberId: participant.id,
      member: participant,
    },
  ],
  sourceRun,
  resources: [
    {
      id: "decision-resource-issue",
      decisionId: DECISION_ID,
      organizationId: "organization-resolved-decision-story",
      provider: "Linear",
      externalRef: "linear:issue:PLT-418",
      connectorResourceId: "connector-resource-issue",
      label: "Write the manual replica reset runbook",
      url: "https://linear.app/reintersect/issue/PLT-418",
      citationCount: 2,
      coverage: "complete",
      unavailableReason: null,
      rank: 1,
      resource: {
        id: "connector-resource-issue",
        organizationId: "organization-resolved-decision-story",
        provider: "Linear",
        externalRef: "linear:issue:PLT-418",
        url: "https://linear.app/reintersect/issue/PLT-418",
        title: "Write the manual replica reset runbook",
        description: "",
        state: "In Progress",
        details: { _tag: "linear", kind: "issue", stateType: "started", stateColor: "#f2c94c" },
        syncedAt: NOW - 60 * 60 * 1000,
      },
    },
    {
      id: "decision-resource-pull-request",
      decisionId: DECISION_ID,
      organizationId: "organization-resolved-decision-story",
      provider: "Github",
      externalRef: "github:pr:reintersect/dashboard#1612",
      connectorResourceId: "connector-resource-pull-request",
      label: "Keep the replica lag alarm under two minutes",
      url: "https://github.com/reintersect/dashboard/pull/1612",
      citationCount: 0,
      coverage: "complete",
      unavailableReason: null,
      rank: 2,
      resource: {
        id: "connector-resource-pull-request",
        organizationId: "organization-resolved-decision-story",
        provider: "Github",
        externalRef: "github:pr:reintersect/dashboard#1612",
        url: "https://github.com/reintersect/dashboard/pull/1612",
        title: "Keep the replica lag alarm under two minutes",
        description: "",
        state: "open",
        details: { _tag: "github", kind: "pull_request" },
        syncedAt: NOW - 60 * 60 * 1000,
      },
    },
  ],
  post: {
    id: POST_ID,
    title: "Replication lag recovery",
    teamId: TEAM_ID,
    currentDecisionId: DECISION_ID,
    team: { name: "Engineering", emoji: "🛠️", slug: "engineering" },
  },
};
const longHistoryDecision = {
  ...decision,
  document: {
    type: "doc",
    content: [
      decisionDocument.content[0],
      ...Array.from({ length: 8 }, (_, index) => ({
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Historical rationale ${index + 1}: The team documented the tradeoff, owner, and recovery path so this decision remains useful months later.`,
          },
        ],
      })),
    ],
  },
};

const replacement = {
  ...decision,
  id: "replacement-decision",
  titleText: "Automate replication recovery",
  createdAt: NOW - 30 * 60 * 1000,
  post: { ...decision.post, currentDecisionId: "replacement-decision" },
};

export const decisionStoryRecord = (state: DecisionStoryState) => {
  if (state === "populated") return decision;
  if (state === "long-history") return longHistoryDecision;
  if (state === "superseded" || state === "successor-loading" || state === "successor-error") {
    return {
      ...decision,
      post: { ...decision.post, currentDecisionId: replacement.id, currentDecision: replacement },
    };
  }
  if (state === "removed")
    return { ...decision, post: { ...decision.post, currentDecisionId: null } };
  return undefined;
};

export const DECISION_STORY_IDS = { decisionId: DECISION_ID, postId: POST_ID, teamId: TEAM_ID };
export const DECISION_STORY_RESOLVER = resolver;
export const DECISION_STORY_REPLACEMENT = replacement;
