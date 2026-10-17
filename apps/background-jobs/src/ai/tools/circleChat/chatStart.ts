import type { ChatEntryRow } from "./chatRows";
import type { ChatReadFrom, ChatScope } from "./types";
import { PrismaService } from "@reintersect/database";
import { teamMemberReadState, teamMemberReadStateSelect } from "@reintersect/database/turnState";
import { Effect, Match, Option, pipe } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import {
  entryAnchor,
  entryKeyWhere,
  findChatEntry,
  sinceAnchor,
  watermarkAnchor,
} from "./chatWindow";
import {
  circleReadInput,
  entryVisibilityWhere,
  findCircleOrCurrent,
  readableChat,
} from "./circleAccess";
import { ChatAnchor, ChatMessageNotFoundError, ChatStart } from "./types";

export interface ChatStartOptions {
  readonly from: ChatReadFrom | undefined;
  readonly messageId: string | undefined;
  readonly since: Date | undefined;
}

export const chatStartOf = ({ from, messageId, since }: ChatStartOptions) => {
  const message = Option.map(Option.fromNullable(messageId), (id) =>
    ChatStart.Message({ messageId: id }),
  );
  const time = Option.map(Option.fromNullable(since), (value) => ChatStart.Time({ since: value }));
  const required = (start: Option.Option<ChatStart>, guidance: string) =>
    Option.match(start, {
      onNone: () => Effect.fail(circleReadInput(guidance)),
      onSome: Effect.succeed,
    });

  return Match.value(from).pipe(
    Match.when("latest", () => Effect.succeed(ChatStart.Latest())),
    Match.when("lastRead", () => Effect.succeed(ChatStart.LastRead())),
    Match.when("time", () => required(time, "from time needs since, an ISO 8601 time.")),
    Match.when("message", () => required(message, "from message needs messageId.")),
    Match.orElse(() =>
      Effect.succeed(
        pipe(
          message,
          Option.orElse(() => time),
          Option.getOrElse(() => ChatStart.Latest()),
        ),
      ),
    ),
  );
};

export const defaultDirection = ChatStart.$match({
  Latest: () => "before" as const,
  LastRead: () => "after" as const,
  Time: () => "after" as const,
  Message: () => "around" as const,
});

const NO_CIRCLE_GUIDANCE =
  "Say which circle: pass circleId from GetCircles or a SearchReintersect result, or read from a message with from message and messageId.";

const messageNotFound = (messageId: string) => {
  const guidance = `Message ${messageId} is not in a chat you can read here. Use a message id from SearchReintersect, from a link, or from this tool.`;

  return new ChatMessageNotFoundError({ messageId, guidance, message: guidance });
};

export interface ResolveChatScopeOptions {
  readonly circleId: string | undefined;
  readonly start: ChatStart;
}

export const resolveChatScope = Effect.fn("ai.ReadCircleChat.scope")(function* ({
  circleId,
  start,
}: ResolveChatScopeOptions) {
  const { circleWhere, sharedOnly } = yield* readableChat;

  const visibility = entryVisibilityWhere(sharedOnly);
  const explicitId = Option.fromNullable(circleId);
  const inCircle = {
    AND: [
      { team: circleWhere },
      ...Option.toArray(Option.map(explicitId, (id) => ({ teamId: id }))),
    ],
  };
  const anchorEntry = yield* Effect.transposeMapOption(
    Option.liftPredicate(start, ChatStart.$is("Message")),
    ({ messageId }) =>
      withSafeToolFailure(
        findChatEntry({ AND: [inCircle, visibility, entryKeyWhere(messageId)] }),
      ).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(messageNotFound(messageId)),
            onSome: Effect.succeed,
          }),
        ),
      ),
  );
  const circle = yield* findCircleOrCurrent({
    circleId: Option.orElse(explicitId, () => Option.map(anchorEntry, ({ teamId }) => teamId)),
    circleWhere,
    missing: NO_CIRCLE_GUIDANCE,
  });

  return {
    scope: { circle, entryWhere: { AND: [{ teamId: circle.id }, visibility] }, sharedOnly },
    anchorEntry,
  };
});

const NEVER_READ_NOTE =
  "This person has not opened this chat yet, so these are the latest messages instead.";

interface LastReadAnchorOptions {
  readonly scope: ChatScope;
  readonly memberId: string;
}

const lastReadAnchor = Effect.fn("ai.ReadCircleChat.lastRead")(function* ({
  scope,
  memberId,
}: LastReadAnchorOptions) {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findUnique({
    where: { teamId_memberId: { teamId: scope.circle.id, memberId } },
    select: teamMemberReadStateSelect,
  });
  const readThrough = Option.flatMapNullable(
    Option.fromNullable(membership),
    (row) => teamMemberReadState(row).chatReadEntryId,
  );

  return yield* Option.match(readThrough, {
    onNone: () =>
      Effect.succeed({
        anchor: ChatAnchor.Latest(),
        unreadCount: Option.none<number>(),
        note: Option.some(NEVER_READ_NOTE),
      }),
    onSome: (watermark) =>
      Effect.map(
        db.circleStreamEntry.count({
          where: {
            AND: [
              scope.entryWhere,
              { id: { gt: watermark } },
              {
                OR: [
                  { kind: { not: "message" } },
                  { message: { is: { NOT: { author: { is: { memberId } } } } } },
                ],
              },
            ],
          },
        }),
        (unread) => ({
          anchor: watermarkAnchor(watermark),
          unreadCount: Option.some(unread),
          note: Option.none<string>(),
        }),
      ),
  });
});

export interface ChatAnchorOptions {
  readonly start: ChatStart;
  readonly scope: ChatScope;
  readonly anchorEntry: Option.Option<ChatEntryRow>;
  readonly memberId: string;
}

const unanchored = (anchor: ChatAnchor) => ({
  anchor,
  unreadCount: Option.none<number>(),
  note: Option.none<string>(),
});

export const chatAnchorFor = Effect.fn("ai.ReadCircleChat.anchor")(function* ({
  start,
  scope,
  anchorEntry,
  memberId,
}: ChatAnchorOptions) {
  return yield* ChatStart.$match(start, {
    Latest: () => Effect.succeed(unanchored(ChatAnchor.Latest())),
    Time: ({ since }) => Effect.succeed(unanchored(sinceAnchor(since))),
    Message: () =>
      Effect.succeed(
        unanchored(
          Option.match(anchorEntry, { onNone: () => ChatAnchor.Latest(), onSome: entryAnchor }),
        ),
      ),
    LastRead: () => lastReadAnchor({ scope, memberId }),
  });
});
