import type { DmMoveRequestsResult, DmSharedCircleRow } from "@reintersect/zero";
import type { ChatAuthor } from "$lib/components/circleChat/types";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { DmMovePreviewSchema } from "@reintersect/zero/mutations";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import { sameLocalDay } from "$lib/components/circleChat/chat/chatGrouping";

export type DmMoveRequestRow = DmMoveRequestsResult[number];

export type MoveRequestState = "needsYou" | "unanswerable" | "waiting" | "moved" | "declined";

export interface MovePreviewLine {
  readonly messageId: string;
  readonly author: ChatAuthor | null;
  readonly at: number;
  readonly text: string;
}

export interface MoveCircle {
  readonly name: string;
  readonly emoji?: string | null | undefined;
}

export const MOVE_CARD_PREVIEW_LINES = 3;

const MOVE_LOCALE = "en-US";

const MOVE_TIME_FORMAT = new Intl.DateTimeFormat(MOVE_LOCALE, {
  hour: "numeric",
  minute: "2-digit",
});

const MOVE_DAY_TIME_FORMAT = new Intl.DateTimeFormat(MOVE_LOCALE, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const decodePreview = Schema.decodeUnknownOption(DmMovePreviewSchema);

export const isMoveTarget = (circle: Pick<DmSharedCircleRow, "kind" | "connectPeer">) =>
  circle.kind === "chat" && isChatCapableCircle(circle);

export const moveRequestsById = <Row extends { readonly id: string }>(
  requests: ReadonlyArray<Row>,
) => new Map(Array.map(requests, (request) => [request.id, request] as const));

interface MoveRequestViewer {
  readonly viewerId: string;
  readonly canAnswer: boolean;
}

export const moveRequestState = (
  { status, partnerMemberId }: Pick<DmMoveRequestRow, "status" | "partnerMemberId">,
  { viewerId, canAnswer }: MoveRequestViewer,
) =>
  Match.value(status).pipe(
    Match.when("pending", (): MoveRequestState => {
      if (partnerMemberId !== viewerId) return "waiting";

      return canAnswer ? "needsYou" : "unanswerable";
    }),
    Match.when("approved", (): MoveRequestState => "moved"),
    Match.when("declined", (): MoveRequestState => "declined"),
    Match.exhaustive,
  );

export const requestPreviewLines = (
  preview: unknown,
  people: ReadonlyArray<ChatAuthor>,
): ReadonlyArray<MovePreviewLine> =>
  pipe(
    decodePreview(preview),
    Option.map(
      Array.map(({ messageId, authorMemberId, createdAt, text }) => ({
        messageId,
        author: Option.getOrNull(
          Array.findFirst(people, ({ actorId }) => actorId === authorMemberId),
        ),
        at: createdAt,
        text,
      })),
    ),
    Option.getOrElse((): ReadonlyArray<MovePreviewLine> => []),
  );

export const circleLabel = ({ name, emoji }: MoveCircle) =>
  Option.match(Option.filter(Option.fromNullable(emoji), String.isNonEmpty), {
    onNone: () => name,
    onSome: (glyph) => `${glyph} ${name}`,
  });

interface MoveTimeOptions {
  readonly at: number;
  readonly now: number;
}

export const formatMoveTime = ({ at, now }: MoveTimeOptions) =>
  sameLocalDay(at, now) ? MOVE_TIME_FORMAT.format(at) : MOVE_DAY_TIME_FORMAT.format(at);
