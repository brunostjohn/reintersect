import type { HttpClientRequest } from "@effect/platform";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientError, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { CLAUDE_CODE_USER_AGENT, OAUTH_BETA } from "#ai/adapters/claudeCode/constants";
import { ClaudeCodeAdapter } from "#services/userModelCredentials/adapters/claudeCode/adapter";

const SPECIFICS: SpecificsWithoutDBAKeys<"AnthropicClaudeCode"> = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "account-1",
  email: "someone@example.com",
  deviceId: "f".repeat(64),
};

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const PROFILE_URL = "https://api.anthropic.com/api/oauth/profile";

const MAX_USAGE_BODY = {
  five_hour: { utilization: 52, resets_at: "2026-09-30T18:19:59.698071+00:00" },
  seven_day: { utilization: 14, resets_at: "2026-10-06T11:59:59.698096+00:00" },
  seven_day_opus: null,
  seven_day_sonnet: null,
  extra_usage: { is_enabled: false, utilization: null, spend_limit_reached: false },
};

const SESSION_LIMIT = {
  kind: "session",
  group: "session",
  percent: 52,
  severity: "normal",
  resets_at: "2026-09-30T18:19:59.510188+00:00",
  scope: null,
  is_active: true,
};

const fableLimit = (percent: number) => ({
  kind: "weekly_scoped",
  group: "weekly",
  percent,
  severity: "critical",
  resets_at: "2026-10-06T11:59:59.510486+00:00",
  scope: { model: { id: null, display_name: "Fable" }, surface: null },
  is_active: true,
});

const profileBody = (organizationType: string | null, rateLimitTier: string | null) => ({
  account: { uuid: "account-1", email: "someone@example.com", has_claude_max: true },
  organization: {
    uuid: "organization-1",
    organization_type: organizationType,
    rate_limit_tier: rateLimitTier,
    has_extra_usage_enabled: false,
    subscription_status: "active",
  },
});

const MAX_PROFILE_BODY = profileBody("claude_max", "default_claude_max_20x");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Replies {
  readonly usage: () => Response;
  readonly profile: (
    request: HttpClientRequest.HttpClientRequest,
  ) => Effect.Effect<Response, HttpClientError.RequestError>;
}

const fetchUsage = ({ usage, profile }: Replies) =>
  ClaudeCodeAdapter.fetchUsage(SPECIFICS).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        request.url === USAGE_URL
          ? Effect.succeed(HttpClientResponse.fromWeb(request, usage()))
          : Effect.map(profile(request), (response) =>
              HttpClientResponse.fromWeb(request, response),
            ),
      ),
    ),
  );

const profileReply = (body: unknown) => () => Effect.succeed(json(body));

