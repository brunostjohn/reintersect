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
  accountId: "acct-personal",
  email: "someone@example.com",
  scope: null,
  tokenType: "Bearer",
};

const ACCOUNTS_URL = "https://chatgpt.com/backend-api/accounts/check/v4-2023-04-27";

const PERSONAL_ACCOUNT = {
  account: {
    account_id: "acct-personal",
    account_user_role: "account-owner",
    structure: "personal",
    name: null,
    plan_type: "Pro",
    plan_display_name: "Pro",
    is_deactivated: false,
  },
  features: ["codex"],
};

const ACCOUNTS_BODY = {
  accounts: {
    default: PERSONAL_ACCOUNT,
    "acct-workspace": {
      account: {
        account_id: "acct-workspace",
        account_user_role: "standard-user",
        structure: "workspace",
        name: "Acme",
        plan_type: "self_serve_business_prolite",
        plan_display_name: "Business",
        is_deactivated: false,
      },
      features: ["codex"],
    },
    "acct-personal": PERSONAL_ACCOUNT,
  },
  account_ordering: ["acct-personal", "acct-workspace"],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetchIdentity = (accountId: string | null, reply: () => Response) =>
  CodexAdapter.fetchIdentity({ ...SPECIFICS, accountId }).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, reply()))),
    ),
  );

describe("CodexAdapter.fetchIdentity", () => {
  it.effect("picks the personal account the credentials belong to", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity("acct-personal", () => json(ACCOUNTS_BODY));

      expect(identity).toEqual(
        Option.some({
          organizationId: Option.some("acct-personal"),
          organizationName: Option.none(),
          kind: Option.some("Personal"),
          planType: Option.some("pro"),
          planName: Option.some("Pro"),
        }),
      );
    }),
  );

  it.effect("picks the workspace account the credentials belong to", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity("acct-workspace", () => json(ACCOUNTS_BODY));

      expect(identity).toEqual(
        Option.some({
          organizationId: Option.some("acct-workspace"),
          organizationName: Option.some("Acme"),
          kind: Option.some("Organization"),
          planType: Option.some("self_serve_business_prolite"),
          planName: Option.some("Business"),
        }),
      );
    }),
  );

  it.effect("sends the headers the Codex runtime sends", () =>
    CodexAdapter.fetchIdentity(SPECIFICS).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => {
            expect(request.url).toBe(ACCOUNTS_URL);
            expect(request.method).toBe("GET");
            expect(request.headers).toMatchObject({
              authorization: "Bearer access-1",
              originator: ORIGINATOR,
              version: CODEX_CLIENT_VERSION,
              "user-agent": `${ORIGINATOR}/${CODEX_CLIENT_VERSION}`,
            });
            expect(request.headers).not.toHaveProperty("chatgpt-account-id");

            return HttpClientResponse.fromWeb(request, json(ACCOUNTS_BODY));
          }),
        ),
      ),
    ),
  );

  it.effect("drops an empty workspace name and plan display name", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity("acct-workspace", () =>
        json({
          accounts: {
            "acct-workspace": {
              account: {
                account_id: "acct-workspace",
                structure: "workspace",
                name: "",
                plan_type: "team",
                plan_display_name: "",
              },
            },
          },
        }),
      );

      expect(Option.flatMap(identity, (details) => details.organizationName)).toEqual(
        Option.none(),
      );
      expect(Option.flatMap(identity, (details) => details.planName)).toEqual(Option.none());
    }),
  );

  it.effect("leaves the kind unknown for an unrecognised structure", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity("acct-other", () =>
        json({
          accounts: {
            "acct-other": {
              account: {
                account_id: "acct-other",
                structure: "enterprise_org",
                name: "Globex",
                plan_type: null,
                plan_display_name: null,
              },
            },
          },
        }),
      );

      expect(identity).toEqual(
        Option.some({
          organizationId: Option.some("acct-other"),
          organizationName: Option.none(),
          kind: Option.none(),
          planType: Option.none(),
          planName: Option.none(),
        }),
      );
    }),
  );

  it.effect("returns none when no account matches the credentials", () =>
    Effect.gen(function* () {
      const identity = yield* fetchIdentity("acct-missing", () => json(ACCOUNTS_BODY));

      expect(identity).toEqual(Option.none());
    }),
  );

  it.effect("returns none without a request when the account id is unknown", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make(0);

      const identity = yield* CodexAdapter.fetchIdentity({ ...SPECIFICS, accountId: null }).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Ref.update(requests, (count) => count + 1).pipe(
              Effect.as(HttpClientResponse.fromWeb(request, json(ACCOUNTS_BODY))),
            ),
          ),
        ),
      );

      expect(identity).toEqual(Option.none());
      expect(yield* Ref.get(requests)).toBe(0);
    }),
  );

  it.effect("fails with the adapter error when the accounts call is rejected", () =>
    Effect.gen(function* () {
      const error = yield* fetchIdentity("acct-personal", () =>
        json({ detail: "Unauthorized" }, 401),
      ).pipe(Effect.flip);

      expect(error._tag).toBe("UserModelCredentialsAdapterError");
      expect(error.cause._tag).toBe("UserModelCredentialsAdapterFailedToResponseCause");
    }),
  );
});
