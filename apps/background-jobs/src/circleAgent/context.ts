import type { MemoryScope } from "@reintersect/agent-memory";
import type { JSONContent } from "@tiptap/core";
import type {
  CircleAgentContext,
  CircleAgentContextTurn,
  CircleAgentMemory,
  CircleAgentRequestImage,
} from "./contextTypes";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Clock, Effect, HashSet, Option, pipe, Ref, Schema, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { loadPostBrief } from "#ai/execute/postBrief";
import { personLabel } from "#ai/execute/text";
import { promptContextValue } from "#ai/prompts/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { connectedCircleIds } from "#services/connectedCircles";
import { circleAgentCanPin, loadCircleAgentCapabilities } from "./capabilities";
import { loadCircleAudience } from "./circleAudience";
import { loadCircleAgentSource, threadMaterial } from "./contextSource";
import { CircleAgentHandoff } from "./contextTypes";
import { loadCircleAgentEmoji, NO_CIRCLE_AGENT_EMOJI } from "./emojiContext";
import { loadCircleAgentHandoff } from "./handoffGate";
import { circleMemoryScopes, prefetchCircleAgentMemories } from "./memoryPrefetch";
import { loadRequestImages } from "./requestImages";
import { loadCircleAgentRoster } from "./roster";
import { circleAgentThreadBrief } from "./threadBrief";
import { loadCircleAgentThread } from "./transcript";

export class CircleAgentAccessLostError extends Schema.TaggedError<CircleAgentAccessLostError>()(
  "CircleAgentAccessLostError",
  {
    postId: Schema.String,
    memberId: Schema.String,
    reason: Schema.Literal("member-inactive", "access-revoked", "post-missing", "source-missing"),
  },
) {}

interface LoadCircleAgentContextOptions {
  readonly turn: CircleAgentContextTurn;
  readonly acceptsImages?: boolean;
}

