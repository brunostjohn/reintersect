import type { ModelDetails } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Effect, HashSet, Layer, Option, TestClock } from "effect";
import { readBinding, writeBinding } from "#services/modelAccounts/binding";
import { selectAccount } from "#services/modelAccounts/select";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";
import { type AccountScopedLimit, CredentialOwner, type ModelAccount } from "#types/modelAuth";

const PROVIDER = ModelProvider.AnthropicClaudeCode;
const MODEL_ID = "claude-opus-4-5";
const FABLE_MODEL_ID = "claude-fable-5-1";
const NOW = new Date("2026-09-30T12:00:00Z");
const SOON = new Date("2026-09-30T13:00:00Z");
const LATER = new Date("2026-09-30T15:00:00Z");

const BINDING = {
  owner: CredentialOwner.User({ userId: "user-1" }),
  provider: PROVIDER,
  affinityKey: "conversation-1",
} as const;

const account = (id: string, overrides?: Partial<ModelAccount>): ModelAccount => ({
  id,
  provider: PROVIDER,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
  ...overrides,
});

const fableLimit = (overrides: Partial<AccountScopedLimit>): AccountScopedLimit => ({
  family: "fable",
  label: "Fable",
  usedPercent: Option.none(),
  resetsAt: Option.none(),
  limitedUntil: Option.none(),
  ...overrides,
});

const sessionUsed = (usedPercent: number) =>
  Option.some({ usedPercent, resetsAt: Option.some(LATER) });

const model = (id: string): ModelDetails => ({ provider: PROVIDER, id, displayName: id });

const providerLayer = (accounts: readonly ModelAccount[]) =>
  Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: () => Effect.succeed(accounts),
  } as unknown as typeof UserModelCredentialsProvider.Service);

const withRedis = (accounts: readonly ModelAccount[]) =>
  Layer.merge(RedisTestLayer, providerLayer(accounts));

const cacheModels = (accountId: string, models: readonly ModelDetails[]) =>
  runRedisCommand((redis) =>
    redis.set(`reintersect::{models}::${PROVIDER}::${accountId}`, JSON.stringify(models)),
  );

const select = (exclude = HashSet.empty<string>(), modelId = MODEL_ID) =>
  selectAccount({
    owner: BINDING.owner,
    provider: PROVIDER,
    modelId: Option.some(modelId),
    affinityKey: Option.some(BINDING.affinityKey),
    exclude,
  }).pipe(Effect.map((selected) => Option.map(selected, ({ id }) => id)));

