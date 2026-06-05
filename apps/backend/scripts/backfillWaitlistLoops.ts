import { PrismaService, type Waitlist } from "@reintersect/database";
import { LivePrismaLayer, LOOPS_WAITLIST_LIST_ID, Loops } from "@reintersect/effect/services";
import { Array, Duration, Effect, Layer, pipe, Schedule } from "effect";

const backfillWaitlistUser = Effect.fn("backfillWaitlistUser")(function* ({
  email,
  createdAt,
}: Waitlist) {
  const loops = yield* Loops;

  const [preExistingContact] = yield* loops
    .findContact({
      email,
    })
    .pipe(Effect.retry(Schedule.exponential(1000)));

  if (preExistingContact) {
    return;
  }

  yield* loops
    .updateContact({
      email,
      properties: {
        source: "waitlist",
        onWaitlist: true,
        onWaitlistAt: createdAt.toISOString(),
      },
      mailingLists: {
        [LOOPS_WAITLIST_LIST_ID]: true,
      },
    })
    .pipe(Effect.retry(Schedule.exponential(1000)), Effect.timeout(Duration.seconds(10)));
});

await Effect.gen(function* () {
  const db = yield* PrismaService;

  const users = yield* db.user
    .findMany({ select: { email: true } })
    .pipe(Effect.map(Array.map((user) => user.email)));
  const waitlistUsers = yield* db.waitlist.findMany({
    where: {
      email: {
        notIn: users,
      },
    },
  });

  yield* Effect.logInfo("Found waitlist users to backfill", { count: waitlistUsers.length });

  const processedTasks = pipe(
    waitlistUsers,
    Array.map((user) => backfillWaitlistUser(user)),
  );

  const results = yield* Effect.all(processedTasks, { concurrency: 5 });

  yield* Effect.logInfo("Waitlist users backfilled", { count: results.length });
}).pipe(
  Effect.onError((e) => Effect.logError("Failed to run script", { cause: e })),
  Effect.provide(
    Layer.mergeAll(PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)), Loops.Default),
  ),
  Effect.scoped,
  Effect.runPromise,
);
