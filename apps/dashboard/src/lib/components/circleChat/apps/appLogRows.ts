import type { JSONContent } from "@tiptap/core";
import type {
  AppLogEvent,
  AppLogLanding,
  AppLogNeighbour,
  AppLogPlacedRow,
  AppLogReactionTarget,
  AppLogSourceRow,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { sameLocalDay } from "$lib/components/circleChat/chat/chatGrouping";
import { messageContent } from "$lib/components/circleChat/rowContent";
import { conversationTitle } from "$lib/components/circleChat/rowLabels";
import { groupReactionActors, teamReactionActor } from "$lib/components/reactions/reactionActors";
import { conversationRowTitle } from "$lib/conversationTitle";
import { actorIdentity } from "$lib/identity/actorIdentity";

export const APP_LOG_ROW_PX = 36;

export const APP_LOG_PHONE_ROW_PX = 52;

export const APP_LOG_REACTIONS_PX = 32;

export const APP_LOG_DIVIDER_PX = 40;

export const APP_LOG_LINE_CHARS = 140;

const MINUTE_MS = 60_000;

const RUN_GAP_MS = 5 * MINUTE_MS;

const isExpandable = (content: JSONContent, text: string) => {
  const blocks = content.content ?? [];

  return (
    text.length > APP_LOG_LINE_CHARS ||
    blocks.length > 1 ||
    Array.some(blocks, ({ type }) => type !== "paragraph")
  );
};

const personaOf = (row: AppLogSourceRow) =>
  row.commentId === null ? row.post?.author : row.comment?.author;

const streamPersona = (row: AppLogSourceRow) =>
  Option.getOrNull(
    Option.map(Option.fromNullable(row.appStream), (appStream) => ({
      id: row.appStreamId,
      kind: "app" as const,
      appStream,
    })),
  );

const eventSource = (row: AppLogSourceRow) =>
  row.commentId === null ? Option.fromNullable(row.post) : Option.fromNullable(row.comment);

const reactionTarget = (postId: string, commentId: string | null): AppLogReactionTarget =>
  commentId === null ? { kind: "post", postId } : { kind: "comment", postId, commentId };

const eventReactions = (row: AppLogSourceRow) =>
  (row.commentId === null ? row.post?.reactions : row.comment?.reactions) ?? [];

export const hasLogReactions = (row: AppLogSourceRow) =>
  Array.isNonEmptyReadonlyArray(eventReactions(row));

export const appLogEvent = (row: AppLogSourceRow, teamSlug: string): AppLogEvent | undefined =>
  pipe(
    Option.all({ post: Option.fromNullable(row.post), source: eventSource(row) }),
    Option.map(({ post, source }) => {
      const content = messageContent(source.content);
      const text = plainTextFromContent(content);
      const identity = actorIdentity(personaOf(row) ?? streamPersona(row), {
        fallbackId: row.appStreamId,
        teamSlug,
      });

      return {
        key: row.id,
        createdAt: row.createdAt,
        appStreamId: row.appStreamId,
        identity,
        name: identity.name ?? row.appStream?.name ?? m.circles_apps_app_chip(),
        text,
        content,
        memoKey: `${source.id}:${source.updatedAt}`,
        expandable: isExpandable(content, text),
        thread: {
          id: post.id,
          title: conversationTitle(
            post.card?.titleText ?? Option.getOrNull(conversationRowTitle(post)),
          ),
          eventCount: post.appEventCount,
          moved: post.promotedAt != null,
          anchorEntryId: post.streamEntry?.id ?? null,
        },
        target: reactionTarget(post.id, row.commentId),
        reactions: groupReactionActors(eventReactions(row), teamReactionActor),
      };
    }),
    Option.getOrUndefined,
  );

interface StartsLogDayOptions {
  readonly row: AppLogPlacedRow;
  readonly previous: AppLogNeighbour;
}

export const startsLogDay = ({ row, previous }: StartsLogDayOptions) => {
  if (previous === undefined) return true;
  if (previous === null) return false;

  return !sameLocalDay(previous.createdAt, row.createdAt);
};

export const startsLogRun = ({ row, previous }: StartsLogDayOptions) => {
  if (previous === undefined || previous === null) return true;

  return (
    previous.appStreamId !== row.appStreamId ||
    !sameLocalDay(previous.createdAt, row.createdAt) ||
    Math.abs(previous.createdAt - row.createdAt) > RUN_GAP_MS
  );
};

export const showsLogTopic = ({ row, previous }: StartsLogDayOptions) =>
  startsLogRun({ row, previous }) || previous?.postId !== row.postId;

export const repeatsLogTime = ({ row, previous }: StartsLogDayOptions) =>
  previous != null &&
  !startsLogRun({ row, previous }) &&
  Math.floor(previous.createdAt / MINUTE_MS) === Math.floor(row.createdAt / MINUTE_MS);

interface NewAboveOptions {
  readonly rows: ReadonlyArray<AppLogPlacedRow>;
  readonly watermarks: ReadonlyMap<string, number> | null;
}

export const newAboveKey = ({ rows, watermarks }: NewAboveOptions) =>
  pipe(
    Option.fromNullable(watermarks),
    Option.flatMap((after) =>
      Array.findLastIndex(rows, ({ appStreamId, createdAt }) =>
        Option.exists(Option.fromNullable(after.get(appStreamId)), (seen) => createdAt > seen),
      ),
    ),
    Option.flatMap((lastNew) => Array.get(rows, lastNew + 1)),
    Option.map(({ id }) => id),
    Option.getOrNull,
  );

interface RowEstimatesOptions<Row extends AppLogPlacedRow> {
  readonly rows: ReadonlyArray<Row>;
  readonly provenStart: boolean;
  readonly newAbove: string | null;
  readonly phone?: boolean;
  readonly reacted?: (row: Row) => boolean;
}

export const appLogRowEstimates = <Row extends AppLogPlacedRow>({
  rows,
  provenStart,
  newAbove,
  phone = false,
  reacted = () => false,
}: RowEstimatesOptions<Row>) => {
  const beforeFirst = provenStart ? undefined : null;
  const rowPx = phone ? APP_LOG_PHONE_ROW_PX : APP_LOG_ROW_PX;

  return new Map(
    Array.map(rows, (row, index) => {
      const day = startsLogDay({ row, previous: index > 0 ? rows[index - 1] : beforeFirst });
      const dividers = Number(day) + Number(row.id === newAbove);
      const reactions = reacted(row) ? APP_LOG_REACTIONS_PX : 0;

      return [row.id, rowPx + reactions + dividers * APP_LOG_DIVIDER_PX] as const;
    }),
  );
};

export const newestCreatedAt = (rows: ReadonlyArray<AppLogPlacedRow>) =>
  Array.match(rows, {
    onEmpty: () => null,
    onNonEmpty: (loaded) => Math.max(...Array.map(loaded, ({ createdAt }) => createdAt)),
  });

export const firstPageLanded = (list: AppLogLanding | undefined) =>
  list !== undefined &&
  (list.error !== undefined ||
    list.navigationFailed ||
    (!(list.openingPending || list.navigationPending) && (list.total > 0 || list.complete)));
