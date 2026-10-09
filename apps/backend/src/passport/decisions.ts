import type { PassportDecisionEvents, PassportSubject } from "./types";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { Array, Effect, Number, Option, pipe, Record } from "effect";
import { weekStartOf, weekStarts } from "./weeks";

interface DecisionEventsOptions {
  readonly subject: PassportSubject;
  readonly circleIds: ReadonlyArray<string>;
}

export const decisionEvents = Effect.fn("passport.decisionEvents")(function* ({
  subject,
  circleIds,
}: DecisionEventsOptions) {
  const db = yield* PrismaService;

  const [participations, commitments] = yield* Effect.all(
    [
      db.teamMessageBoardPostDecisionParticipant.findMany({
        where: {
          memberId: subject.memberId,
          decision: {
            currentForPost: { isNot: null },
            post: { teamId: { in: [...circleIds] } },
          },
        },
        select: { role: true, decision: { select: { createdAt: true } } },
      }),
      db.agentMemory.findMany({
        where: {
          ...AGENT_MEMORY_CURRENT_WHERE,
          organizationId: subject.orgId,
          kind: "commitment",
          keptAt: { not: null },
          aboutMemberId: subject.memberId,
          AND: [agentMemoryAccessibleBy(subject)],
        },
        select: { keptAt: true },
      }),
    ],
    { concurrency: 2 },
  );

  yield* Effect.annotateCurrentSpan({
    "passport.decisions.shaped": participations.length,
    "passport.decisions.kept": commitments.length,
  });

  return {
    shaped: Array.map(participations, ({ decision }) => decision.createdAt.getTime()),
    owned: pipe(
      participations,
      Array.filter(({ role }) => role === "action_owner"),
      Array.map(({ decision }) => decision.createdAt.getTime()),
    ),
    kept: Array.filterMap(commitments, ({ keptAt }) =>
      Option.map(Option.fromNullable(keptAt), (at) => at.getTime()),
    ),
  } satisfies PassportDecisionEvents;
});

interface WeekBounds {
  readonly minimum: number;
  readonly maximum: number;
}

const countByWeek = (times: ReadonlyArray<number>, bounds: WeekBounds) =>
  pipe(
    times,
    Array.groupBy((at) => `${Number.clamp(weekStartOf(at), bounds)}`),
    Record.map((group) => group.length),
  );

const countAt = (counts: Record.ReadonlyRecord<string, number>, weekStart: number) =>
  Option.getOrElse(Record.get(counts, `${weekStart}`), () => 0);

interface DecisionsChapterOptions {
  readonly events: PassportDecisionEvents;
  readonly startAt: number;
  readonly endAt: number;
}

const weeklyDecisions = ({ events, startAt, endAt }: DecisionsChapterOptions) => {
  const weeks = weekStarts({ startAt, endAt });
  const bounds = { minimum: Array.headNonEmpty(weeks), maximum: Array.lastNonEmpty(weeks) };
  const shaped = countByWeek(events.shaped, bounds);
  const owned = countByWeek(events.owned, bounds);
  const kept = countByWeek(events.kept, bounds);

  return Array.map(weeks, (weekStart) => ({
    weekStart,
    shaped: countAt(shaped, weekStart),
    owned: countAt(owned, weekStart),
    kept: countAt(kept, weekStart),
  }));
};

export const decisionsChapter = (options: DecisionsChapterOptions) =>
  pipe(
    Option.some({
      shaped: options.events.shaped.length,
      owned: options.events.owned.length,
      kept: options.events.kept.length,
    }),
    Option.filter(({ shaped, kept }) => shaped > 0 || kept > 0),
    Option.map((totals) => ({ ...totals, weekly: weeklyDecisions(options) })),
  );
