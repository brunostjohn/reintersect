import type { MemoryScope, MemorySubject } from "@reintersect/agent-memory";
import type { JSONContent } from "@tiptap/core";
import type {
  CircleAgentCapabilities,
  CircleAgentContext,
  CircleAgentContextTurn,
  CircleAgentMemory,
} from "./contextTypes";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { redactSecrets } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Clock, Duration, Effect, Option, pipe, Ref, Schema, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { loadPostBrief } from "#ai/execute/postBrief";
import { personLabel } from "#ai/execute/text";
import { promptContextValue, promptMemoryText } from "#ai/prompts/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { Audience } from "#ai/tools/audience";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { memoryExtrasEnabled } from "#memory/extrasFlag";
import { evaluateOrganizationFlag, memoryEnabled } from "#memory/flag";
import { loadCircleAudience } from "./circleAudience";
import { loadCircleAgentThread } from "./transcript";

export const CIRCLE_AGENT_MEMORY_LIMIT = 6;

export const CIRCLE_AGENT_MEMORY_TIMEOUT = Duration.seconds(3);

const CIRCLE_AGENT_MEMORY_HOPS = 1;

const MEMORY_QUERY_MAX_CHARS = 500;

const DECISIONS_FLAG = "decisions";

export class CircleAgentAccessLostError extends Schema.TaggedError<CircleAgentAccessLostError>()(
  "CircleAgentAccessLostError",
  {
    postId: Schema.String,
    memberId: Schema.String,
    reason: Schema.Literal("member-inactive", "access-revoked", "post-missing", "source-missing"),
  },
) {}

interface CapabilityOptions {
  readonly organizationId: string;
  readonly userId: string;
}

export const loadCircleAgentCapabilities = Effect.fn("circleAgent.capabilities")(function* (
  options: CapabilityOptions,
) {
  const [memory, memoryExtras, decisions] = yield* Effect.all(
    [
      memoryEnabled(options),
      memoryExtrasEnabled(options),
      evaluateOrganizationFlag({ flag: DECISIONS_FLAG, ...options }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    memory,
    memoryExtras: memory && memoryExtras,
    decisions,
  } satisfies CircleAgentCapabilities;
});

interface CircleMemoryScopesOptions {
  readonly orgId: string;
  readonly circleId: string;
}

const circleMemoryScopes = ({ orgId, circleId }: CircleMemoryScopesOptions) =>
  [
    { kind: "circle", organizationId: orgId, teamId: circleId },
    { kind: "workspace", organizationId: orgId },
  ] satisfies ReadonlyArray<MemoryScope>;

interface PrefetchMemoriesOptions {
  readonly subject: MemorySubject;
  readonly circleId: string;
  readonly query: string;
  readonly sensitiveValues: ReadonlyArray<string>;
}

const prefetchMemories = ({ subject, circleId, query, sensitiveValues }: PrefetchMemoriesOptions) =>
  Effect.gen(function* () {
    const agentMemory = yield* AgentMemory;

    const memories = yield* agentMemory.retrieve({
      entityIndex: false,
      hops: CIRCLE_AGENT_MEMORY_HOPS,
      limit: CIRCLE_AGENT_MEMORY_LIMIT,
      query: query.slice(0, MEMORY_QUERY_MAX_CHARS),
      scopes: circleMemoryScopes({ orgId: subject.orgId, circleId }),
      subject,
    });

    return pipe(
      Array.take(memories, CIRCLE_AGENT_MEMORY_LIMIT),
      Array.map(
        (memory): CircleAgentMemory => ({
          text: promptMemoryText(redactSecrets(memory.text, sensitiveValues)),
          date: memory.createdAt,
        }),
      ),
    );
  }).pipe(
    Effect.timeout(CIRCLE_AGENT_MEMORY_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Continuing the circle agent turn without prefetched memory", {
        cause,
        circleId,
      }).pipe(Effect.as(Array.empty<CircleAgentMemory>())),
    ),
    Effect.withSpan("circleAgent.prefetchMemories"),
  );

