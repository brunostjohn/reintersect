import type { ChatAuthor } from "@/components/chat/model/types";
import type { ChatMoveRequest } from "./types";
import { DmMovePreviewSchema } from "@reintersect/zero/mutations";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import { sameLocalDay } from "@/components/chat/model/chatGrouping";
import { CLOCK_HOUR_OPTIONS, clockTime } from "@/lib/calendarTime";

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

const MOVE_DAY_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  ...CLOCK_HOUR_OPTIONS,
});

const decodePreview = Schema.decodeUnknownOption(DmMovePreviewSchema);

interface MoveRequestViewer {
  readonly viewerId: string;
  readonly canAnswer: boolean;
}

export const moveRequestState = (
  { status, partnerMemberId }: Pick<ChatMoveRequest, "status" | "partnerMemberId">,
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
  sameLocalDay(at, now) ? clockTime(at) : MOVE_DAY_TIME_FORMAT.format(at);

interface HiddenLinesOptions {
  readonly shown: number;
  readonly lines: number;
  readonly total: number;
}

export const hiddenMoveLines = ({ shown, lines, total }: HiddenLinesOptions) =>
  Math.max(total, lines) - shown;