export const loadCircleAgentContext = Effect.fn("circleAgent.loadContext")(function* ({
  turn,
  acceptsImages = true,
}: LoadCircleAgentContextOptions) {
  const db = yield* PrismaService;

  const memberId = turn.triggeredByMemberId;
  const orgId = turn.organizationId;
  const lost = (reason: CircleAgentAccessLostError["reason"]) =>
    new CircleAgentAccessLostError({ postId: turn.postId, memberId, reason });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": turn.postId,
    "circle_agent.member_id": memberId,
  });

  const member = yield* db.member
    .findFirst({
      where: { id: memberId, organizationId: orgId, deactivated: false },
      select: {
        userId: true,
        timeZone: true,
        user: { select: { firstName: true, lastName: true } },
      },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({ onNone: () => lost("member-inactive"), onSome: Effect.succeed }),
      ),
    );
  const subject = { memberId, orgId, userId: member.userId };
  const post = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: turn.postId, team: teamAccessibleBy(subject) },
      select: {
        title: true,
        content: true,
        team: { select: { id: true, name: true, slug: true } },
        author: { select: { memberId: true } },
      },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({ onNone: () => lost("access-revoked"), onSome: Effect.succeed }),
      ),
    );
  const { checkBack, threadRootId, sourceReplyId, document } = yield* loadCircleAgentSource({
    turn,
    postContent: post.content,
  }).pipe(
    Effect.flatMap(Option.match({ onNone: () => lost("source-missing"), onSome: Effect.succeed })),
  );

  const [plainSource, capabilities, pin, sensitiveValues, asOf, connected] = yield* Effect.all(
    [
      convertToPlainText(document.type, document.content),
      loadCircleAgentCapabilities({ organizationId: orgId, userId: member.userId }),
      circleAgentCanPin({ circleId: post.team.id, memberId }),
      resolveSensitiveValues({ personalAvailable: false, user: subject }),
      Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis))),
      connectedCircleIds([post.team.id]),
    ],
    { concurrency: "unbounded" },
  );
  const connectedCircle = HashSet.has(connected, post.team.id);
  const publicScopes = yield* publicCircleMemoryScopes({
    organizationId: orgId,
    circleId: post.team.id,
    connected: connectedCircle,
  });
  const memoryQuery = Option.match(checkBack, {
    onNone: () => plainSource,
    onSome: ({ about }) => about,
  });

  const prefetchedMemories = Effect.if(
    capabilities.memory && String.isNonEmpty(String.trim(memoryQuery)),
    {
      onTrue: () =>
        prefetchCircleAgentMemories({
          subject,
          circleId: post.team.id,
          connected,
          publicScopes,
          query: memoryQuery,
          sensitiveValues,
        }),
      onFalse: () => Effect.succeed(Array.empty<CircleAgentMemory>()),
    },
  );

  const allowedCircleIds = yield* Effect.if(connectedCircle, {
    onTrue: () => Effect.succeed([post.team.id]),
    onFalse: () => loadCircleAudience({ circleId: post.team.id, orgId }),
  });
  const audience = Audience.Circle({
    circleId: post.team.id,
    allowedCircleIds,
    sourcePostId: turn.postId,
    sourceReplyId,
    publicMemoryScopes: publicScopes,
  });
  const circleWhere = yield* readableCircleWhere(subject).pipe(
    Effect.provideService(ToolAudience, audience),
  );

  const [brief, thread, participantRows, memories, handoff] = yield* Effect.all(
    [
      loadPostBrief({
        owner: { memberId, orgId },
        postId: turn.postId,
        asOf,
        focusReplyId: Option.getOrUndefined(sourceReplyId),
        requesterMemberId: memberId,
        sharedRepliesOnly: connectedCircle,
        streamWindowBefore: Option.getOrUndefined(
          Option.filter(sourceReplyId, () => Option.isNone(checkBack)),
        ),
        surfaced: { circleWhere },
      }).pipe(Effect.catchTag("PostBriefUnavailableError", ({ reason }) => lost(reason))),
      Effect.transposeMapOption(Option.fromNullable(threadRootId), (rootId) =>
        loadCircleAgentThread({
          organizationId: orgId,
          postId: turn.postId,
          threadRootId: rootId,
          sourceReplyId: Option.getOrNull(sourceReplyId),
          circleWhere,
        }),
      ).pipe(Effect.map(Option.flatten)),
      db.teamMessageBoardPostComment.findMany({
        where: { postId: turn.postId, author: { kind: "member" } },
        distinct: ["authorId"],
        select: { author: { select: { memberId: true } } },
      }),
      prefetchedMemories,
      Option.match(Option.fromNullable(threadRootId), {
        onNone: () => Effect.succeed(CircleAgentHandoff.None()),
        onSome: (rootId) =>
          loadCircleAgentHandoff({
            postId: turn.postId,
            threadRootId: rootId,
            requestReplyId: Option.getOrNull(sourceReplyId),
          }),
      }),
    ],
    { concurrency: "unbounded" },
  );

  const participantMemberIds = pipe(
    [
      memberId,
      post.author.memberId,
      ...Array.map(participantRows, ({ author }) => author.memberId),
    ],
    Array.filterMap(Option.fromNullable),
    Array.dedupe,
  );
  const requestText = agentDocToMarkdown(document.content);
  const material = threadMaterial(thread);

  const requestImagesLoad = Option.isSome(checkBack)
    ? Effect.succeed(Array.empty<CircleAgentRequestImage>())
    : loadRequestImages({
        content: document.content,
        audience,
        member: subject,
        acceptsImages,
      });
  const [roster, emoji, requestImages] = yield* Effect.all(
    [
      loadCircleAgentRoster({ circleId: post.team.id, priorityMemberIds: participantMemberIds }),
      loadCircleAgentEmoji({
        orgId,
        circleId: post.team.id,
        postId: turn.postId,
        texts: [brief, requestText, ...material.texts],
        reactions: material.reactions,
      }).pipe(
        Effect.catchTag("PrismaConnectionError", (cause) =>
          Effect.logWarning("Continuing the circle agent turn without emoji context", {
            cause,
          }).pipe(Effect.as(NO_CIRCLE_AGENT_EMOJI)),
        ),
      ),
      requestImagesLoad,
    ],
    { concurrency: "unbounded" },
  );
  const toolConversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make<ReadonlyArray<MemoryScope>>(
        circleMemoryScopes({ orgId, circleId: post.team.id, connected }),
      ),
      privateConversation: false,
      participantMemberIds,
      assistantMessageId: yield* Ref.make(turn.agentReplyId),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues,
      codingEnabled: false,
      connectedCircle,
      repositories: [],
    },
  };

  yield* Effect.annotateCurrentSpan({
    "circle_agent.circle_id": post.team.id,
    "circle_agent.audience_size": allowedCircleIds.length,
    "circle_agent.public_memory_scope_count": publicScopes.length,
    "circle_agent.memory_count": memories.length,
    "circle_agent.has_thread": Option.isSome(thread),
    "circle_agent.check_back": Option.isSome(checkBack),
  });

  return {
    member: {
      memberId,
      userId: member.userId,
      orgId,
      name: personLabel(member.user),
      timeZone: member.timeZone,
    },
    conversation: {
      postId: turn.postId,
      title: promptContextValue(agentDocToMarkdown(post.title as JSONContent)),
      circle: {
        id: post.team.id,
        name: promptContextValue(post.team.name),
        slug: post.team.slug,
      },
    },
    source: { replyId: sourceReplyId, text: requestText },
    brief,
    thread,
    memories,
    audience,
    toolConversation,
    capabilities: { ...capabilities, pin },
    emoji,
    roster,
    handoff,
    threadBrief: circleAgentThreadBrief({ thread, brief }),
    requestImages,
    checkBack: Option.map(checkBack, (promise) => ({
      checkBackId: promise.id,
      about: promise.about,
      promisedAt: promise.createdAt,
      dueAt: promise.dueAt,
    })),
    agentReply: { replyId: turn.agentReplyId, threadRootId },
    asOf,
  } satisfies CircleAgentContext;
});
