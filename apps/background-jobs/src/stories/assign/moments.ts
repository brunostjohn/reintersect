import type { StoryMomentKind } from "@reintersect/effect/schema";
import type { CascadeUnit } from "./types.ts";
import { CallSummarySchema } from "@reintersect/calls";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe, Record, Schema, String } from "effect";
import { heldUnderUnitGate, whenAny } from "./rows.ts";
import { writeSourceMoments } from "./sourceWrites.ts";

const MOMENT_TITLE_MAX_CHARACTERS = 200;

const MOMENT_ROW_SELECT = {
  id: true,
  sourceKey: true,
  gateKey: true,
  momentKind: true,
  momentTitle: true,
  occurredAt: true,
} satisfies Prisma.StorySourceSelect;

const CARD_MOMENT_SELECT = {
  id: true,
  phase: true,
  agreedStatement: true,
  agreedAt: true,
} satisfies Prisma.ConversationCardSelect;

const CALL_MOMENT_SELECT = { id: true, title: true, summary: true } satisfies Prisma.CallSelect;

type MomentRow = Prisma.StorySourceGetPayload<{ select: typeof MOMENT_ROW_SELECT }>;

type CardMomentRow = Prisma.ConversationCardGetPayload<{ select: typeof CARD_MOMENT_SELECT }>;

type CallMomentRow = Prisma.CallGetPayload<{ select: typeof CALL_MOMENT_SELECT }>;

interface SourceMoment {
  readonly momentKind: StoryMomentKind | null;
  readonly momentTitle: string | null;
  readonly occurredAt: Date;
}

interface UnitMoment {
  readonly unit: CascadeUnit;
  readonly moment: SourceMoment;
}

const momentTitleOf = (text: string | null) =>
  pipe(
    Option.fromNullable(text),
    Option.map((value) =>
      Array.join(Array.take(Array.fromIterable(value.trim()), MOMENT_TITLE_MAX_CHARACTERS), ""),
    ),
    Option.filter(String.isNonEmpty),
  );

const noMoment = (unit: CascadeUnit): SourceMoment => ({
  momentKind: null,
  momentTitle: null,
  occurredAt: unit.startedAt,
});

const agreedMoment = (unit: CascadeUnit, card: Option.Option<CardMomentRow>) =>
  Option.flatMap(card, ({ phase, agreedStatement, agreedAt }) =>
    Option.match(
      Option.all({
        momentTitle: momentTitleOf(agreedStatement),
        occurredAt: Option.fromNullable(agreedAt),
      }),
      {
        onNone: () => Option.liftPredicate(noMoment(unit), () => phase === "discussing"),
        onSome: ({ momentTitle, occurredAt }) =>
          Option.some<SourceMoment>({ momentKind: "agreed", momentTitle, occurredAt }),
      },
    ),
  );

const callMoment = (unit: CascadeUnit, call: Option.Option<CallMomentRow>) =>
  pipe(
    Option.flatMap(call, ({ title, summary }) =>
      Option.orElse(momentTitleOf(title), () =>
        Option.flatMap(Schema.decodeUnknownOption(CallSummarySchema)(summary), ({ headline }) =>
          momentTitleOf(headline),
        ),
      ),
    ),
    Option.match({
      onNone: () => noMoment(unit),
      onSome: (momentTitle): SourceMoment => ({
        momentKind: "call",
        momentTitle,
        occurredAt: unit.startedAt,
      }),
    }),
  );

const sameMoment = (row: MomentRow, moment: SourceMoment) =>
  (row.momentKind === null && moment.momentKind === null) ||
  (row.momentKind === moment.momentKind &&
    row.momentTitle === moment.momentTitle &&
    row.occurredAt.getTime() === moment.occurredAt.getTime());

const writableUnder = (row: MomentRow, { unit, moment }: UnitMoment) =>
  moment.momentTitle === null || heldUnderUnitGate(row.gateKey, unit);

const unitsOfKind = (units: ReadonlyArray<CascadeUnit>, kind: CascadeUnit["kind"]) =>
  pipe(
    units,
    Array.filter((unit) => unit.kind === kind),
    Array.dedupeWith((left, right) => left.unitKey === right.unitKey),
  );

export interface SyncSourceMomentsOptions {
  readonly organizationId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
}

export const syncSourceMoments = Effect.fn("stories.assign.moments")(function* ({
  organizationId,
  units,
}: SyncSourceMomentsOptions) {
  const db = yield* PrismaService;

  const conversations = unitsOfKind(units, "conversation");
  const callUnits = unitsOfKind(units, "call");
  const postIds = Array.map(conversations, ({ sourceId }) => sourceId);
  const callIds = Array.map(callUnits, ({ sourceId }) => sourceId);
  const sourceKeys = Array.map([...conversations, ...callUnits], ({ unitKey }) => unitKey);

  const cards = yield* whenAny(
    postIds,
    db.conversationCard.findMany({
      where: { id: { in: postIds }, team: { orgId: organizationId } },
      select: CARD_MOMENT_SELECT,
    }),
  );
  const calls = yield* whenAny(
    callIds,
    db.call.findMany({
      where: { id: { in: callIds }, organizationId },
      select: CALL_MOMENT_SELECT,
    }),
  );
  const rows = yield* whenAny(
    sourceKeys,
    db.storySource.findMany({
      where: { organizationId, state: "active", sourceKey: { in: sourceKeys } },
      select: MOMENT_ROW_SELECT,
    }),
  );

  const cardsById = HashMap.fromIterable(Array.map(cards, (card) => [card.id, card] as const));
  const callsById = HashMap.fromIterable(Array.map(calls, (call) => [call.id, call] as const));
  const rowsByKey = Array.groupBy(rows, ({ sourceKey }) => sourceKey);
  const wanted = [
    ...Array.filterMap(conversations, (unit) =>
      Option.map(agreedMoment(unit, HashMap.get(cardsById, unit.sourceId)), (moment) => ({
        unit,
        moment,
      })),
    ),
    ...Array.map(callUnits, (unit) => ({
      unit,
      moment: callMoment(unit, HashMap.get(callsById, unit.sourceId)),
    })),
  ];
  const changes = Array.flatMap(wanted, (target) =>
    Array.filterMap(
      Option.getOrElse(Record.get(rowsByKey, target.unit.unitKey), () => Array.empty<MomentRow>()),
      (row) =>
        Option.liftPredicate(
          { id: row.id, ...target.moment, lastActivityAt: null },
          () => !sameMoment(row, target.moment) && writableUnder(row, target),
        ),
    ),
  );
  const updated = yield* writeSourceMoments(changes);

  yield* Effect.annotateCurrentSpan({ "stories.assign.moments.updated": updated });

  return updated;
});
