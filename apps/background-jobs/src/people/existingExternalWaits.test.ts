import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { withoutExistingExternalWaits } from "./existingExternalWaits.ts";

interface WaitQuery {
  readonly where: unknown;
}

const withWaits = (
  rows: ReadonlyArray<{ personId: string; sourceRef: string }>,
  queries: WaitQuery[] = [],
) =>
  Layer.succeed(PrismaService, {
    conversationExternalWait: {
      findMany: (query: WaitQuery) =>
        Effect.sync(() => {
          queries.push(query);

          return rows;
        }),
    },
  } as never);

describe("withoutExistingExternalWaits", () => {
  it.effect("skips an ask already waiting in another conversation for the same person", () =>
    Effect.gen(function* () {
      const fresh = yield* withoutExistingExternalWaits([
        { personId: "person-sam", sourceRef: "call-1:4", postId: "post-b" },
        { personId: "person-dana", sourceRef: "call-1:4", postId: "post-b" },
        { personId: "person-sam", sourceRef: "call-1:9", postId: "post-b" },
      ]).pipe(Effect.provide(withWaits([{ personId: "person-sam", sourceRef: "call-1:4" }])));

      expect(fresh).toStrictEqual([
        { personId: "person-dana", sourceRef: "call-1:4", postId: "post-b" },
        { personId: "person-sam", sourceRef: "call-1:9", postId: "post-b" },
      ]);
    }),
  );

  it.effect("never reopens an answered ask, so it reads resolved waits too", () =>
    Effect.gen(function* () {
      const queries: WaitQuery[] = [];

      yield* withoutExistingExternalWaits([
        { personId: "person-sam", sourceRef: "call-1:4", postId: "post-b" },
      ]).pipe(Effect.provide(withWaits([], queries)));

      expect(queries.map(({ where }) => where)).toStrictEqual([
        { sourceRef: { in: ["call-1:4"] } },
      ]);
    }),
  );

  it.effect("reads nothing when there is nothing to insert", () =>
    Effect.gen(function* () {
      const fresh = yield* withoutExistingExternalWaits([]).pipe(
        Effect.provide(Layer.succeed(PrismaService, {} as never)),
      );

      expect(fresh).toStrictEqual([]);
    }),
  );
});
