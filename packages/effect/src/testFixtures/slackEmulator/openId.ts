import type { AppEnv, Hono } from "@emulators/core";
import type { SlackStore } from "@emulators/slack";
import type {
  SlackEmulatorAuthorization,
  SlackEmulatorSignInOptions,
} from "#testFixtures/slackEmulator/types";
import { randomBytes } from "node:crypto";
import { Array, Effect, MutableHashMap, Option, pipe, Schema } from "effect";

const AUTHORIZE_PATH = "/openid/connect/authorize";

const BEARER_PREFIX = "Bearer ";

const TokenRequest = Schema.Struct({
  client_id: Schema.String,
  client_secret: Schema.String,
  code: Schema.String,
  redirect_uri: Schema.String,
});

interface PendingSignIn {
  readonly userId: string;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly nonce: Option.Option<string>;
}

interface AuthorizeRequest {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly responseType: string;
  readonly scope: string;
}

const encodeClaims = (claims: Readonly<Record<string, string>>) =>
  Buffer.from(JSON.stringify(claims)).toString("base64url");

export interface SlackOpenIdOptions {
  readonly app: Hono<AppEnv>;
  readonly slack: SlackStore;
}

export const makeSlackOpenId = ({ app, slack }: SlackOpenIdOptions) => {
  const pending = MutableHashMap.empty<string, PendingSignIn>();
  const granted = MutableHashMap.empty<string, string>();

  const registered = ({ clientId, redirectUri, responseType, scope }: AuthorizeRequest) =>
    responseType === "code" &&
    Array.contains(scope.split(" "), "openid") &&
    pipe(
      Option.fromNullable(slack.oauthApps.findOneBy("client_id", clientId)),
      Option.exists(({ redirect_uris }) => Array.contains(redirect_uris, redirectUri)),
    );

  app.get(AUTHORIZE_PATH, (c) =>
    registered({
      clientId: c.req.query("client_id") ?? "",
      redirectUri: c.req.query("redirect_uri") ?? "",
      responseType: c.req.query("response_type") ?? "",
      scope: c.req.query("scope") ?? "",
    })
      ? c.text("Sign in with Slack")
      : c.text("The sign-in request is not registered", 400),
  );

  app.post("/api/openid.connect.token", async (c) => {
    const request = Schema.decodeUnknownOption(TokenRequest)(await c.req.parseBody());
    const client = Option.flatMap(request, (credentials) =>
      Option.filter(
        Option.fromNullable(slack.oauthApps.findOneBy("client_id", credentials.client_id)),
        (oauthApp) => oauthApp.client_secret === credentials.client_secret,
      ),
    );

    if (Option.isNone(request) || Option.isNone(client)) {
      return c.json({ ok: false, error: "invalid_client_id" });
    }

    const { code, client_id, redirect_uri } = request.value;
    const signIn = MutableHashMap.get(pending, code);

    MutableHashMap.remove(pending, code);

    if (Option.isNone(signIn) || signIn.value.clientId !== client_id) {
      return c.json({ ok: false, error: "invalid_code" });
    }
    if (signIn.value.redirectUri !== redirect_uri) {
      return c.json({ ok: false, error: "bad_redirect_uri" });
    }

    const accessToken = `xoxp-openid-${randomBytes(20).toString("base64url")}`;

    MutableHashMap.set(granted, accessToken, signIn.value.userId);

    return c.json({
      ok: true,
      access_token: accessToken,
      token_type: "Bearer",
      id_token: [
        encodeClaims({ alg: "none" }),
        encodeClaims({
          sub: signIn.value.userId,
          ...Option.match(signIn.value.nonce, {
            onNone: () => ({}),
            onSome: (nonce) => ({ nonce }),
          }),
        }),
        "emulated",
      ].join("."),
    });
  });

  app.post("/api/openid.connect.userInfo", (c) =>
    pipe(
      Option.fromNullable(c.req.header("Authorization")),
      Option.filter((header) => header.startsWith(BEARER_PREFIX)),
      Option.flatMap((header) => MutableHashMap.get(granted, header.slice(BEARER_PREFIX.length))),
      Option.flatMap((userId) => Option.fromNullable(slack.users.findOneBy("user_id", userId))),
      Option.match({
        onNone: () => c.json({ ok: false, error: "invalid_auth" }),
        onSome: (user) =>
          c.json({
            ok: true,
            sub: user.user_id,
            "https://slack.com/user_id": user.user_id,
            "https://slack.com/team_id": user.team_id,
            name: user.real_name,
            picture: user.profile.image_192,
          }),
      }),
    ),
  );

  return {
    signIn: Effect.fn("slackEmulator.signIn")(function* ({
      authorizeUrl,
      userId,
    }: SlackEmulatorSignInOptions) {
      const params = new URL(authorizeUrl).searchParams;

      yield* Effect.promise(() => app.request(authorizeUrl)).pipe(
        Effect.filterOrDieMessage(
          ({ status }) => status === 200,
          "Slack refused the sign-in authorize URL",
        ),
      );

      const code = randomBytes(20).toString("hex");
      const redirectUri = params.get("redirect_uri") ?? "";

      MutableHashMap.set(pending, code, {
        userId,
        clientId: params.get("client_id") ?? "",
        redirectUri,
        nonce: Option.fromNullable(params.get("nonce")),
      });

      return {
        code,
        state: params.get("state") ?? "",
        redirectUri,
      } satisfies SlackEmulatorAuthorization;
    }),
  };
};
