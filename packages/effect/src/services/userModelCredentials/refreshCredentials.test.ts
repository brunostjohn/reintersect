import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import { HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Deferred, Effect, Exit, Fiber, Layer, Option, Ref, Stream } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterSetupFailedCause,
} from "#errors/index";
import { refreshCredentials } from "#services/userModelCredentials/refreshCredentials";
import { credentialRefreshes } from "#services/userModelCredentials/refreshEvents";
import { RedisTestLayer } from "#testFixtures/redis";
import { CredentialOwner, type SpecificsWithoutDBAKeys } from "#types/modelAuth";

const USER_ID = "usr_race";

const AUTH_ID = "auth_race";

const STALE = new Date("2020-01-01T00:00:00.000Z");

const FRESH = new Date("2099-01-01T00:00:00.000Z");

type CodexSpecifics = SpecificsWithoutDBAKeys<"OpenAICodex">;

const initialSpecifics: CodexSpecifics = {
  accessToken: "access-initial",
  refreshToken: "refresh-initial",
  idToken: null,
  expiresAt: STALE,
  accountId: "acct",
  email: "race@example.com",
  scope: null,
  tokenType: "Bearer",
};

interface Recorder {
  readonly row: Ref.Ref<CodexSpecifics>;
  readonly spent: Ref.Ref<ReadonlyArray<string>>;
  readonly exchanges: Ref.Ref<number>;
  readonly failuresRecorded: Ref.Ref<number>;
}

const makeRecorder = Effect.all({
  row: Ref.make(initialSpecifics),
  spent: Ref.make<ReadonlyArray<string>>([]),
  exchanges: Ref.make(0),
  failuresRecorded: Ref.make(0),
});

const prismaLayer = ({ row, failuresRecorded }: Recorder) =>
  Layer.succeed(PrismaService, {
    thirdPartyModelAuth: {
      findFirst: () =>
        Ref.get(row).pipe(
          Effect.map((specifics) => ({
            id: AUTH_ID,
            provider: "OpenAICodex",
            codexProviderSpecifics: specifics,
            anthropicClaudeCodeProviderSpecifics: null,
          })),
        ),
      update: ({ data }: { data: Record<string, { upsert: { update: CodexSpecifics } }> }) =>
        Ref.set(row, data.codexProviderSpecifics.upsert.update).pipe(Effect.as({ id: AUTH_ID })),
      updateMany: () => Ref.update(failuresRecorded, (count) => count + 1).pipe(Effect.as({})),
    },
  } as unknown as PrismaService);

const rejectingAdapter = ({ spent, exchanges }: Recorder) =>
  ({
    needsRefresh: (specifics: CodexSpecifics) =>
      Effect.succeed(specifics.expiresAt === null || specifics.expiresAt.getTime() <= Date.now()),
    refreshTokenIfExpired: (specifics: CodexSpecifics) =>
      Effect.gen(function* () {
        yield* Effect.sleep("20 millis");

        const alreadySpent = yield* Ref.get(spent);

        if (alreadySpent.includes(specifics.refreshToken))
          return yield* new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterSetupFailedCause({
              originalError: Option.some(new Error("refresh token already used")),
            }),
          });

        yield* Ref.update(spent, (tokens) => [...tokens, specifics.refreshToken]);

        const exchange = yield* Ref.updateAndGet(exchanges, (count) => count + 1);

        return {
          refreshed: true,
          specifics: {
            ...specifics,
            accessToken: `access-${exchange}`,
            refreshToken: `refresh-${exchange}`,
            expiresAt: FRESH,
          },
        };
      }),
  }) as unknown as UserModelCredentialsAdapter<"OpenAICodex">;

