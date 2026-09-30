import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Ref } from "effect";
import { CodexAdapter } from "#services/userModelCredentials/adapters/codex/adapter";
import {
  CODEX_CLIENT_VERSION,
  ORIGINATOR,
} from "#services/userModelCredentials/adapters/codex/constants";

const SPECIFICS: SpecificsWithoutDBAKeys<"OpenAICodex"> = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  idToken: null,
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "acct-1",
  email: "someone@example.com",
  scope: null,
  tokenType: "Bearer",
};

const USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";

const PRO_BODY = {
  plan_type: "pro",
  rate_limit: {
    allowed: true,
    limit_reached: false,
    primary_window: {
      used_percent: 96,
      limit_window_seconds: 604_800,
      reset_after_seconds: 290_729,
      reset_at: 1_791_068_737,
    },
    secondary_window: null,
  },
  credits: { has_credits: true, unlimited: false, overage_limit_reached: false, balance: "62500" },
  rate_limit_reached_type: null,
};

const SESSION_WINDOW = { used_percent: 37, limit_window_seconds: 18_000, reset_at: 1_790_790_000 };
const WEEKLY_WINDOW = { used_percent: 61, limit_window_seconds: 604_800, reset_at: 1_791_200_000 };

const plusBody = (primary: unknown, secondary: unknown) => ({
  plan_type: "plus",
  rate_limit: { primary_window: primary, secondary_window: secondary },
  credits: { has_credits: false },
});

const PLUS_SNAPSHOT = Option.some({
  session: Option.some({ usedPercent: 37, resetsAt: Option.some(new Date(1_790_790_000 * 1000)) }),
  weekly: Option.some({ usedPercent: 61, resetsAt: Option.some(new Date(1_791_200_000 * 1000)) }),
  scoped: [],
  usingExtraUsage: false,
  planType: Option.some("plus"),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetchUsage = (reply: () => Response) =>
  CodexAdapter.fetchUsage(SPECIFICS).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, reply()))),
    ),
  );

describe("CodexAdapter.fetchUsage", () => {
  it.effect("reads the weekly-only Pro capture", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage(() => json(PRO_BODY));

      expect(usage).toEqual(
        Option.some({
          session: Option.none(),
          weekly: Option.some({
            usedPercent: 96,
            resetsAt: Option.some(new Date(1_791_068_737 * 1000)),
          }),
          scoped: [],
          usingExtraUsage: false,
          planType: Option.some("pro"),
        }),
      );
    }),
  );

  it.effect("sends the headers the Codex runtime sends", () =>
    CodexAdapter.fetchUsage(SPECIFICS).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => {
            expect(request.url).toBe(USAGE_URL);
            expect(request.method).toBe("GET");
            expect(request.headers).toMatchObject({
              authorization: "Bearer access-1",
              "chatgpt-account-id": "acct-1",
              originator: ORIGINATOR,
              version: CODEX_CLIENT_VERSION,
              "user-agent": `${ORIGINATOR}/${CODEX_CLIENT_VERSION}`,
            });

            return HttpClientResponse.fromWeb(request, json(PRO_BODY));
          }),
        ),
      ),
    ),
  );

  it.effect("reads the five-hour and weekly windows of a Plus account", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage(() => json(plusBody(SESSION_WINDOW, WEEKLY_WINDOW)));

      expect(usage).toEqual(PLUS_SNAPSHOT);
    }),
  );

  it.effect("maps windows by their length when primary is weekly and secondary is five-hour", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage(() => json(plusBody(WEEKLY_WINDOW, SESSION_WINDOW)));

      expect(usage).toEqual(PLUS_SNAPSHOT);
    }),
  );

  it.effect("ignores a window whose length is neither five hours nor a week", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage(() =>
        json(plusBody({ used_percent: 100, limit_window_seconds: 3600, reset_at: 1 }, null)),
      );

      expect(usage).toEqual(
        Option.some({
          session: Option.none(),
          weekly: Option.none(),
          scoped: [],
          usingExtraUsage: false,
          planType: Option.some("plus"),
        }),
      );
    }),
  );

  it.effect.each([
    { usedPercent: 100, hasCredits: true, expected: true },
    { usedPercent: 100, hasCredits: false, expected: false },
    { usedPercent: 96, hasCredits: true, expected: false },
  ])(
    "reports extra usage $expected at $usedPercent% with credits $hasCredits",
    ({ usedPercent, hasCredits, expected }) =>
      Effect.gen(function* () {
        const usage = yield* fetchUsage(() =>
          json({
            ...PRO_BODY,
            rate_limit: {
              primary_window: { ...PRO_BODY.rate_limit.primary_window, used_percent: usedPercent },
            },
            credits: { has_credits: hasCredits },
          }),
        );

        expect(Option.map(usage, (snapshot) => snapshot.usingExtraUsage)).toEqual(
          Option.some(expected),
        );
      }),
  );

  it.effect("lowercases the plan type", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage(() => json({ ...PRO_BODY, plan_type: "Pro" }));

      expect(Option.flatMap(usage, (snapshot) => snapshot.planType)).toEqual(Option.some("pro"));
    }),
  );

  it.effect("returns none without a request when the account id is unknown", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make(0);

      const usage = yield* CodexAdapter.fetchUsage({ ...SPECIFICS, accountId: null }).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Ref.update(requests, (count) => count + 1).pipe(
              Effect.as(HttpClientResponse.fromWeb(request, json(PRO_BODY))),
            ),
          ),
        ),
      );

      expect(usage).toEqual(Option.none());
      expect(yield* Ref.get(requests)).toBe(0);
    }),
  );

  it.effect("returns none when neither a window nor a plan type is known", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage(() => json({ rate_limit: null, credits: null }));

      expect(usage).toEqual(Option.none());
    }),
  );

  it.effect("fails with the adapter error when the usage call is rejected", () =>
    Effect.gen(function* () {
      const error = yield* fetchUsage(() => json({ detail: "Unauthorized" }, 401)).pipe(
        Effect.flip,
      );

      expect(error._tag).toBe("UserModelCredentialsAdapterError");
      expect(error.cause._tag).toBe("UserModelCredentialsAdapterFailedToResponseCause");
    }),
  );
});
