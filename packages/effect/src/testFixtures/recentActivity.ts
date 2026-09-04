import { Array, Clock, Context, Effect, Layer, Option, Ref } from "effect";
import {
  RecentActivity,
  type RecentActivityEvent,
  type RecentActivityRecord,
} from "#services/recentActivity/index";

export class RecentActivityTest extends Context.Tag(
  "@reintersect/effect/testFixtures/recentActivity",
)<
  RecentActivityTest,
  {
    readonly getRecorded: Effect.Effect<ReadonlyArray<RecentActivityRecord>>;
  }
>() {}

export const RecentActivityTestLayer = Layer.effectContext(
  Effect.gen(function* () {
    const recorded = yield* Ref.make<ReadonlyArray<RecentActivityRecord>>([]);

    const record = Effect.fn("RecentActivity.record.test")(function* (
      memberId: string,
      event: RecentActivityEvent,
    ) {
      const at = yield* Clock.currentTimeMillis;

      yield* Ref.update(recorded, Array.append({ memberId, entry: { ...event, at } }));
    });

    const list = Effect.fn("RecentActivity.list.test")((memberId: string) =>
      Ref.get(recorded).pipe(
        Effect.map((records) =>
          Array.reverse(
            Array.filterMap(records, (candidate) =>
              candidate.memberId === memberId ? Option.some(candidate.entry) : Option.none(),
            ),
          ),
        ),
      ),
    );

    return Context.make(RecentActivityTest, { getRecorded: Ref.get(recorded) }).pipe(
      Context.add(RecentActivity, { list, record } as unknown as Context.Tag.Service<
        typeof RecentActivity
      >),
    );
  }),
);
