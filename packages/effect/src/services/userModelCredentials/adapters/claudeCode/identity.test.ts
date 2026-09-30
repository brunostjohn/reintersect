import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientResponse } from "@effect/platform";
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

const PROFILE_URL = "https://api.anthropic.com/api/oauth/profile";

const profileBody = (organizationType: string | null, rateLimitTier: string | null) => ({
  account: {
    uuid: "account-1",
    email: "someone@example.com",
    has_claude_max: true,
    has_claude_pro: false,
  },
  organization: {
    uuid: "organization-1",
    name: "someone@example.com's Organization",
    organization_type: organizationType,
    rate_limit_tier: rateLimitTier,
    has_extra_usage_enabled: false,
    subscription_status: "active",
  },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetchIdentity = (reply: () => Response) =>
  ClaudeCodeAdapter.fetchIdentity(SPECIFICS).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, reply()))),
    ),
  );

describe("ClaudeCodeAdapter.fetchIdentity", () => {
  it.effect("reads a personal Max 20x account from the live capture", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity(() =>
        json(profileBody("claude_max", "default_claude_max_20x")),
      );

      expect(identity).toEqual(
        Option.some({
          organizationId: Option.some("organization-1"),
          organizationName: Option.some("someone@example.com's Organization"),
          kind: Option.some("Personal"),
          planType: Option.some("max_20x"),
          planName: Option.some("Max 20x"),
        }),
      );
    }),
  );

  it.effect("calls the profile endpoint with the OAuth headers the CLI sends", () =>
    ClaudeCodeAdapter.fetchIdentity(SPECIFICS).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => {
            expect(request.url).toBe(PROFILE_URL);
            expect(request.method).toBe("GET");
            expect(request.headers).toMatchObject({
              authorization: "Bearer access-1",
              "anthropic-beta": OAUTH_BETA,
              "user-agent": CLAUDE_CODE_USER_AGENT,
            });

            return HttpClientResponse.fromWeb(
              request,
              json(profileBody("claude_max", "default_claude_max_20x")),
            );
          }),
        ),
      ),
    ),
  );

  it.effect("reads a Team organization account", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity(() =>
        json({
          account: { uuid: "account-1", email: "someone@acme.example" },
          organization: {
            uuid: "organization-acme",
            name: "Acme",
            organization_type: "claude_team",
            rate_limit_tier: "default_claude_team",
          },
        }),
      );

      expect(identity).toEqual(
        Option.some({
          organizationId: Option.some("organization-acme"),
          organizationName: Option.some("Acme"),
          kind: Option.some("Organization"),
          planType: Option.some("team"),
          planName: Option.some("Team"),
        }),
      );
    }),
  );

  it.effect.each([
    {
      organizationType: "claude_max",
      tier: "default_claude_max_5x",
      kind: "Personal",
      plan: "Max 5x",
    },
    { organizationType: "claude_max", tier: null, kind: "Personal", plan: "Max" },
    { organizationType: "claude_pro", tier: "default_claude_pro", kind: "Personal", plan: "Pro" },
    { organizationType: "claude_free", tier: null, kind: "Personal", plan: null },
    {
      organizationType: "claude_enterprise",
      tier: null,
      kind: "Organization",
      plan: "Enterprise",
    },
  ])(
    "maps $organizationType with tier $tier to $kind and plan $plan",
    ({ organizationType, tier, kind, plan }) =>
      Effect.gen(function* () {
        const identity = yield* fetchIdentity(() => json(profileBody(organizationType, tier)));

        expect(Option.flatMap(identity, (details) => details.kind)).toEqual(Option.some(kind));
        expect(Option.flatMap(identity, (details) => details.planName)).toEqual(
          Option.fromNullable(plan),
        );
      }),
  );

  it.effect("leaves the kind and plan unknown for an unrecognised organization type", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity(() =>
        json(profileBody("claude_something_new", "default_claude_something_new")),
      );

      expect(identity).toEqual(
        Option.some({
          organizationId: Option.some("organization-1"),
          organizationName: Option.some("someone@example.com's Organization"),
          kind: Option.none(),
          planType: Option.none(),
          planName: Option.none(),
        }),
      );
    }),
  );

  it.effect("returns none when the profile has no organization", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity(() => json({ organization: null }));

      expect(identity).toEqual(Option.none());
    }),
  );

  it.effect("fails with the adapter error when the profile call is rejected", () =>
    Effect.gen(function* () {
      const error = yield* fetchIdentity(() =>
        json({ error: { type: "authentication_error" } }, 401),
      ).pipe(Effect.flip);

      expect(error._tag).toBe("UserModelCredentialsAdapterError");
      expect(error.cause._tag).toBe("UserModelCredentialsAdapterFailedToResponseCause");
    }),
  );
});
