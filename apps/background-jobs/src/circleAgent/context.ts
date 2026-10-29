import type { MemoryScope } from "@reintersect/agent-memory";
import type { JSONContent } from "@tiptap/core";
import type {
  CircleAgentContextTurn,
  CircleAgentLiveRun,
  CircleAgentMemory,
  CircleAgentPromptedContext,
} from "./contextTypes";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Clock, Effect, HashSet, Option, pipe, Ref, Schema, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import {
  AGENT_MESSAGE_BUDGETS,
  documentMessageInput,
  loadAgentMessages,
} from "#ai/agentMessages/index";
import { loadPostBrief } from "#ai/execute/postBrief";
import { personLabel } from "#ai/execute/text";
import { promptContextValue } from "#ai/prompts/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { storyContextLines } from "#ai/storiesContext";
import { Audience } from "#ai/tools/audience";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { StoryContextSource } from "#ai/types";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { loadCircleAgentNotepad } from "#circleAgent/notepad/load";
import { loadRunReportForTurn, reportsRun } from "#circleAgent/runReport/context";
import { newestLiveRun } from "#circleChat/runSteer/liveRuns";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { connectedCircleIds } from "#services/connectedCircles";
import { circleAgentCanPin, loadCircleAgentCapabilities } from "./capabilities";
import { loadCircleAudience } from "./circleAudience";
import { loadCircleAgentSource, threadMaterial } from "./contextSource";
import { CircleAgentHandoff } from "./contextTypes";
import { loadCircleAgentEmoji, NO_CIRCLE_AGENT_EMOJI } from "./emojiContext";
import { loadCircleAgentHandoff } from "./handoffGate";
import { circleMemoryScopes, prefetchCircleAgentMemories } from "./memoryPrefetch";
import { allowsWrite, circleAgentModeTraits } from "./modes";
import { loadRequestImages } from "./requestImages";
import { loadCircleAgentRoster } from "./roster";
import { circleAgentThreadBrief } from "./threadBrief";
import { loadCircleAgentThread } from "./transcript";
import { loadWindowImageIds } from "./turnImages";

