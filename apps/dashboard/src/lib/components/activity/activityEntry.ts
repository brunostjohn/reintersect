import type { ConversationType } from "@reintersect/database/browser";
import type { ChatCapableCircle } from "@reintersect/database/circleChat";
import type {
  ActivityReason,
  ActivitySubjectKind,
  ActivityVerb,
  ConversationPhase,
} from "@reintersect/effect/schema";
import type { ActivityCircleView, ActivityEntry, ActivityPersonView } from "./types";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { Array, Option, pipe, Schema } from "effect";
import { showsStatus } from "$lib/components/circleChat/primitives/statusLabel";

interface ActivityUserRow {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface ActivityActorRow {
  readonly id: string;
  readonly user?: ActivityUserRow | null;
}

interface ActivityCircleRow extends ChatCapableCircle {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
  readonly kind?: string | null;
}

export interface ActivityCardRow {
  readonly titleText?: string | null;
  readonly titleSource?: string | null;
  readonly phase?: ConversationPhase | null;
  readonly engaged: boolean;
  readonly circleStatus?: { readonly phase: ConversationPhase } | null;
}

interface ActivityMessageRow {
  readonly postId?: string | null;
  readonly team?: ActivityCircleRow | null;
  readonly post?: { readonly team?: ActivityCircleRow | null } | null;
}

export interface ActivityItemSource {
  readonly id: string;
  readonly subjectKind: ActivitySubjectKind;
  readonly subjectId: string;
  readonly reason: ActivityReason;
  readonly postId?: string | null;
  readonly title?: string | null;
  readonly titleByMachine: boolean;
  readonly primaryVerb?: ActivityVerb | null;
  readonly target?: string | null;
  readonly unread: boolean;
  readonly hasOpenRequest: boolean;
  readonly openRequests?: unknown;
  readonly lastStreamKey?: string | null;
  readonly summary?: string | null;
  readonly unavailableAt?: number | null;
  readonly deletedAt?: number | null;
  readonly snoozedUntil?: number | null;
  readonly snoozeUntilReply?: boolean;
  readonly lastEventAt: number;
  readonly agentKind?: ConversationType | null;
  readonly reasonActor?: ActivityActorRow | null;
  readonly circle?: ActivityCircleRow | null;
  readonly card?: ActivityCardRow | null;
  readonly message?: ActivityMessageRow | null;
}

export const activityPersonOf = (actor: ActivityActorRow): Option.Option<ActivityPersonView> =>
  pipe(
    Option.fromNullable(actor.user),
    Option.map((user) => {
      const name = [user.firstName, user.lastName].filter(Boolean).join(" ");

      return {
        id: actor.id,
        name,
        firstName: user.firstName || name,
        image: user.image ?? null,
        imageTransformedAt: user.imageTransformedAt ?? null,
      };
    }),
    Option.filter(({ name }) => name.length > 0),
  );

const circleOf = (circle: ActivityCircleRow): ActivityCircleView => ({
  id: circle.id,
  name: circle.name,
  emoji: circle.emoji,
  slug: circle.slug,
  chat: (circle.kind ?? "chat") === "chat" && isChatCapableCircle(circle),
});

const phaseOf = (card: ActivityCardRow) =>
  pipe(
    Option.fromNullable(card.phase ?? card.circleStatus?.phase),
    Option.filter((phase) => showsStatus({ phase, engaged: card.engaged })),
    Option.getOrNull,
  );

const named = (text: string | null | undefined) =>
  pipe(
    Option.fromNullable(text),
    Option.filter((value) => value.trim().length > 0),
  );

type ActivityPlace = Pick<
  ActivityEntry,
  "circle" | "postId" | "refiledPostId" | "phase" | "title" | "titleByMachine"
>;

const storedPlace = (row: ActivityItemSource): ActivityPlace => ({
  circle: pipe(Option.fromNullable(row.circle), Option.map(circleOf), Option.getOrNull),
  postId: row.postId ?? null,
  phase: pipe(Option.fromNullable(row.card), Option.map(phaseOf), Option.getOrNull),
  title: pipe(
    named(row.title),
    Option.orElse(() => named(row.card?.titleText)),
    Option.getOrNull,
  ),
  titleByMachine: row.titleByMachine,
  refiledPostId: null,
});

const chatMessagePlace = (row: ActivityItemSource): ActivityPlace => {
  const stored = storedPlace(row);
  const message = Option.fromNullable(row.message);
  const messagePostId = Option.flatMapNullable(message, ({ postId }) => postId);
  const card = pipe(
    messagePostId,
    Option.filter((postId) => postId === row.postId),
    Option.flatMapNullable(() => row.card),
  );
  const circle = pipe(
    Option.flatMapNullable(message, ({ team, post }) => team ?? post?.team),
    Option.map(circleOf),
    Option.orElse(() => Option.fromNullable(stored.circle)),
  );
  const conversationTitle = Option.flatMap(card, ({ titleText }) => named(titleText));

  return {
    circle: Option.getOrNull(circle),
    postId: Option.match(message, {
      onNone: () => stored.postId,
      onSome: ({ postId }) => postId ?? null,
    }),
    phase: pipe(
      Option.map(card, phaseOf),
      Option.getOrElse(() => stored.phase),
    ),
    title: pipe(
      conversationTitle,
      Option.orElse(() => Option.map(circle, ({ name }) => name)),
      Option.getOrElse(() => stored.title),
    ),
    titleByMachine: Option.match(conversationTitle, {
      onNone: () => Option.isNone(circle) && stored.titleByMachine,
      onSome: () => Option.exists(card, ({ titleSource }) => titleSource === "machine"),
    }),
    refiledPostId: pipe(
      messagePostId,
      Option.filter((postId) => postId !== row.postId),
      Option.getOrNull,
    ),
  };
};

const placeFiledInto = (entry: ActivityEntry, card: ActivityCardRow): ActivityEntry => {
  const conversationTitle = named(card.titleText);

  return {
    ...entry,
    phase: phaseOf(card),
    title: Option.getOrElse(conversationTitle, () => entry.title),
    titleByMachine: Option.match(conversationTitle, {
      onNone: () => entry.titleByMachine,
      onSome: () => card.titleSource === "machine",
    }),
  };
};

export interface ActivitySubjectNames {
  readonly promiseText?: string | null | undefined;
  readonly moveRequest?:
    | { readonly title?: string | null; readonly team?: ActivityCircleRow | null | undefined }
    | null
    | undefined;
  readonly refiledCard?: ActivityCardRow | null | undefined;
}

export const activityEntryNamedBySubject = (
  entry: ActivityEntry,
  { promiseText, moveRequest, refiledCard }: ActivitySubjectNames,
): ActivityEntry => {
  const placed = pipe(
    Option.fromNullable(refiledCard),
    Option.map((card) => placeFiledInto(entry, card)),
    Option.getOrElse(() => entry),
  );

  return {
    ...placed,
    title: pipe(
      named(promiseText),
      Option.orElse(() => named(moveRequest?.title)),
      Option.getOrElse(() => placed.title),
    ),
    circle: pipe(
      Option.fromNullable(moveRequest?.team),
      Option.map(circleOf),
      Option.getOrElse(() => placed.circle),
    ),
  };
};

export const isOwnPromiseItem = ({
  subjectKind,
  reason,
}: Pick<ActivityEntry, "subjectKind" | "reason">) =>
  subjectKind === "promise" && (reason === "promiseDue" || reason === "promiseOverdue");

export const namesCircleBesideTitle = ({
  circle,
  title,
}: Pick<ActivityEntry, "circle" | "title">) => circle !== null && circle.name !== title;

const OpenRequestVerbsSchema = Schema.Array(Schema.Struct({ verb: Schema.NullOr(Schema.String) }));

const openRequestVerbs = (openRequests: unknown) =>
  pipe(
    Schema.decodeUnknownOption(OpenRequestVerbsSchema)(openRequests),
    Option.map(Array.map(({ verb }) => verb)),
    Option.getOrElse(() => []),
  );

export const activityEntryOf = (row: ActivityItemSource): ActivityEntry => ({
  id: row.id,
  subjectKind: row.subjectKind,
  subjectId: row.subjectId,
  reason: row.reason,
  actor: pipe(
    Option.fromNullable(row.reasonActor),
    Option.flatMap(activityPersonOf),
    Option.getOrNull,
  ),
  agentKind: row.agentKind ?? null,
  ...(row.subjectKind === "chatMessage" ? chatMessagePlace(row) : storedPlace(row)),
  verb: row.primaryVerb ?? null,
  target: row.target ?? null,
  unread: row.unread,
  needsYou: row.hasOpenRequest,
  requestVerbs: openRequestVerbs(row.openRequests),
  streamKey: row.lastStreamKey ?? null,
  summary: pipe(named(row.summary), Option.getOrNull),
  unavailable: (row.unavailableAt ?? null) !== null,
  deleted: (row.deletedAt ?? null) !== null,
  snoozed: (row.snoozedUntil ?? null) !== null,
  lastEventAt: row.lastEventAt,
});