interface LoadCircleAgentContextOptions {
  readonly turn: CircleAgentContextTurn;
}

export const loadCircleAgentContext = Effect.fn("circleAgent.loadContext")(function* ({
  turn,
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
      select: { userId: true, user: { select: { firstName: true, lastName: true } } },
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
  const sourceReplyId = Option.fromNullable(turn.sourceReplyId);
  const sourceDocument = yield* Effect.transposeMapOption(sourceReplyId, (replyId) =>
    db.teamMessageBoardPostComment
      .findFirst({ where: { id: replyId, postId: turn.postId }, select: { content: true } })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.flatMap(
          Option.match({
            onNone: () => lost("source-missing"),
            onSome: ({ content }) => Effect.succeed(content),
          }),
        ),
      ),
  ).pipe(
    Effect.map(
      Option.match({
        onNone: () => ({ type: "posts" as const, content: post.content }),
        onSome: (content) => ({ type: "comments" as const, content }),
      }),
    ),
  );

  const [sourceText, capabilities, sensitiveValues, asOf] = yield* Effect.all(
    [
      convertToPlainText(sourceDocument.type, sourceDocument.content as JSONContent),
      loadCircleAgentCapabilities({ organizationId: orgId, userId: member.userId }),
      resolveSensitiveValues({ personalAvailable: false, user: subject }),
      Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis))),
    ],
    { concurrency: "unbounded" },
  );

  const prefetchedMemories = Effect.if(
    capabilities.memory && String.isNonEmpty(String.trim(sourceText)),
    {
      onTrue: () =>
        prefetchMemories({ subject, circleId: post.team.id, query: sourceText, sensitiveValues }),
      onFalse: () => Effect.succeed(Array.empty<CircleAgentMemory>()),
    },
  );

  const [brief, thread, allowedCircleIds, participantRows, memories] = yield* Effect.all(
    [
      loadPostBrief({
        owner: { memberId, orgId },
        postId: turn.postId,
        asOf,
        focusReplyId: turn.sourceReplyId ?? undefined,
        requesterMemberId: memberId,
      }).pipe(Effect.catchTag("PostBriefUnavailableError", ({ reason }) => lost(reason))),
      Effect.transposeMapOption(Option.fromNullable(turn.threadRootId), (threadRootId) =>
        loadCircleAgentThread({
          postId: turn.postId,
          threadRootId,
          sourceReplyId: turn.sourceReplyId,
        }),
      ).pipe(Effect.map(Option.flatten)),
      loadCircleAudience({ circleId: post.team.id, orgId }),
      db.teamMessageBoardPostComment.findMany({
        where: { postId: turn.postId, author: { kind: "member" } },
        distinct: ["authorId"],
        select: { author: { select: { memberId: true } } },
      }),
      prefetchedMemories,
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
  const toolConversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make<ReadonlyArray<MemoryScope>>(
        circleMemoryScopes({ orgId, circleId: post.team.id }),
      ),
      privateConversation: false,
      participantMemberIds,
      assistantMessageId: yield* Ref.make(turn.agentReplyId),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues,
      codingEnabled: false,
      repositories: [],
    },
  };

  yield* Effect.annotateCurrentSpan({
    "circle_agent.circle_id": post.team.id,
    "circle_agent.audience_size": allowedCircleIds.length,
    "circle_agent.memory_count": memories.length,
    "circle_agent.has_thread": Option.isSome(thread),
  });

  return {
    member: { memberId, userId: member.userId, orgId, name: personLabel(member.user) },
    conversation: {
      postId: turn.postId,
      title: promptContextValue(agentDocToMarkdown(post.title as JSONContent)),
      circle: {
        id: post.team.id,
        name: promptContextValue(post.team.name),
        slug: post.team.slug,
      },
    },
    source: { replyId: sourceReplyId, text: sourceText },
    brief,
    thread,
    memories,
    audience: Audience.Circle({
      circleId: post.team.id,
      allowedCircleIds,
      sourcePostId: turn.postId,
      sourceReplyId,
    }),
    toolConversation,
    capabilities,
  } satisfies CircleAgentContext;
});