export class CircleAgentAccessLostError extends Schema.TaggedError<CircleAgentAccessLostError>()(
  "CircleAgentAccessLostError",
  {
    postId: Schema.String,
    memberId: Schema.NullOr(Schema.String),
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

  const orgId = turn.organizationId;
  const lost = (reason: CircleAgentAccessLostError["reason"]) =>
    new CircleAgentAccessLostError({
      postId: turn.postId,
      memberId: Option.getOrNull(Option.map(turn.requester, (requester) => requester.memberId)),
      reason,
    });
  const memberId = yield* Option.match(turn.requester, {
    onNone: () => Effect.fail(lost("member-inactive")),
    onSome: (requester) => Effect.succeed(requester.memberId),
  });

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
        team: { select: { id: true, name: true, slug: true, visibility: true, external: true } },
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
  const run = yield* loadRunReportForTurn(turn);

  if (reportsRun(turn) && Option.isNone(run)) return yield* lost("source-missing");

  const voiceMemos = yield* documentVoiceMemoTexts({
    organizationId: orgId,
    documents: [document.content],
  });
  const [plainSource, capabilities, pin, sensitiveValues, asOf, connected] = yield* Effect.all(
    [
      convertToPlainText(document.type, document.content, { voiceMemos }),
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
    onNone: () =>
      Option.match(run, {
        onNone: () => plainSource,
        onSome: ({ task }) => task,
      }),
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

  const streamWindowBefore = Option.filter(
    sourceReplyId,
    () => Option.isNone(checkBack) && Option.isNone(run),
  );
  const liveRunLoad = Effect.if(allowsWrite(circleAgentModeTraits(turn.trigger), "steer"), {
    onTrue: () => newestLiveRun(turn.postId),
    onFalse: () => Effect.succeed(Option.none<CircleAgentLiveRun>()),
  });
  const [brief, thread, participantRows, memories, handoff, requestMessages, liveRun] =
    yield* Effect.all(
      [
        loadPostBrief({
          audience,
          owner: { memberId, orgId },
          postId: turn.postId,
          asOf,
          focusReplyId: Option.getOrUndefined(sourceReplyId),
          requesterMemberId: memberId,
          sharedRepliesOnly: connectedCircle,
          streamWindowBefore: Option.getOrUndefined(streamWindowBefore),
          surfaced: true,
        }).pipe(Effect.catchTag("PostBriefUnavailableError", ({ reason }) => lost(reason))),
        Effect.transposeMapOption(Option.fromNullable(threadRootId), (rootId) =>
          loadCircleAgentThread({
            postId: turn.postId,
            threadRootId: rootId,
            sourceReplyId: Option.getOrNull(sourceReplyId),
            audience,
            viewer: subject,
          }),
        ).pipe(Effect.map(Option.flatten)),
        db.teamMessageBoardPostComment.findMany({
          where: { ...PUBLISHED_COMMENT, postId: turn.postId, author: { kind: "member" } },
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
        loadAgentMessages({
          rows: [
            documentMessageInput({
              id: Option.getOrElse(sourceReplyId, () => turn.postId),
              origin: Option.isSome(sourceReplyId) ? "reply" : "post",
              postId: turn.postId,
              content: document.content,
              authorName: personLabel(member.user),
              createdAt: asOf,
            }),
          ],
          audience,
          viewer: Option.some(subject),
          budget: AGENT_MESSAGE_BUDGETS.request,
        }),
        liveRunLoad,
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
  const requestText = Option.match(Array.head(requestMessages), {
    onNone: () => "",
    onSome: ({ body }) => body,
  });
  const material = threadMaterial(thread);

  const windowImageIds = yield* Effect.transposeMapOption(
    Option.filter(streamWindowBefore, () => acceptsImages),
    (beforeMessageId) =>
      loadWindowImageIds({
        teamId: post.team.id,
        beforeMessageId,
        asOf,
        sharedRepliesOnly: connectedCircle,
      }),
  );
  const requestImagesLoad = loadRequestImages({
    content: document.content,
    threadImageIds: Option.match(thread, { onNone: () => [], onSome: ({ imageIds }) => imageIds }),
    windowImageIds: Option.getOrElse(windowImageIds, () => []),
    audience,
    member: subject,
    acceptsImages,
  });
  const notepadLoad = loadCircleAgentNotepad({
    organizationId: orgId,
    circleId: post.team.id,
    connected: connectedCircle,
    asOf,
    anchors: { postId: Option.some(turn.postId), memberIds: participantMemberIds },
  });
  const [roster, emoji, requestImages, notepad, stories] = yield* Effect.all(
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
      notepadLoad,
      storyContextLines({
        reader: subject,
        audience,
        source: StoryContextSource.Conversation({ conversationId: turn.postId }),
      }),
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
    "circle_agent.run_report": Option.isSome(run),
    "circle_agent.live_run": Option.isSome(liveRun),
  });

  const asker = {
    memberId,
    userId: member.userId,
    orgId,
    name: personLabel(member.user),
    timeZone: member.timeZone,
  };

  return {
    member: asker,
    speaker: Option.some(asker),
    reader: subject,
    unprompted: Option.none(),
    notepad,
    conversation: {
      postId: turn.postId,
      title: promptContextValue(agentDocToMarkdown(post.title as JSONContent)),
      circle: {
        id: post.team.id,
        name: promptContextValue(post.team.name),
        slug: post.team.slug,
        visibility: post.team.visibility,
        external: post.team.external,
      },
    },
    source: { replyId: sourceReplyId, text: requestText },
    brief,
    thread,
    memories,
    stories,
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
    run,
    liveRun,
    agentReply: { replyId: turn.agentReplyId, threadRootId },
    asOf,
  } satisfies CircleAgentPromptedContext;
});
