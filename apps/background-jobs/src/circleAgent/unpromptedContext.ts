import type { MemoryScope } from "@reintersect/agent-memory";
import type { CircleAgentContext, CircleAgentMemory, CircleAgentReader } from "./contextTypes";
import type { LoadedDetection } from "./unpromptedMaterial";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload } from "./unpromptedTypes";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { documentNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet, Option, pipe, Ref, String } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { Audience } from "#ai/tools/audience";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { loadCircleAgentNotepad } from "#circleAgent/notepad/load";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { connectedCircleIds } from "#services/connectedCircles";
import { loadCircleAgentCapabilities } from "./capabilities";
import { CIRCLE_AUDIENCE_LIMIT } from "./circleAudience";
import { threadMaterial } from "./contextSource";
import { CircleAgentHandoff } from "./contextTypes";
import { loadCircleAgentEmoji, NO_CIRCLE_AGENT_EMOJI } from "./emojiContext";
import { circleMemoryScopes, prefetchCircleAgentMemories } from "./memoryPrefetch";
import { loadRequestImages } from "./requestImages";
import { loadCircleAgentRoster } from "./roster";
import { circleAgentThreadBrief } from "./threadBrief";
import { loadUnpromptedAnchor } from "./unpromptedAnchor";
import { loadUnpromptedHint } from "./unpromptedHint";
import { loadUnpromptedOrigin } from "./unpromptedOrigin";
import { anchorMessageIdOf, anchorPostIds } from "./unpromptedState";
import { unpromptedStoryLines } from "./unpromptedStories";

const UNPROMPTED_CIRCLE_SELECT = {
  id: true,
  orgId: true,
  name: true,
  slug: true,
  visibility: true,
  external: true,
  kind: true,
} as const;

interface ReaderAudienceOptions {
  readonly reader: CircleAgentReader;
  readonly pinned: ReadonlyArray<string>;
}

export const readerAudienceCircleIds = Effect.fn("circleAgent.unprompted.readerAudience")(
  function* ({ reader, pinned }: ReaderAudienceOptions) {
    const db = yield* PrismaService;

    const readable = yield* db.team.findMany({
      where: teamAccessibleBy(reader),
      orderBy: [{ head: { latestStreamEntryId: { sort: "desc", nulls: "last" } } }, { id: "asc" }],
      take: CIRCLE_AUDIENCE_LIMIT,
      select: { id: true },
    });
    const readableIds = Array.map(readable, ({ id }) => id);
    const pinnedReadable = yield* db.team.findMany({
      where: { AND: [teamAccessibleBy(reader), { id: { in: [...pinned] } }] },
      select: { id: true },
    });
    const first = Array.filter(pinned, (id) => Array.some(pinnedReadable, (row) => row.id === id));

    return pipe(
      Array.appendAll(first, Array.difference(readableIds, first)),
      Array.take(CIRCLE_AUDIENCE_LIMIT),
    );
  },
);

export interface LoadUnpromptedContextOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly detection: Option.Option<LoadedDetection>;
  readonly acceptsImages: boolean;
  readonly asOf: Date;
}

