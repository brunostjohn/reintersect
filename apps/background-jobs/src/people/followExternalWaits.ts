import type { ExternalWaitKey } from "./existingExternalWaits.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashMap, HashSet, Option, Order, pipe, Struct } from "effect";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";

export interface FollowedWait extends ExternalWaitKey {
  readonly id: string;
  readonly postId: string;
  readonly probable: boolean;
}

export interface WaitFollow {
  readonly wait: FollowedWait;
  readonly personId: Option.Option<string>;
  readonly probable: boolean;
}

export interface HeldWait extends ExternalWaitKey {
  readonly id: string;
}

export interface WaitMove {
  readonly wait: FollowedWait;
  readonly personId: string;
  readonly probable: boolean;
}

interface WaitFollowPlan {
  readonly held: HashSet.HashSet<string>;
  readonly moves: ReadonlyArray<WaitMove>;
  readonly retractions: ReadonlyArray<FollowedWait>;
}

export interface PlanWaitFollowsOptions {
  readonly follows: ReadonlyArray<WaitFollow>;
  readonly existing: ReadonlyArray<HeldWait>;
}

const waitKey = ({ personId, sourceRef }: ExternalWaitKey) => `${personId}\u0000${sourceRef}`;

const byWaitId = Order.mapInput(Order.string, ({ wait }: WaitFollow) => wait.id);

const changedFollows = (follows: ReadonlyArray<WaitFollow>) =>
  Array.filter(follows, ({ wait, personId }) => !Option.contains(personId, wait.personId));

export const reflaggedFollows = (follows: ReadonlyArray<WaitFollow>) =>
  Array.filter(
    follows,
    ({ wait, personId, probable }) =>
      Option.contains(personId, wait.personId) && probable !== wait.probable,
  );

export const planWaitFollows = ({ follows, existing }: PlanWaitFollowsOptions) => {
  const changed = changedFollows(follows);
  const leaving = HashSet.fromIterable(Array.map(changed, ({ wait }) => wait.id));
  const start: WaitFollowPlan = {
    held: HashSet.fromIterable(
      Array.filterMap(existing, (row) =>
        Option.liftPredicate(waitKey(row), () => !HashSet.has(leaving, row.id)),
      ),
    ),
    moves: [],
    retractions: [],
  };

  return Array.reduce(Array.sort(changed, byWaitId), start, (plan, { wait, personId, probable }) =>
    pipe(
      personId,
      Option.filter(
        (target) =>
          !HashSet.has(plan.held, waitKey({ personId: target, sourceRef: wait.sourceRef })),
      ),
      Option.match({
        onNone: (): WaitFollowPlan => ({ ...plan, retractions: [...plan.retractions, wait] }),
        onSome: (target): WaitFollowPlan => ({
          ...plan,
          held: HashSet.add(plan.held, waitKey({ personId: target, sourceRef: wait.sourceRef })),
          moves: [...plan.moves, { wait, personId: target, probable }],
        }),
      }),
    ),
  );
};

export const followExternalWaits = Effect.fn("people.followExternalWaits")(function* (
  follows: ReadonlyArray<WaitFollow>,
) {
  const db = yield* PrismaService;

  const changed = changedFollows(follows);
  const reflagged = reflaggedFollows(follows);

  if (!(Array.isNonEmptyReadonlyArray(changed) || Array.isNonEmptyReadonlyArray(reflagged))) {
    return { moved: 0, retracted: 0, reflagged: 0 };
  }

  const existing = yield* db.conversationExternalWait.findMany({
    where: { sourceRef: { in: Array.dedupe(Array.map(changed, ({ wait }) => wait.sourceRef)) } },
    select: { id: true, personId: true, sourceRef: true },
  });
  const { moves, retractions } = planWaitFollows({ follows: changed, existing });
  const targetOf = HashMap.fromIterable(Array.map(moves, (move) => [move.wait.id, move] as const));
  const flaggedAs = (value: boolean) =>
    Array.filterMap(reflagged, ({ wait, probable }) =>
      Option.liftPredicate(wait.id, () => probable === value),
    );

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.conversationExternalWait.deleteMany({
        where: { id: { in: Array.map(retractions, ({ id }) => id) }, resolvedAt: null },
      });

      const moving = yield* db.conversationExternalWait.findMany({
        where: { id: { in: Array.fromIterable(HashMap.keys(targetOf)) }, resolvedAt: null },
      });

      yield* db.conversationExternalWait.deleteMany({
        where: { id: { in: Array.map(moving, ({ id }) => id) }, resolvedAt: null },
      });
      yield* db.conversationExternalWait.createMany({
        data: Array.filterMap(moving, (row) =>
          Option.map(HashMap.get(targetOf, row.id), ({ personId, probable }) => ({
            ...Struct.omit(row, "updatedAt"),
            personId,
            probable,
          })),
        ),
        skipDuplicates: true,
      });
      yield* Effect.forEach(
        [true, false],
        (probable) =>
          db.conversationExternalWait.updateMany({
            where: { id: { in: flaggedAs(probable) }, resolvedAt: null },
            data: { probable },
          }),
        { discard: true },
      );
    }),
  );

  const atMs = yield* Clock.currentTimeMillis;

  yield* scheduleStatusEventForPosts({
    postIds: Array.map(
      [...Array.map([...moves, ...reflagged], ({ wait }) => wait), ...retractions],
      ({ postId }) => postId,
    ),
    event: { _tag: "ExternalWaits" },
    atMs,
  });

  return { moved: moves.length, retracted: retractions.length, reflagged: reflagged.length };
});