describe("ClaudeCodeAdapter.fetchUsage", () => {
  it.effect("reads both windows and the Max 20x plan from the live capture", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage({
        usage: () => json(MAX_USAGE_BODY),
        profile: profileReply(MAX_PROFILE_BODY),
      });

      expect(usage).toEqual(
        Option.some({
          session: Option.some({
            usedPercent: 52,
            resetsAt: Option.some(new Date("2026-09-30T18:19:59.698Z")),
          }),
          weekly: Option.some({
            usedPercent: 14,
            resetsAt: Option.some(new Date("2026-10-06T11:59:59.698Z")),
          }),
          scoped: [],
          usingExtraUsage: false,
          planType: Option.some("max_20x"),
        }),
      );
    }),
  );

  it.effect("calls both endpoints with the OAuth headers the CLI sends", () =>
    ClaudeCodeAdapter.fetchUsage(SPECIFICS).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => {
            expect([USAGE_URL, PROFILE_URL]).toContain(request.url);
            expect(request.method).toBe("GET");
            expect(request.headers).toMatchObject({
              authorization: "Bearer access-1",
              "anthropic-beta": OAUTH_BETA,
              "user-agent": CLAUDE_CODE_USER_AGENT,
            });

            return HttpClientResponse.fromWeb(
              request,
              json(request.url === USAGE_URL ? MAX_USAGE_BODY : MAX_PROFILE_BODY),
            );
          }),
        ),
      ),
    ),
  );

  describe.each([
    { name: "a server error", profile: () => Effect.succeed(json({ error: "boom" }, 500)) },
    {
      name: "a body that is not JSON",
      profile: () =>
        Effect.succeed(new Response("<html></html>", { headers: { "content-type": "text/html" } })),
    },
    {
      name: "a transport failure",
      profile: (request: HttpClientRequest.HttpClientRequest) =>
        Effect.fail(new HttpClientError.RequestError({ request, reason: "Transport" })),
    },
  ])("when the profile call fails with $name", ({ profile }) => {
    it.effect("keeps the usage windows and leaves the plan type unknown", () =>
      Effect.gen(function* () {
        const usage = yield* fetchUsage({ usage: () => json(MAX_USAGE_BODY), profile });

        expect(Option.map(usage, (snapshot) => snapshot.planType)).toEqual(
          Option.some(Option.none()),
        );
        expect(
          Option.flatMap(usage, (snapshot) =>
            Option.map(snapshot.session, (window) => window.usedPercent),
          ),
        ).toEqual(Option.some(52));
      }),
    );
  });

  it.effect("fails with the adapter error when the usage call is rejected", () =>
    Effect.gen(function* () {
      const error = yield* fetchUsage({
        usage: () => json({ error: { type: "authentication_error" } }, 401),
        profile: profileReply(MAX_PROFILE_BODY),
      }).pipe(Effect.flip);

      expect(error._tag).toBe("UserModelCredentialsAdapterError");
      expect(error.cause._tag).toBe("UserModelCredentialsAdapterFailedToResponseCause");
    }),
  );

  it.effect.each([
    { utilization: 100, isEnabled: true, expected: true },
    { utilization: 100, isEnabled: false, expected: false },
    { utilization: 99, isEnabled: true, expected: false },
  ])(
    "reports extra usage $expected at $utilization% with extra usage enabled $isEnabled",
    ({ utilization, isEnabled, expected }) =>
      Effect.gen(function* () {
        const usage = yield* fetchUsage({
          usage: () =>
            json({
              ...MAX_USAGE_BODY,
              five_hour: { utilization, resets_at: null },
              extra_usage: { is_enabled: isEnabled },
            }),
          profile: profileReply(MAX_PROFILE_BODY),
        });

        expect(Option.map(usage, (snapshot) => snapshot.usingExtraUsage)).toEqual(
          Option.some(expected),
        );
      }),
  );

  it.effect.each([
    {
      organizationType: "claude_max",
      tier: "default_claude_max_5x",
      expected: Option.some("max_5x"),
    },
    { organizationType: "claude_max", tier: "default_claude_max", expected: Option.some("max") },
    { organizationType: "claude_max", tier: null, expected: Option.some("max") },
    { organizationType: "claude_pro", tier: "default_claude_pro", expected: Option.some("pro") },
    { organizationType: "claude_team", tier: "default_claude_team", expected: Option.some("team") },
    { organizationType: "claude_enterprise", tier: null, expected: Option.some("enterprise") },
    { organizationType: "claude_free", tier: null, expected: Option.none() },
    { organizationType: null, tier: null, expected: Option.none() },
  ])(
    "maps $organizationType with tier $tier to its plan type",
    ({ organizationType, tier, expected }) =>
      Effect.gen(function* () {
        const usage = yield* fetchUsage({
          usage: () => json(MAX_USAGE_BODY),
          profile: profileReply(profileBody(organizationType, tier)),
        });

        expect(Option.map(usage, (snapshot) => snapshot.planType)).toEqual(Option.some(expected));
      }),
  );

  it.effect("returns none when neither a window nor a plan type is known", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage({
        usage: () => json({ five_hour: null, seven_day: null, extra_usage: null }),
        profile: profileReply({ organization: null }),
      });

      expect(usage).toEqual(Option.none());
    }),
  );

  it.effect("reads the model-scoped weekly limits and ignores the account-wide entries", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage({
        usage: () =>
          json({
            ...MAX_USAGE_BODY,
            limits: [
              SESSION_LIMIT,
              fableLimit(100),
              { ...fableLimit(40), scope: { model: { id: null, display_name: "  " } } },
              { ...fableLimit(40), scope: { model: null, surface: "cowork" } },
              { ...fableLimit(40), kind: "weekly_all", scope: null },
            ],
          }),
        profile: profileReply(MAX_PROFILE_BODY),
      });

      expect(Option.map(usage, (snapshot) => snapshot.scoped)).toEqual(
        Option.some([
          {
            family: "fable",
            label: "Fable",
            usedPercent: 100,
            resetsAt: Option.some(new Date("2026-10-06T11:59:59.510Z")),
          },
        ]),
      );
    }),
  );

  it.effect(
    "reads the legacy Opus and Sonnet windows unless a scoped limit already covers them",
    () =>
      Effect.gen(function* () {
        const usage = yield* fetchUsage({
          usage: () =>
            json({
              ...MAX_USAGE_BODY,
              seven_day_opus: { utilization: 30, resets_at: "2026-10-06T11:59:59.510Z" },
              seven_day_sonnet: { utilization: 20, resets_at: null },
              limits: [
                {
                  ...fableLimit(70),
                  scope: { model: { id: null, display_name: "Opus" }, surface: null },
                },
              ],
            }),
          profile: profileReply(MAX_PROFILE_BODY),
        });

        expect(Option.map(usage, (snapshot) => snapshot.scoped)).toEqual(
          Option.some([
            {
              family: "opus",
              label: "Opus",
              usedPercent: 70,
              resetsAt: Option.some(new Date("2026-10-06T11:59:59.510Z")),
            },
            { family: "sonnet", label: "Sonnet", usedPercent: 20, resetsAt: Option.none() },
          ]),
        );
      }),
  );

  it.effect("reports usage that only carries a model-scoped limit", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage({
        usage: () => json({ five_hour: null, seven_day: null, limits: [fableLimit(55)] }),
        profile: profileReply({ organization: null }),
      });

      expect(Option.map(usage, (snapshot) => snapshot.scoped.length)).toEqual(Option.some(1));
    }),
  );

  it.effect("drops a reset time it cannot parse", () =>
    Effect.gen(function* () {
      const usage = yield* fetchUsage({
        usage: () => json({ five_hour: { utilization: 12, resets_at: "soon" } }),
        profile: profileReply(MAX_PROFILE_BODY),
      });

      expect(Option.flatMap(usage, (snapshot) => snapshot.session)).toEqual(
        Option.some({ usedPercent: 12, resetsAt: Option.none() }),
      );
    }),
  );
});
