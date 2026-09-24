import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Cause, Effect, Exit, Layer, Schema } from "effect";
import { vi } from "vitest";
import { createUndigestedNotification } from "./createUndigestedNotification";

interface RunnableNotification {
  run: (payload: object, context: object) => Effect.Effect<void>;
}

interface RunnableDurableNotification {
  run: (payload: object, context: object) => Effect.Effect<void, unknown, PrismaService>;
}

describe("createUndigestedNotification", () => {
  it.effect("requires a stable id for ephemeral delivery", () =>
    Effect.gen(function* () {
      const notification = createUndigestedNotification({
        id: "ephemeral-without-id",
        payload: Schema.Struct({}),
        ephemeral: true,
        membersToNotify: () => Effect.succeed(["member-id"]),
        create: () =>
          Effect.succeed({
            avatar: undefined,
            body: "Transient body",
            data: {},
            deleteKeys: [],
            readKeys: [],
            subject: "Transient subject",
            tags: [],
          }),
      });

      // The invariant defects before transport services are acquired. Narrow
      // the generic worker environment so this test exercises that boundary
      // without constructing the entire background-jobs application layer.
      const runnable = notification as unknown as RunnableNotification;
      const exit = yield* runnable.run({}, {}).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Cause.pretty(exit.cause)).toContain(
          'Ephemeral notification "ephemeral-without-id" must return a stable ephemeralId',
        );
      }
    }),
  );

  it.effect("persists authorized recipients removed from alert delivery", () => {
    const filterAlertRecipients = vi.fn(() => Effect.succeed([]));
    const createManyAndReturn = vi.fn(({ data }: { data: Record<string, unknown>[] }) =>
      Effect.succeed(
        data.map((row) => ({
          ...row,
          id: "notification-id",
          createdAt: new Date("2026-08-24T12:00:00.000Z"),
          updatedAt: new Date("2026-08-24T12:00:00.000Z"),
        })),
      ),
    );
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            { id: "muted-member", userId: "muted-user", organizationId: "organization-id" },
          ]),
      },
      notification: { createManyAndReturn },
    } as never);
    const notification = createUndigestedNotification({
      id: "durable-filtered-alert",
      payload: Schema.Struct({}),
      membersToNotify: () => Effect.succeed(["muted-member"]),
      filterAlertRecipients,
      create: () =>
        Effect.succeed({
          body: "Durable body",
          data: {},
          deleteKeys: [],
          readKeys: [],
          subject: "Durable subject",
          tags: [],
        }),
    });
    const runnable = notification as unknown as RunnableDurableNotification;

    return Effect.gen(function* () {
      yield* runnable.run({}, {});

      expect(filterAlertRecipients).toHaveBeenCalledWith(["muted-member"], {}, {});
      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [expect.objectContaining({ memberId: "muted-member" })],
      });
    }).pipe(Effect.provide(Layer.merge(prismaLayer, AnalyticsTestLayer)));
  });

  it.effect("hands the committed rows to the follow-up and survives its failure", () => {
    const afterCreate = vi.fn(() => Effect.die(new Error("queue unreachable")));
    const createManyAndReturn = vi.fn(({ data }: { data: Record<string, unknown>[] }) =>
      Effect.succeed(
        data.map((row, index) => ({
          ...row,
          id: `notification-${index}`,
          createdAt: new Date("2026-08-24T12:00:00.000Z"),
          updatedAt: new Date("2026-08-24T12:00:00.000Z"),
        })),
      ),
    );
    const prismaLayer = Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            { id: "reader-member", userId: "reader-user", organizationId: "organization-id" },
          ]),
      },
      notification: { createManyAndReturn },
    } as never);
    const notification = createUndigestedNotification({
      id: "durable-after-create",
      payload: Schema.Struct({}),
      membersToNotify: () => Effect.succeed(["reader-member"]),
      filterAlertRecipients: () => Effect.succeed([]),
      afterCreate,
      create: () =>
        Effect.succeed({
          body: "Durable body",
          data: {},
          deleteKeys: [],
          readKeys: [],
          subject: "Durable subject",
          tags: [],
        }),
    });
    const runnable = notification as unknown as RunnableDurableNotification;

    return Effect.gen(function* () {
      const exit = yield* runnable.run({}, {}).pipe(Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(afterCreate).toHaveBeenCalledWith(
        [expect.objectContaining({ id: "notification-0", memberId: "reader-member" })],
        {},
        {},
      );
      expect(createManyAndReturn).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(Layer.merge(prismaLayer, AnalyticsTestLayer)));
  });
});