describe("refreshCredentials under contention", () => {
  it.live("spends one refresh token no matter how many sessions ask at once", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      const adapter = rejectingAdapter(recorder);

      const results = yield* Effect.all(
        Array.from({ length: 6 }, () =>
          refreshCredentials({
            owner: CredentialOwner.User({ userId: USER_ID }),
            accountId: AUTH_ID,
            provider: "OpenAICodex",
            adapter,
            specifics: initialSpecifics,
          }),
        ),
        { concurrency: "unbounded" },
      ).pipe(Effect.provide(prismaLayer(recorder)));

      expect(yield* Ref.get(recorder.exchanges)).toBe(1);
      expect(new Set(results.map(({ specifics }) => specifics.accessToken))).toStrictEqual(
        new Set(["access-1"]),
      );
      expect(yield* Ref.get(recorder.failuresRecorded)).toBe(0);
      expect((yield* Ref.get(recorder.row)).refreshToken).toBe("refresh-1");
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, HttpClientStub))),
  );

  it.live("persists a rotated refresh token even when the caller is interrupted mid-exchange", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;
      const entered = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();

      const adapter = {
        needsRefresh: () => Effect.succeed(true),
        refreshTokenIfExpired: (specifics: CodexSpecifics) =>
          Effect.gen(function* () {
            yield* Deferred.succeed(entered, undefined);
            yield* Deferred.await(release);

            const exchange = yield* Ref.updateAndGet(recorder.exchanges, (count) => count + 1);

            return {
              refreshed: true,
              specifics: {
                ...specifics,
                accessToken: `access-${exchange}`,
                refreshToken: `refresh-${exchange}`,
                expiresAt: FRESH,
              },
            };
          }),
      } as unknown as UserModelCredentialsAdapter<"OpenAICodex">;

      const fiber = yield* refreshCredentials({
        owner: CredentialOwner.User({ userId: "usr_interrupt" }),
        accountId: "auth_interrupt",
        provider: "OpenAICodex",
        adapter,
        specifics: initialSpecifics,
      }).pipe(Effect.provide(prismaLayer(recorder)), Effect.fork);

      yield* Deferred.await(entered);
      yield* Fiber.interruptFork(fiber);
      yield* Effect.sleep("20 millis");
      yield* Deferred.succeed(release, undefined);

      const exit = yield* Fiber.await(fiber);

      expect(Exit.isInterrupted(exit)).toBe(true);
      expect(yield* Ref.get(recorder.exchanges)).toBe(1);
      expect((yield* Ref.get(recorder.row)).refreshToken).toBe("refresh-1");
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, HttpClientStub))),
  );

  it.live("tells running sessions as soon as it refreshes an account", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;
      const heard = yield* credentialRefreshes("auth_announced").pipe(
        Stream.take(1),
        Stream.runCollect,
        Effect.timeout("5 seconds"),
        Effect.fork,
      );

      yield* Effect.sleep("100 millis");
      yield* refreshCredentials({
        owner: CredentialOwner.User({ userId: USER_ID }),
        accountId: "auth_announced",
        provider: "OpenAICodex",
        adapter: rejectingAdapter(recorder),
        specifics: initialSpecifics,
      }).pipe(Effect.provide(prismaLayer(recorder)));

      expect([...(yield* Fiber.join(heard))]).toStrictEqual(["auth_announced"]);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, HttpClientStub))),
  );

  it.live("refreshes two accounts of one user side by side", () =>
    Effect.gen(function* () {
      const first = yield* makeRecorder;
      const second = yield* makeRecorder;
      const firstEntered = yield* Effect.makeLatch();
      const secondEntered = yield* Effect.makeLatch();

      const meetingAdapter = (recorder: Recorder, mine: Effect.Latch, other: Effect.Latch) =>
        ({
          needsRefresh: (specifics: CodexSpecifics) =>
            Effect.succeed(specifics.expiresAt === STALE),
          refreshTokenIfExpired: (specifics: CodexSpecifics) =>
            Effect.gen(function* () {
              yield* mine.open;
              yield* other.await.pipe(Effect.timeout("10 seconds"));

              const exchange = yield* Ref.updateAndGet(recorder.exchanges, (count) => count + 1);

              return {
                refreshed: true,
                specifics: { ...specifics, refreshToken: `refresh-${exchange}`, expiresAt: FRESH },
              };
            }),
        }) as unknown as UserModelCredentialsAdapter<"OpenAICodex">;

      yield* Effect.all(
        [
          refreshCredentials({
            owner: CredentialOwner.User({ userId: USER_ID }),
            accountId: "auth_first",
            provider: "OpenAICodex",
            adapter: meetingAdapter(first, firstEntered, secondEntered),
            specifics: initialSpecifics,
          }).pipe(Effect.provide(prismaLayer(first))),
          refreshCredentials({
            owner: CredentialOwner.User({ userId: USER_ID }),
            accountId: "auth_second",
            provider: "OpenAICodex",
            adapter: meetingAdapter(second, secondEntered, firstEntered),
            specifics: initialSpecifics,
          }).pipe(Effect.provide(prismaLayer(second))),
        ],
        { concurrency: "unbounded" },
      );

      expect(yield* Ref.get(first.exchanges)).toBe(1);
      expect(yield* Ref.get(second.exchanges)).toBe(1);
      expect((yield* Ref.get(first.row)).refreshToken).toBe("refresh-1");
      expect((yield* Ref.get(second.row)).refreshToken).toBe("refresh-1");
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, HttpClientStub))),
  );
});

const HttpClientStub = Layer.succeed(HttpClient.HttpClient, {} as HttpClient.HttpClient);
