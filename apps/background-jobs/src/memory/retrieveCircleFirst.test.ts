import type { MemoryScope, RetrieveOptions } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { Array, Effect, Layer } from "effect";
import { circleFirst, retrieveCircleFirst } from "./retrieveCircleFirst";

const ORGANIZATION_ID = "organization-1";

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: "own",
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: ORGANIZATION_ID };

const PUBLIC_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: "design",
};

const SUBJECT = { memberId: "member-1", orgId: ORGANIZATION_ID, userId: "user-1" };

const LIMIT = 6;

interface Fact {
  readonly id: string;
  readonly score: number;
}

const facts = (prefix: string, count: number, score: number) =>
  Array.makeBy(count, (index): Fact => ({ id: `${prefix}-${index}`, score: score - index / 1000 }));

const ownFacts = (count: number) => facts("own", count, 0.4);

const publicFacts = (count: number) => facts("public", count, 0.95);

interface RecordedCall extends RetrieveOptions {
  readonly keyword: boolean;
}

interface Stored {
  readonly own: ReadonlyArray<Fact>;
  readonly public: ReadonlyArray<Fact>;
}

const memoryLayer = (stored: Stored, calls: RecordedCall[]) => {
  const answer = (keyword: boolean) => (options: RetrieveOptions) =>
    Effect.sync(() => {
      calls.push({ ...options, keyword });

      const wide = Array.some(
        options.scopes,
        (scope) => scopeKey(scope) === scopeKey(PUBLIC_SCOPE),
      );
      const found = wide ? stored.public : stored.own;

      return Array.take(found, options.limit ?? found.length);
    });

  return Layer.succeed(AgentMemory, {
    retrieve: answer(false),
    retrieveKeyword: answer(true),
  } as unknown as AgentMemory);
};

const retrieveWith = (stored: Stored, publicScopes: ReadonlyArray<MemoryScope>) => {
  const calls: RecordedCall[] = [];

  return retrieveCircleFirst({
    ownScopes: [CIRCLE_SCOPE, WORKSPACE_SCOPE],
    publicScopes,
    limit: LIMIT,
    query: "digest windows",
    subject: SUBJECT,
  }).pipe(
    Effect.map((found) => ({ calls, ids: Array.map(found, ({ id }) => id) })),
    Effect.provide(memoryLayer(stored, calls)),
  );
};

describe("retrieveCircleFirst", () => {
  it.effect("keeps this circle's facts when fifty public-circle facts outscore them", () =>
    Effect.gen(function* () {
      const { ids } = yield* retrieveWith({ own: ownFacts(LIMIT), public: publicFacts(50) }, [
        PUBLIC_SCOPE,
      ]);

      expect(ids).toEqual(["own-0", "own-1", "own-2", "own-3", "public-0", "public-1"]);
    }),
  );

  it.effect("lets public-circle facts fill the slots this circle leaves empty", () =>
    Effect.gen(function* () {
      const { ids } = yield* retrieveWith({ own: ownFacts(1), public: publicFacts(50) }, [
        PUBLIC_SCOPE,
      ]);

      expect(ids).toEqual(["own-0", "public-0", "public-1", "public-2", "public-3", "public-4"]);
    }),
  );

  it.effect("gives public circles no more than their share when this circle fills the limit", () =>
    Effect.gen(function* () {
      const { ids } = yield* retrieveWith({ own: ownFacts(LIMIT), public: publicFacts(1) }, [
        PUBLIC_SCOPE,
      ]);

      expect(ids).toEqual(["own-0", "own-1", "own-2", "own-3", "own-4", "public-0"]);
    }),
  );

  it.effect("searches once, exactly as before, when there are no public circles to read", () =>
    Effect.gen(function* () {
      const { calls, ids } = yield* retrieveWith(
        { own: ownFacts(LIMIT), public: publicFacts(50) },
        [],
      );

      expect(ids).toEqual(Array.map(ownFacts(LIMIT), ({ id }) => id));
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        keyword: false,
        limit: LIMIT,
        scopes: [CIRCLE_SCOPE, WORKSPACE_SCOPE],
      });
    }),
  );

  it.effect("searches this circle and the public circles separately with the same limit", () =>
    Effect.gen(function* () {
      const { calls } = yield* retrieveWith({ own: ownFacts(LIMIT), public: publicFacts(50) }, [
        PUBLIC_SCOPE,
      ]);

      expect(Array.map(calls, ({ scopes }) => scopes)).toEqual(
        expect.arrayContaining([[CIRCLE_SCOPE, WORKSPACE_SCOPE], [PUBLIC_SCOPE]]),
      );
      expect(Array.every(calls, ({ limit }) => limit === LIMIT)).toBe(true);
    }),
  );

  it.effect("runs a keyword search when asked to", () =>
    Effect.gen(function* () {
      const calls: RecordedCall[] = [];

      yield* retrieveCircleFirst({
        ownScopes: [CIRCLE_SCOPE],
        publicScopes: [PUBLIC_SCOPE],
        keywordOnly: true,
        limit: LIMIT,
        query: "digest windows",
        subject: SUBJECT,
      }).pipe(Effect.provide(memoryLayer({ own: ownFacts(1), public: publicFacts(1) }, calls)));

      expect(calls).toHaveLength(2);
      expect(Array.every(calls, ({ keyword }) => keyword)).toBe(true);
    }),
  );
});

describe("circleFirst", () => {
  it("drops a public fact this circle already holds", () => {
    const shared = { id: "shared", score: 1 };

    expect(
      circleFirst({ own: [shared], publicFacts: [shared, { id: "design", score: 0.9 }], limit: 3 }),
    ).toEqual([shared, { id: "design", score: 0.9 }]);
  });

  it("keeps each group's own order", () => {
    expect(
      Array.map(
        circleFirst({ own: ownFacts(2), publicFacts: publicFacts(3), limit: 4 }),
        ({ id }) => id,
      ),
    ).toEqual(["own-0", "own-1", "public-0", "public-1"]);
  });
});
