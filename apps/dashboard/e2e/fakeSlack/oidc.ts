import type { IncomingMessage, ServerResponse } from "node:http";
import { Array, Option, pipe, Schema } from "effect";

export const FAKE_SLACK_USER_COOKIE = "e2e_slack_user";

export const FAKE_SLACK_OIDC_AUTHORIZE_PATH = "/openid/connect/authorize";

const CODE_PREFIX = "fake-slack-oidc-code-";

const TOKEN_PREFIX = "xoxp-fake-slack-oidc-";

const FakeSlackIdentitySchema = Schema.Struct({
  userId: Schema.String,
  teamId: Schema.String,
  name: Schema.String,
});

export type FakeSlackIdentity = typeof FakeSlackIdentitySchema.Type;

const GrantSchema = Schema.Struct({ identity: FakeSlackIdentitySchema, nonce: Schema.String });

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const decodeEncoded = <A, I>(schema: Schema.Schema<A, I>, encoded: string) =>
  Schema.decodeUnknownOption(Schema.parseJson(schema))(
    Buffer.from(encoded, "base64url").toString("utf8"),
  );

const signedInAs = (request: IncomingMessage) =>
  pipe(
    Option.fromNullable(request.headers.cookie),
    Option.flatMap((header) =>
      Array.findFirst(header.split(";"), (part) =>
        part.trim().startsWith(`${FAKE_SLACK_USER_COOKIE}=`),
      ),
    ),
    Option.map((part) => decodeURIComponent(part.trim().slice(FAKE_SLACK_USER_COOKIE.length + 1))),
    Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(FakeSlackIdentitySchema))),
  );

export const fakeSlackUserCookie = (identity: FakeSlackIdentity) => ({
  name: FAKE_SLACK_USER_COOKIE,
  value: encodeURIComponent(JSON.stringify(identity)),
  domain: "127.0.0.1",
  path: "/",
});

interface AuthorizeSlackOidcOptions {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly url: URL;
}

export const authorizeSlackOidc = ({ request, response, url }: AuthorizeSlackOidcOptions) => {
  const redirectUri = url.searchParams.get("redirect_uri");

  if (redirectUri === null) {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: false, error: "invalid_redirect_uri" }));
    return;
  }

  const target = new URL(redirectUri);
  const identity = signedInAs(request);

  target.searchParams.set("state", url.searchParams.get("state") ?? "");

  if (Option.isSome(identity)) {
    const nonce = url.searchParams.get("nonce") ?? "";

    target.searchParams.set("code", `${CODE_PREFIX}${encode({ identity: identity.value, nonce })}`);
  } else {
    target.searchParams.set("error", "access_denied");
  }

  response.writeHead(302, { location: target.toString() });
  response.end();
};

const claims = ({ userId, teamId, name }: FakeSlackIdentity) => ({
  sub: userId,
  "https://slack.com/user_id": userId,
  "https://slack.com/team_id": teamId,
  name,
  picture: null,
});

const exchange = (code: string) =>
  Option.match(
    Option.flatMap(
      Option.liftPredicate(code, (value) => value.startsWith(CODE_PREFIX)),
      (value) => decodeEncoded(GrantSchema, value.slice(CODE_PREFIX.length)),
    ),
    {
      onNone: () => ({ ok: false, error: "invalid_code" }),
      onSome: ({ identity, nonce }) => ({
        ok: true,
        access_token: `${TOKEN_PREFIX}${encode(identity)}`,
        token_type: "Bearer",
        id_token: `${encode({ alg: "none" })}.${encode({ ...claims(identity), nonce })}.e2e`,
      }),
    },
  );

const userInfo = (token: string | undefined) =>
  Option.match(
    Option.flatMap(
      Option.filter(Option.fromNullable(token), (value) => value.startsWith(TOKEN_PREFIX)),
      (value) => decodeEncoded(FakeSlackIdentitySchema, value.slice(TOKEN_PREFIX.length)),
    ),
    {
      onNone: () => ({ ok: false, error: "invalid_auth" }),
      onSome: (identity) => ({ ok: true, ...claims(identity) }),
    },
  );

interface SlackOidcMethodOptions {
  readonly method: string;
  readonly params: Map<string, string>;
  readonly token: string | undefined;
}

export const slackOidcMethod = ({ method, params, token }: SlackOidcMethodOptions) => {
  if (method === "openid.connect.token") return exchange(params.get("code") ?? "");
  if (method === "openid.connect.userInfo") return userInfo(token);

  return undefined;
};