export const loadUnpromptedContext = Effect.fn("circleAgent.unprompted.loadContext")(function* ({
  turn,
  payload,
  detection,
  acceptsImages,
  asOf,
}: LoadUnpromptedContextOptions) {
  const db = yield* PrismaService;

  const { organizationId, circleId, anchor } = payload;
  const circle = yield* db.team
    .findFirst({
      where: { id: circleId, orgId: organizationId, kind: "chat", external: false },
      select: UNPROMPTED_CIRCLE_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable));
  const connected = yield* connectedCircleIds([circleId]);

  if (Option.isNone(circle) || HashSet.has(connected, circleId)) return Option.none();

  const reader: CircleAgentReader =
    circle.value.visibility === "private"
      ? circleAgentReader({ orgId: organizationId, grantCircleId: circleId })
      : circleAgentReader({ orgId: organizationId });
  const pinned = Array.dedupe([
    circleId,
    ...(anchor._tag === "Overlap" ? [anchor.otherTeamId] : []),
  ]);
  const [allowedCircleIds, publicScopes, capabilities, sensitiveValues] = yield* Effect.all(
    [
      readerAudienceCircleIds({ reader, pinned }),
      publicCircleMemoryScopes({ organizationId, circleId, connected: false }),
      loadCircleAgentCapabilities({ organizationId }),
      resolveSensitiveValues({ personalAvailable: false, user: reader }),
    ],
    { concurrency: "unbounded" },
  );
  const anchorPostId = Array.head(anchorPostIds(anchor));
  const anchorMessageId = anchorMessageIdOf(anchor);
  const conversationPostId = Option.getOrElse(anchorPostId, () => turn.plannedPostId);
  const audience = Audience.Circle({
    circleId,
    allowedCircleIds,
    sourcePostId: conversationPostId,
    sourceReplyId: anchorMessageId,
    publicMemoryScopes: publicScopes,
  });
  const anchored = yield* loadUnpromptedAnchor(anchor, { reader, audience, circleId, asOf });
  const origin = yield* loadUnpromptedOrigin({
    payload,
    detection,
    allowedCircleIds,
    otherBrief: Option.flatMap(anchored, ({ otherBrief }) => otherBrief),
  });
  const material = Option.all({ anchored, origin });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.circle_id": circleId,
    "circle_agent.audience_size": allowedCircleIds.length,
    "circle_agent.private_grant": reader.grantCircleId !== undefined,
    "circle_agent.anchor_found": Option.isSome(anchored),
    "circle_agent.origin_found": Option.isSome(origin),
  });

  if (Option.isNone(material)) return Option.none();

  const { brief, thread, windowImageIds } = material.value.anchored;
  const unprompted = material.value.origin;
  const mentionableIds = Array.map(unprompted.mentionable, ({ memberId }) => memberId);
  const noConnectedCircles = HashSet.empty<string>();
  const memoryQuery = unprompted.query;
  const memories = yield* Effect.if(
    capabilities.memory && String.isNonEmpty(String.trim(memoryQuery)),
    {
      onTrue: () =>
        prefetchCircleAgentMemories({
          subject: reader,
          circleId,
          connected: noConnectedCircles,
          publicScopes,
          query: memoryQuery,
          sensitiveValues,
        }),
      onFalse: () => Effect.succeed(Array.empty<CircleAgentMemory>()),
    },
  );
  const threadTexts = threadMaterial(thread);
  const [circleRoster, emoji, requestImages, notepad, hint, stories] = yield* Effect.all(
    [
      loadCircleAgentRoster({ circleId, priorityMemberIds: mentionableIds }),
      loadCircleAgentEmoji({
        orgId: organizationId,
        circleId,
        postId: conversationPostId,
        texts: [brief, ...threadTexts.texts],
        reactions: threadTexts.reactions,
      }).pipe(
        Effect.catchTag("PrismaConnectionError", (cause) =>
          Effect.logWarning("Continuing the unprompted turn without emoji context", {
            cause,
          }).pipe(Effect.as(NO_CIRCLE_AGENT_EMOJI)),
        ),
      ),
      loadRequestImages({
        content: documentNode(),
        threadImageIds: Option.match(thread, {
          onNone: () => [],
          onSome: ({ imageIds }) => imageIds,
        }),
        windowImageIds,
        audience,
        member: reader,
        acceptsImages,
      }),
      loadCircleAgentNotepad({
        organizationId,
        circleId,
        connected: false,
        asOf,
        anchors: { postId: anchorPostId, memberIds: mentionableIds },
      }),
      loadUnpromptedHint({ payload, asOf }),
      unpromptedStoryLines({ reader, audience, anchor }),
    ],
    { concurrency: "unbounded" },
  );
  const toolConversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make<ReadonlyArray<MemoryScope>>(
        circleMemoryScopes({ orgId: organizationId, circleId, connected: noConnectedCircles }),
      ),
      privateConversation: false,
      participantMemberIds: mentionableIds,
      assistantMessageId: yield* Ref.make(turn.messageId),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues,
      codingEnabled: false,
      connectedCircle: false,
      repositories: [],
    },
  };

  return Option.some<CircleAgentContext>({
    speaker: Option.none(),
    reader,
    unprompted: Option.some({
      origin: unprompted.origin,
      citations: unprompted.citations,
      mentionable: unprompted.mentionable,
      anchorPostId,
      anchorMessageId,
      hint,
    }),
    notepad,
    conversation: {
      postId: conversationPostId,
      title: promptContextValue(unprompted.title),
      circle: {
        id: circleId,
        name: promptContextValue(circle.value.name),
        slug: circle.value.slug,
        visibility: circle.value.visibility,
        external: circle.value.external,
      },
    },
    source: { replyId: Option.none(), text: "" },
    brief,
    thread,
    memories,
    stories,
    audience,
    toolConversation,
    capabilities: { ...capabilities, pin: false },
    emoji,
    roster: {
      ...circleRoster,
      members: Array.dedupeWith(
        [...unprompted.mentionable, ...circleRoster.members],
        (left, right) => left.memberId === right.memberId,
      ),
    },
    handoff: CircleAgentHandoff.None(),
    threadBrief: circleAgentThreadBrief({ thread, brief }),
    requestImages,
    checkBack: Option.none(),
    run: Option.none(),
    liveRun: Option.none(),
    agentReply: { replyId: turn.messageId, threadRootId: null },
    asOf,
  });
});
