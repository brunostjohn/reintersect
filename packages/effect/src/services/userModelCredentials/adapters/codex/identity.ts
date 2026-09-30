import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { ModelAccountKind } from "@reintersect/database";
import { Array, Effect, Option, pipe, Record, Schema, String } from "effect";
import { CODEX_API_ORIGIN } from "#ai/adapters/codex/constants";
import {
  CODEX_CLIENT_VERSION,
  CODEX_USER_AGENT,
  ORIGINATOR,
} from "#services/userModelCredentials/adapters/codex/constants";
import { wrapRequestEffectErrors } from "#services/userModelCredentials/adapters/utils";

const CODEX_ACCOUNTS_URL = `${CODEX_API_ORIGIN}/backend-api/accounts/check/v4-2023-04-27`;

const CODEX_ACCOUNT_KINDS: Record.ReadonlyRecord<string, ModelAccountKind> = {
  personal: ModelAccountKind.Personal,
  workspace: ModelAccountKind.Organization,
};

const CodexAccountsResponseSchema = Schema.Struct({
  accounts: Schema.Record({
    key: Schema.String,
    value: Schema.Struct({
      account: Schema.Struct({
        account_id: Schema.String,
        structure: Schema.String,
        name: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
        plan_type: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
        plan_display_name: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
      }),
    }),
  }),
});

export const fetchCodexIdentity = Effect.fn("CodexAdapter.fetchIdentity")(function* ({
  accessToken,
  accountId,
}: SpecificsWithoutDBAKeys<"OpenAICodex">) {
  const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

  if (accountId === null) return Option.none();

  const request = HttpClientRequest.get(CODEX_ACCOUNTS_URL).pipe(
    HttpClientRequest.setHeaders({
      Authorization: `Bearer ${accessToken}`,
      originator: ORIGINATOR,
      version: CODEX_CLIENT_VERSION,
      "User-Agent": CODEX_USER_AGENT,
      accept: "application/json",
    }),
  );

  const { accounts } = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(CodexAccountsResponseSchema)),
      wrapRequestEffectErrors,
    );

  return pipe(
    Record.values(accounts),
    Array.findFirst(({ account }) => account.account_id === accountId),
    Option.map(({ account }) => {
      const kind = Record.get(CODEX_ACCOUNT_KINDS, account.structure);

      return {
        organizationId: Option.some(account.account_id),
        organizationName: pipe(
          account.name,
          Option.filter(String.isNonEmpty),
          Option.filter(() => Option.contains(kind, ModelAccountKind.Organization)),
        ),
        kind,
        planType: pipe(
          account.plan_type,
          Option.map(String.toLowerCase),
          Option.filter(String.isNonEmpty),
        ),
        planName: Option.filter(account.plan_display_name, String.isNonEmpty),
      };
    }),
  );
});
