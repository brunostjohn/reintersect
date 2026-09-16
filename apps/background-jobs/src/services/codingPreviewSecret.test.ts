import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Ref } from "effect";
import { ensureCodingPreviewSecret } from "./codingPreviewSecret";

interface CreateManyOptions {
  readonly data: ReadonlyArray<{ sandboxId: string; ingressSecret: string }>;
  readonly skipDuplicates: boolean;
}

describe("coding preview secret ownership", () => {
  it.effect(
    "keeps the first persisted credential across concurrent and repeated initialization",
    () =>
      Effect.gen(function* () {
        const stored = yield* Ref.make<ReadonlyMap<string, string>>(new Map());
        const inserts = yield* Ref.make(0);

        const layer = Layer.succeed(PrismaService, {
          memberAgentConversationCodingSandboxSecret: {
            createMany: ({ data, skipDuplicates }: CreateManyOptions) =>
              Effect.gen(function* () {
                expect(skipDuplicates).toBe(true);
                const written = yield* Ref.modify(stored, (rows) => {
                  const inserted = data.filter(({ sandboxId }) => !rows.has(sandboxId));

                  return [
                    inserted.length,
                    new Map([
                      ...rows,
                      ...inserted.map(
                        ({ sandboxId, ingressSecret }) => [sandboxId, ingressSecret] as const,
                      ),
                    ]),
                  ] as const;
                });
                yield* Ref.update(inserts, (count) => count + written);

                return { count: written };
              }),
          },
        } as unknown as PrismaService);

        yield* Effect.all(
          [ensureCodingPreviewSecret("sandbox-a"), ensureCodingPreviewSecret("sandbox-a")],
          { concurrency: 2 },
        ).pipe(Effect.provide(layer));
        const winner = (yield* Ref.get(stored)).get("sandbox-a");
        yield* ensureCodingPreviewSecret("sandbox-a").pipe(Effect.provide(layer));
        yield* ensureCodingPreviewSecret("sandbox-b").pipe(Effect.provide(layer));

        expect((yield* Ref.get(stored)).get("sandbox-a")).toBe(winner);
        expect(yield* Ref.get(inserts)).toBe(2);
        expect(winner).toMatch(/^[A-Za-z0-9_-]{43}$/u);
        expect((yield* Ref.get(stored)).get("sandbox-b")).not.toBe(winner);
      }),
  );
});
