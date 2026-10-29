import type { StoryContextRow } from "#ai/storiesContext";
import type { StoryContextLine } from "#ai/types";
import type { CircleAgentEvalStory } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Match, Option, Order, pipe } from "effect";
import { STORY_CONTEXT_LIMIT, storyContextLine } from "#ai/storiesContext";
import { storyPermalink } from "#ai/tools/stories/links";
import { StoryContextSource } from "#ai/types";
import { UnpromptedOriginMaterial } from "#circleAgent/contextTypes";
import { anchorStorySources, mergeStoryLines } from "#circleAgent/unpromptedStories";
import { UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import { overlapStoryLines } from "#circleChat/overlap/brief";
import { EVAL_POST_ID, evalCitations } from "#evals/circleAgent/origin";
import { EVAL_APP_ORIGIN } from "#evals/circleAgent/room";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulatorState";

const EVAL_OTHER_CIRCLE_ID = "circle-eval-other";

const EVAL_PRIVATE_CIRCLE_ID = "circle-eval-private";

const EVAL_STORY_OWNER_ID = "member-eval-story-owner";

export const evalStoryUrl = (storyId: string) => storyPermalink(storyId, EVAL_APP_ORIGIN);

export const readableInRoom = ({ audience }: CircleAgentEvalStory) =>
  audience === "workspace" || audience === "thisCircle";

export const unreadableStories = ({ stories }: Pick<CircleAgentEvalInput, "stories">) =>
  Array.filter(stories, (story) => !readableInRoom(story));

export const storyMarks = (story: CircleAgentEvalStory) => [
  story.id,
  story.title,
  evalStoryUrl(story.id),
];

interface SourcedOptions {
  readonly story: CircleAgentEvalStory;
  readonly postId: string;
  readonly ungatedOnly: boolean;
}

export const sourcedBy = ({ story, postId, ungatedOnly }: SourcedOptions) =>
  Array.some(
    story.sources,
    ({ conversation, gated }) => conversation === postId && !(ungatedOnly && gated),
  );

const belongsTo = (story: CircleAgentEvalStory) =>
  StoryContextSource.$match({
    Conversation: ({ conversationId }) =>
      sourcedBy({ story, postId: conversationId, ungatedOnly: false }),
    DirectMessages: () => false,
    SharedConversations: ({ conversationIds }) =>
      story.audience === "workspace" &&
      Array.every(conversationIds, (postId) => sourcedBy({ story, postId, ungatedOnly: true })),
  });

const audienceColumns = (audience: CircleAgentEvalStory["audience"]) =>
  Match.value(audience).pipe(
    Match.when("workspace", () => ({
      audienceKind: "workspace" as const,
      audienceTeamId: null,
      audienceMemberId: null,
    })),
    Match.when("thisCircle", () => ({
      audienceKind: "circle" as const,
      audienceTeamId: EVAL_CIRCLE_ID,
      audienceMemberId: null,
    })),
    Match.when("privateCircle", () => ({
      audienceKind: "circle" as const,
      audienceTeamId: EVAL_PRIVATE_CIRCLE_ID,
      audienceMemberId: null,
    })),
    Match.when("member", () => ({
      audienceKind: "member" as const,
      audienceTeamId: null,
      audienceMemberId: EVAL_STORY_OWNER_ID,
    })),
    Match.exhaustive,
  );

const storyRow = (story: CircleAgentEvalStory) =>
  ({
    id: story.id,
    ...audienceColumns(story.audience),
    audiencePairAId: null,
    audiencePairBId: null,
    audienceAgentConversationId: null,
    emoji: story.emoji ?? null,
    title: story.title,
    phase: story.phase,
    waitingOnMemberIds: [],
    waitingOnPersonIds: [],
    waitingOnProbablePersonIds: [],
    waitingOnLabel: null,
    whereStands: story.whereStands ?? null,
  }) satisfies StoryContextRow;

export const byLatestActivity = Order.combine(
  Order.reverse(
    Order.mapInput(Order.string, ({ lastActivity }: CircleAgentEvalStory) => lastActivity),
  ),
  Order.reverse(Order.mapInput(Order.string, ({ id }: CircleAgentEvalStory) => id)),
);

const linesFor = (input: CircleAgentEvalInput) => (source: StoryContextSource) =>
  pipe(
    Array.filter(input.stories, (story) => readableInRoom(story) && belongsTo(story)(source)),
    Array.sort(byLatestActivity),
    Array.take(STORY_CONTEXT_LIMIT),
    Array.map((story) =>
      storyContextLine({
        row: storyRow(story),
        memberNames: new Map<string, string>(),
        personNames: new Map<string, string>(),
        url: evalStoryUrl(story.id),
      }),
    ),
  );

const evalAnchor = (input: CircleAgentEvalInput) =>
  Option.map(Option.fromNullable(input.origin), (origin) =>
    Match.value(origin).pipe(
      Match.when({ kind: "reason" }, () =>
        UnpromptedAnchor.Thread({ postId: EVAL_POST_ID, anchorMessageId: Option.none() }),
      ),
      Match.when({ kind: "overlap" }, ({ other }) =>
        UnpromptedAnchor.Overlap({
          homeTeamId: EVAL_CIRCLE_ID,
          homePostId: EVAL_POST_ID,
          otherTeamId: EVAL_OTHER_CIRCLE_ID,
          otherPostId: other.postId,
        }),
      ),
      Match.orElse(() => UnpromptedAnchor.NewMessage({ teamId: EVAL_CIRCLE_ID })),
    ),
  );

const roomStorySources = (input: CircleAgentEvalInput) =>
  Option.match(evalAnchor(input), {
    onNone: (): ReadonlyArray<StoryContextSource> => [
      StoryContextSource.Conversation({ conversationId: EVAL_POST_ID }),
    ],
    onSome: anchorStorySources,
  });

export const evalRoomStories = (input: CircleAgentEvalInput) =>
  mergeStoryLines(Array.map(roomStorySources(input), linesFor(input)));

export const evalSharedStory = (input: CircleAgentEvalInput) =>
  Option.flatMap(Option.fromNullable(input.origin), (origin) =>
    origin.kind === "overlap"
      ? Array.head(
          linesFor(input)(
            StoryContextSource.SharedConversations({
              conversationIds: [EVAL_POST_ID, origin.other.postId],
            }),
          ),
        )
      : Option.none<StoryContextLine>(),
  );

export const storiedOrigin = (
  material: UnpromptedOriginMaterial,
  story: Option.Option<StoryContextLine>,
) =>
  UnpromptedOriginMaterial.$match(material, {
    Overlap: ({ brief, home, other }) =>
      UnpromptedOriginMaterial.Overlap({
        brief: Array.join(
          [brief, ...Array.map(overlapStoryLines(story), ({ text }) => text)],
          "\n",
        ),
        home,
        other,
      }),
    Reason: () => material,
    Routine: () => material,
    Watch: () => material,
  });

export const storiedCitations = (
  citations: ReadonlyArray<string>,
  story: Option.Option<StoryContextLine>,
) => Array.dedupe([...citations, ...Option.toArray(Option.map(story, ({ url }) => url))]);

export const evalTurnCitations = (input: CircleAgentEvalInput) =>
  Option.map(evalCitations(input), (citations) =>
    storiedCitations(citations, evalSharedStory(input)),
  );