describe("selectAccount", () => {
  it.effect("keeps a conversation on its bound account", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "busy" });

      expect(yield* select()).toEqual(Option.some("busy"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("busy"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("idle", { session: sessionUsed(10) }),
          account("busy", { session: sessionUsed(80) }),
        ]),
      ),
    ),
  );

  it.effect("rebinds a limited bound account to the account with the most headroom", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "limited" });

      expect(yield* select()).toEqual(Option.some("idle"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("idle"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("limited", { limitedUntil: Option.some(SOON) }),
          account("half", { session: sessionUsed(50) }),
          account("idle", { session: sessionUsed(20) }),
        ]),
      ),
    ),
  );

  it.effect("rebinds away from an account on extra usage when another is not", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "extra" });

      expect(yield* select()).toEqual(Option.some("plan"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("plan"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("extra", { usingExtraUsage: true }),
          account("plan", { session: sessionUsed(90) }),
        ]),
      ),
    ),
  );

  it.effect("stays on an extra-usage binding when every account is on extra usage", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "second" });

      expect(yield* select()).toEqual(Option.some("second"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("first", { usingExtraUsage: true }),
          account("second", { usingExtraUsage: true }),
        ]),
      ),
    ),
  );

  it.effect("skips an account whose cached models lack the requested model", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* cacheModels("unsupported", [model("claude-haiku-4-5")]);
      yield* cacheModels("supported", [model("claude-haiku-4-5"), model(MODEL_ID)]);

      expect(yield* select()).toEqual(Option.some("supported"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("supported"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("unsupported"),
          account("supported", { session: sessionUsed(60) }),
          account("refresh-failed", { refreshFailedAt: Option.some(NOW) }),
        ]),
      ),
    ),
  );

  it.effect("falls back to the earliest limit when every account is limited", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());

      expect(yield* select()).toEqual(Option.some("sooner"));
      expect(yield* select(HashSet.make("sooner"))).toEqual(Option.some("later"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("later", { limitedUntil: Option.some(LATER) }),
          account("sooner", { limitedUntil: Option.some(SOON) }),
        ]),
      ),
    ),
  );

  it.effect("moves a conversation off an account whose model family is limited", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "fable-limited" });

      expect(yield* select()).toEqual(Option.some("fable-limited"));
      expect(yield* select(HashSet.empty(), FABLE_MODEL_ID)).toEqual(Option.some("other"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("other"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("fable-limited", {
            session: sessionUsed(10),
            scoped: [fableLimit({ limitedUntil: Option.some(LATER) })],
          }),
          account("other", { session: sessionUsed(60) }),
        ]),
      ),
    ),
  );

  it.effect("weighs the requested family's usage when picking by headroom", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());

      expect(yield* select(HashSet.empty(), FABLE_MODEL_ID)).toEqual(Option.some("fable-light"));
    }).pipe(
      Effect.provide(
        providerLayer([
          account("fable-heavy", {
            session: sessionUsed(5),
            scoped: [fableLimit({ usedPercent: Option.some(85), resetsAt: Option.some(LATER) })],
          }),
          account("fable-light", { session: sessionUsed(30) }),
        ]),
      ),
    ),
  );

  it.effect("falls back to the account whose family limit lifts first", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());

      expect(yield* select(HashSet.empty(), FABLE_MODEL_ID)).toEqual(Option.some("sooner"));
    }).pipe(
      Effect.provide(
        providerLayer([
          account("later", { scoped: [fableLimit({ limitedUntil: Option.some(LATER) })] }),
          account("sooner", { scoped: [fableLimit({ limitedUntil: Option.some(SOON) })] }),
        ]),
      ),
    ),
  );

  it.effect("rebinds a conversation off an account whose weekly window is full", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "weekly-full" });

      expect(yield* select()).toEqual(Option.some("other"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("other"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("weekly-full", {
            weekly: Option.some({ usedPercent: 100, resetsAt: Option.some(LATER) }),
          }),
          account("other", { session: sessionUsed(90) }),
        ]),
      ),
    ),
  );

  it.effect("picks only a usable account outside the tried ones when asked to", () => {
    const selectUsable = (exclude: HashSet.HashSet<string>) =>
      selectAccount({
        owner: BINDING.owner,
        provider: PROVIDER,
        modelId: Option.some(MODEL_ID),
        affinityKey: Option.some(BINDING.affinityKey),
        exclude,
        usableOnly: true,
      }).pipe(Effect.map((selected) => Option.map(selected, ({ id }) => id)));

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());
      yield* writeBinding({ ...BINDING, accountId: "tried" });

      expect(yield* selectUsable(HashSet.make("tried"))).toEqual(Option.some("fresh"));
      expect(yield* readBinding(BINDING)).toEqual(Option.some("fresh"));
      expect(yield* selectUsable(HashSet.make("tried", "fresh"))).toEqual(Option.none());
      expect(yield* select(HashSet.make("tried", "fresh"))).toEqual(Option.some("limited"));
    }).pipe(
      Effect.provide(
        withRedis([
          account("tried", { session: sessionUsed(10) }),
          account("fresh", { session: sessionUsed(50) }),
          account("limited", { limitedUntil: Option.some(SOON) }),
        ]),
      ),
    );
  });

  it.effect("returns none without accounts", () =>
    Effect.gen(function* () {
      expect(yield* select()).toEqual(Option.none());
      expect(yield* readBinding(BINDING)).toEqual(Option.none());
    }).pipe(Effect.provide(withRedis([]))),
  );

  it.effect("selects by headroom without Redis", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());

      expect(yield* select()).toEqual(Option.some("idle"));
      expect(yield* select(HashSet.make("idle"))).toEqual(Option.some("busy"));
    }).pipe(
      Effect.provide(
        providerLayer([
          account("busy", { session: sessionUsed(70) }),
          account("idle", { session: sessionUsed(5) }),
        ]),
      ),
    ),
  );
});
