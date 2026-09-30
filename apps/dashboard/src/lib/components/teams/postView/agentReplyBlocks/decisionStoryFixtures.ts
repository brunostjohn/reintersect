// i18n-ignore-file: story fixture content standing in for decision run data
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  DECISION_STORY_IDS,
  DECISION_STORY_REPLACEMENT,
  decisionStoryRecord,
} from "$storybook/decisionFixtures.ts";

export type DecisionBlockStoryState =
  | "loading"
  | "error"
  | "unavailable"
  | "queued"
  | "gathering"
  | "extracting"
  | "composing"
  | "publishing"
  | "publishedLoading"
  | "published"
  | "publishedSuperseded"
  | "publishedRemoved"
  | "insufficient"
  | "insufficientGeneric"
  | "failed"
  | "superseded"
  | "cancelled"
  | "cancelledStillLatest";

export const DECISION_BLOCK_STORY_RUN_ID = "agentreplydecisionstoryrun";

const DECISION_BLOCK_STORY_NEWER_RUN_ID = "agentreplydecisionstorynewerrun";

export const DECISION_BLOCK_STORY_VIEWER_ID = "member-story";

export const DECISION_BLOCK_STORY_REQUESTER_FIRST_NAME = "Maya";

export const DECISION_BLOCK_STORY_TITLE = decisionStoryRecord("populated")?.titleText ?? "";

export const DECISION_BLOCK_STORY_FAILURE_REASON =
  "Nobody has said who owns the rollback yet, so there’s nothing to decide.";

const NOW = new Date("2026-09-27T10:00:00.000Z").getTime();

const member = (id: string, firstName: string, lastName: string) => ({
  id,
  userId: `user-${id}`,
  user: {
    id: `user-${id}`,
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    image: null,
    imageTransformedAt: null,
  },
});

const requester = member("member-maya", DECISION_BLOCK_STORY_REQUESTER_FIRST_NAME, "Okafor");
const viewer = member(DECISION_BLOCK_STORY_VIEWER_ID, "Austin", "Powers");

const PUBLISHED_STATES = new Set<DecisionBlockStoryState>([
  "publishedLoading",
  "published",
  "publishedSuperseded",
  "publishedRemoved",
]);

const runStatus = (state: DecisionBlockStoryState) => {
  switch (state) {
    case "queued":
    case "gathering":
    case "extracting":
    case "composing":
    case "publishing":
    case "failed":
    case "superseded":
      return state;
    case "cancelled":
    case "cancelledStillLatest":
      return "superseded";
    case "insufficient":
    case "insufficientGeneric":
      return "insufficient";
    default:
      return "published";
  }
};

const latestDecisionRunId = (state: DecisionBlockStoryState) => {
  switch (state) {
    case "superseded":
      return DECISION_BLOCK_STORY_NEWER_RUN_ID;
    case "cancelled":
      return null;
    default:
      return DECISION_BLOCK_STORY_RUN_ID;
  }
};

interface DecisionBlockStoryOptions {
  state: DecisionBlockStoryState;
  askedByViewer: boolean;
}

const runRow = ({ state, askedByViewer }: DecisionBlockStoryOptions) => {
  const requestedBy = askedByViewer ? viewer : requester;
  const published = PUBLISHED_STATES.has(state);

  return {
    id: DECISION_BLOCK_STORY_RUN_ID,
    postId: DECISION_STORY_IDS.postId,
    requestedByMemberId: requestedBy.id,
    commentCountAtResolve: 12,
    resultDecisionId: published ? DECISION_STORY_IDS.decisionId : null,
    resolutionNote: null,
    status: runStatus(state),
    failureReason: state === "insufficient" ? DECISION_BLOCK_STORY_FAILURE_REASON : null,
    completedAt: published ? NOW : null,
    createdAt: NOW - 40_000,
    updatedAt: NOW,
    requestedByMember: requestedBy,
    decision: published && state !== "publishedLoading" ? decisionRecord(state) : undefined,
    post: {
      id: DECISION_STORY_IDS.postId,
      title: "Replication lag recovery",
      teamId: DECISION_STORY_IDS.teamId,
      latestDecisionRunId: latestDecisionRunId(state),
      team: { id: DECISION_STORY_IDS.teamId, name: "Engineering", emoji: "🛠️", slug: "engineering" },
    },
  };
};

const runView = (options: DecisionBlockStoryOptions) => {
  switch (options.state) {
    case "loading":
      return { current: undefined, details: UNKNOWN };
    case "error":
      return { current: undefined, details: ERRORED };
    case "unavailable":
      return { current: undefined, details: COMPLETE };
    default:
      return { current: runRow(options), details: COMPLETE };
  }
};

const decisionRecord = (state: DecisionBlockStoryState) => {
  switch (state) {
    case "publishedSuperseded":
      return decisionStoryRecord("superseded");
    case "publishedRemoved":
      return decisionStoryRecord("removed");
    default:
      return decisionStoryRecord("populated");
  }
};

const decisionView = (state: DecisionBlockStoryState, args: unknown) => {
  if (state === "publishedLoading") return { current: undefined, details: UNKNOWN };

  const requested = (args as { decisionId?: string } | undefined)?.decisionId;

  return {
    current:
      requested === DECISION_STORY_REPLACEMENT.id
        ? DECISION_STORY_REPLACEMENT
        : decisionRecord(state),
    details: COMPLETE,
  };
};

interface DecisionBlockStoryViewOptions extends DecisionBlockStoryOptions {
  queryName: string | undefined;
  args: unknown;
}

export const decisionBlockStoryView = ({
  queryName,
  args,
  ...options
}: DecisionBlockStoryViewOptions) => {
  switch (queryName) {
    case "decisions.runById":
      return runView(options);
    case "decisions.byId":
      return decisionView(options.state, args);
    case "decisions.nextForPost":
      return {
        current: options.state === "publishedSuperseded" ? DECISION_STORY_REPLACEMENT : undefined,
        details: COMPLETE,
      };
    default:
      return { current: undefined, details: COMPLETE };
  }
};
