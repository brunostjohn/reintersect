import type { Audience } from "#ai/tools/audience";
import type { CircleAgentReader, LoadedCircleAgentThread } from "./contextTypes";
import type { UnpromptedAnchor } from "./unpromptedTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, pipe } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_REPLY_SELECT,
  loadAgentMessages,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES } from "#ai/execute/budget";
import { loadPostBrief } from "#ai/execute/postBrief";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { SECTION_SEPARATOR } from "./promptMaterial";
import { loadCircleAgentThread } from "./transcript";
import { loadWindowImageIds, messageImageIds } from "./turnImages";

export const EMPTY_CHAT_BRIEF = "Nobody has written in this circle's chat yet.";

export interface UnpromptedAnchorMaterial {
  readonly brief: string;
  readonly thread: Option.Option<LoadedCircleAgentThread>;
  readonly windowImageIds: ReadonlyArray<string>;
  readonly otherBrief: Option.Option<string>;
}

interface AnchorScope {
  readonly reader: CircleAgentReader;
  readonly audience: Audience;
  readonly circleId: string;
  readonly asOf: Date;
}

interface PostBriefOptions extends AnchorScope {
  readonly postId: string;
  readonly focus: Option.Option<string>;
}

const postBrief = ({ reader, audience, asOf, postId, focus }: PostBriefOptions) =>
  loadPostBrief({
    audience,
    owner: reader,
    postId,
    asOf,
    focusReplyId: Option.getOrUndefined(focus),
    requesterMemberId: null,
    streamWindowBefore: Option.getOrUndefined(focus),
    surfaced: true,
  }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("PostBriefUnavailableError", () => Effect.succeed(Option.none<string>())),
  );

const threadAnchor = Effect.fn("circleAgent.unprompted.threadAnchor")(function* (
  options: PostBriefOptions,
) {
  const db = yield* PrismaService;

  const { postId, focus, audience, reader, circleId, asOf } = options;
  const brief = yield* postBrief(options);
  const anchorRow = yield* Effect.transposeMapOption(focus, (messageId) =>
    db.teamMessageBoardPostComment
      .findFirst({
        where: { ...PUBLISHED_COMMENT, id: messageId, postId },
        select: { repliesToId: true },
      })
      .pipe(Effect.map(Option.fromNullable)),
  ).pipe(Effect.map(Option.flatten));
  const thread = yield* Effect.transposeMapOption(
    Option.flatMapNullable(anchorRow, ({ repliesToId }) => repliesToId),
    (threadRootId) =>
      loadCircleAgentThread({
        postId,
        threadRootId,
        sourceReplyId: Option.getOrNull(focus),
        audience,
        viewer: reader,
      }),
  ).pipe(Effect.map(Option.flatten));
  const windowImageIds = yield* Effect.transposeMapOption(focus, (beforeMessageId) =>
    loadWindowImageIds({ teamId: circleId, beforeMessageId, asOf, sharedRepliesOnly: false }),
  );

  return Option.map(
    brief,
    (text): UnpromptedAnchorMaterial => ({
      brief: text,
      thread,
      windowImageIds: Option.getOrElse(windowImageIds, () => []),
      otherBrief: Option.none(),
    }),
  );
});

const recentChatAnchor = Effect.fn("circleAgent.unprompted.recentChat")(function* ({
  reader,
  audience,
  circleId,
  asOf,
}: AnchorScope) {
  const db = yield* PrismaService;

  const entries = yield* db.circleStreamEntry.findMany({
    where: {
      teamId: circleId,
      kind: "message",
      message: { is: { ...PUBLISHED_COMMENT, createdAt: { lte: asOf } } },
    },
    orderBy: { id: "desc" },
    take: EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES,
    select: { message: { select: AGENT_MESSAGE_REPLY_SELECT } },
  });
  const rows = pipe(
    entries,
    Array.filterMap(({ message }) => Option.fromNullable(message)),
    Array.reverse,
  );
  const messages = yield* loadAgentMessages({
    rows: Array.map(rows, replyMessageInput),
    audience,
    viewer: Option.some(reader),
    budget: AGENT_MESSAGE_BUDGETS.chatWindow,
    replyScope: { circleId, sharedOnly: false },
  });
  const brief = Array.match(messages, {
    onEmpty: () => EMPTY_CHAT_BRIEF,
    onNonEmpty: (present) =>
      Array.map(present, ({ header, body }) => `${header}\n${body}`).join(SECTION_SEPARATOR),
  });

  return Option.some<UnpromptedAnchorMaterial>({
    brief,
    thread: Option.none(),
    windowImageIds: messageImageIds(rows),
    otherBrief: Option.none(),
  });
});

const overlapAnchor = Effect.fn("circleAgent.unprompted.overlapAnchor")(function* (
  scope: AnchorScope & { readonly homePostId: string; readonly otherPostId: string },
) {
  const [home, other] = yield* Effect.all(
    [
      postBrief({ ...scope, postId: scope.homePostId, focus: Option.none() }),
      postBrief({ ...scope, postId: scope.otherPostId, focus: Option.none() }),
    ],
    { concurrency: 2 },
  );

  return Option.map(
    Option.all({ home, other }),
    (briefs): UnpromptedAnchorMaterial => ({
      brief: briefs.home,
      thread: Option.none(),
      windowImageIds: [],
      otherBrief: Option.some(briefs.other),
    }),
  );
});

export const loadUnpromptedAnchor = (anchor: UnpromptedAnchor, scope: AnchorScope) =>
  Match.value(anchor).pipe(
    Match.tagsExhaustive({
      Thread: ({ postId, anchorMessageId }) =>
        threadAnchor({ ...scope, postId, focus: anchorMessageId }),
      NewMessage: () => recentChatAnchor(scope),
      Overlap: ({ homePostId, otherPostId }) =>
        overlapAnchor({ ...scope, homePostId, otherPostId }),
    }),
  );
