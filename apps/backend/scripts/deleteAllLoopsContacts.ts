import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer, Loops } from "@reintersect/effect/services";
import { Array, Effect, Layer, pipe, Schedule } from "effect";

await Effect.gen(function* () {
  const loops = yield* Loops;
  const db = yield* PrismaService;

  const waitlistUsers = yield* db.waitlist
    .findMany({})
    .pipe(Effect.map(Array.map((user) => user.email)));
  const users = yield* db.user.findMany({}).pipe(Effect.map(Array.map((user) => user.email)));

  const allUsers = [...waitlistUsers, ...users];

  const contacts = yield* pipe(
    allUsers,
    Array.map((email) =>
      loops.findContact({ email }).pipe(
        Effect.retry(Schedule.exponential(1000)),
        Effect.andThen((contact) =>
          pipe(
            contact,
            Array.map((contact) =>
              loops
                .deleteContact({ email: contact.email })
                .pipe(Effect.retry(Schedule.exponential(1000))),
            ),
            Effect.all,
          ),
        ),
      ),
    ),
    Effect.all,
    Effect.andThen(Array.flatten),
  );

  yield* Effect.logInfo("Deleted contacts", { count: contacts.length });
}).pipe(
  Effect.onError((e) => Effect.logError("Failed to run script", { cause: e })),
  Effect.provide(
    Layer.mergeAll(PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)), Loops.Default),
  ),
  Effect.scoped,
  Effect.runPromise,
);
