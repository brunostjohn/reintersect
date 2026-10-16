import type { Prisma } from "@reintersect/database";
import type { AppConversationSnapshot } from "./types";
import { REINTERSECT_APP_CONVERSATION_FIELDS } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, Order, pipe, Schema, String } from "effect";
import { userDisplayName } from "#utils/userDisplayName";

const SNAPSHOT_SELECT = {
  id: true,
  teamId: true,
  titleText: true,
  titleSource: true,
  whereStands: true,
  phase: true,
  phaseSource: true,
  revision: true,
  agreedStatement: true,
  agreedMessageId: true,
  agreedEvidenceMessageIds: true,
  circleStatus: { select: { label: true } },
  post: { select: { mergedIntoPostId: true } },
  members: {
    where: { waitingOn: true },
    orderBy: { memberId: "asc" },
    select: {
      memberId: true,
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  },
} satisfies Prisma.ConversationCardSelect;

type SnapshotRow = Prisma.ConversationCardGetPayload<{ select: typeof SNAPSHOT_SELECT }>;

export const AppConversationBaselineSchema = Schema.Struct({
  title: Schema.String,
  line: Schema.NullOr(Schema.String),
  phase: Schema.String,
  label: Schema.NullOr(Schema.String),
  waitingOn: Schema.Array(Schema.String),
});

export type AppConversationBaseline = typeof AppConversationBaselineSchema.Type;

export type AppConversationField = (typeof REINTERSECT_APP_CONVERSATION_FIELDS)[number];

const toSnapshot = (row: SnapshotRow): AppConversationSnapshot => ({
  postId: row.id,
  teamId: row.teamId,
  title: row.titleText,
  titleSource: row.titleSource,
  line: row.whereStands,
  phase: row.phase,
  phaseSource: row.phaseSource,
  label: row.circleStatus?.label ?? null,
  waitingOn: Array.map(row.members, ({ memberId, member }) => ({
    memberId,
    name: userDisplayName(member.user),
  })),
  agreement: pipe(
    Option.fromNullable(row.agreedStatement),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.map((statement) => ({
      statement,
      messageId: row.agreedMessageId,
      sourceMessageIds: pipe(
        [row.agreedMessageId, ...row.agreedEvidenceMessageIds],
        Array.filterMap(Option.fromNullable),
        Array.dedupe,
      ),
    })),
  ),
  revision: row.revision,
  merged: row.post.mergedIntoPostId !== null,
});

export const loadAppConversationSnapshots = Effect.fn("appEvents.loadConversationSnapshots")(
  function* (postIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(postIds)) return Array.empty<AppConversationSnapshot>();

    const cards = yield* db.conversationCard.findMany({
      where: { id: { in: Array.dedupe(postIds) } },
      select: SNAPSHOT_SELECT,
    });

    return Array.map(cards, toSnapshot);
  },
);

export const appConversationBaseline = (
  snapshot: AppConversationSnapshot,
): AppConversationBaseline => ({
  title: snapshot.title,
  line: snapshot.line,
  phase: snapshot.phase,
  label: snapshot.label,
  waitingOn: Array.sort(
    Array.map(snapshot.waitingOn, ({ memberId }) => memberId),
    Order.string,
  ),
});

const sameMembers = Array.getEquivalence(String.Equivalence);

export const changedConversationFields = (
  baseline: AppConversationBaseline,
  snapshot: AppConversationSnapshot,
) => {
  const current = appConversationBaseline(snapshot);

  return Array.filter(REINTERSECT_APP_CONVERSATION_FIELDS, (field) =>
    Match.value(field).pipe(
      Match.when("title", () => baseline.title !== current.title),
      Match.when("line", () => baseline.line !== current.line),
      Match.when(
        "status",
        () => baseline.phase !== current.phase || baseline.label !== current.label,
      ),
      Match.when("waitingOn", () => !sameMembers(baseline.waitingOn, current.waitingOn)),
      Match.exhaustive,
    ),
  );
};

export const conversationChangeSource = (
  changed: ReadonlyArray<AppConversationField>,
  snapshot: AppConversationSnapshot,
) =>
  Array.some(changed, (field) =>
    Match.value(field).pipe(
      Match.when("title", () => snapshot.titleSource === "person"),
      Match.when("line", () => false),
      Match.orElse(() => snapshot.phaseSource === "person"),
    ),
  )
    ? ("person" as const)
    : ("machine" as const);
