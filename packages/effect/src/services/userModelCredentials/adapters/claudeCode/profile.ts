import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Effect, Match, Option, Schema } from "effect";
import {
  ANTHROPIC_API_ORIGIN,
  CLAUDE_CODE_USER_AGENT,
  OAUTH_BETA,
} from "#ai/adapters/claudeCode/constants";
import { wrapRequestEffectErrors } from "#services/userModelCredentials/adapters/utils";

const ClaudeOrganizationSchema = Schema.Struct({
  uuid: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
  name: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
  organization_type: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
  rate_limit_tier: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
});

const ClaudeProfileResponseSchema = Schema.Struct({
  organization: Schema.optionalWith(ClaudeOrganizationSchema, { nullable: true, as: "Option" }),
});

type ClaudeOrganization = typeof ClaudeOrganizationSchema.Type;

export const claudeOAuthRequest = (path: string, accessToken: string) =>
  HttpClientRequest.get(`${ANTHROPIC_API_ORIGIN}${path}`).pipe(
    HttpClientRequest.setHeaders({
      Authorization: `Bearer ${accessToken}`,
      "anthropic-beta": OAUTH_BETA,
      "User-Agent": CLAUDE_CODE_USER_AGENT,
    }),
  );

export const fetchClaudeProfile = Effect.fn("ClaudeCodeAdapter.fetchProfile")(function* (
  accessToken: string,
) {
  const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

  return yield* client
    .execute(claudeOAuthRequest("/api/oauth/profile", accessToken))
    .pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(ClaudeProfileResponseSchema)),
      wrapRequestEffectErrors,
    );
});

const maxPlan = (tier: string) =>
  Match.value(tier).pipe(
    Match.when(
      (value) => value.includes("20x"),
      () => ({ planType: "max_20x", planName: "Max 20x" }),
    ),
    Match.when(
      (value) => value.includes("5x"),
      () => ({ planType: "max_5x", planName: "Max 5x" }),
    ),
    Match.orElse(() => ({ planType: "max", planName: "Max" })),
  );

export const claudePlan = (organization: ClaudeOrganization) =>
  Option.flatMap(organization.organization_type, (organizationType) =>
    Match.value(organizationType).pipe(
      Match.when("claude_max", () =>
        Option.some(maxPlan(Option.getOrElse(organization.rate_limit_tier, () => ""))),
      ),
      Match.when("claude_pro", () => Option.some({ planType: "pro", planName: "Pro" })),
      Match.when("claude_team", () => Option.some({ planType: "team", planName: "Team" })),
      Match.when("claude_enterprise", () =>
        Option.some({ planType: "enterprise", planName: "Enterprise" }),
      ),
      Match.orElse(() => Option.none()),
    ),
  );
