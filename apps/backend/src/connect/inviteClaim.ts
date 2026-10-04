import { randomBytes } from "node:crypto";
import { Cookies, HttpApp, HttpServerResponse } from "@effect/platform";
import { RedisClientService } from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Schema } from "effect";
import { loadUsableInvite } from "./invite";

export const CONNECT_INVITE_COOKIE = "reintersect_connect_invite";

export const CONNECT_INVITE_CLAIM_TTL = Duration.minutes(10);

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: backendUrl.startsWith("https://"),
  path: "/",
} as const;

const ConnectInviteClaimSchema = Schema.parseJson(Schema.Struct({ token: Schema.String }));

const claimKey = (nonce: string) => `reintersect::connect::invite-claim::{${nonce}}`;

export const claimConnectInvite = Effect.fn("connect.inviteClaim.claim")(function* (token: string) {
  const redis = yield* RedisClientService;

  yield* loadUsableInvite(token);

  const nonce = randomBytes(32).toString("base64url");

  yield* redis.set(claimKey(nonce), { token }, { expire: CONNECT_INVITE_CLAIM_TTL });

  yield* HttpApp.appendPreResponseHandler((_request, response) =>
    HttpServerResponse.setCookie(response, CONNECT_INVITE_COOKIE, nonce, {
      ...COOKIE_OPTIONS,
      maxAge: CONNECT_INVITE_CLAIM_TTL,
    }).pipe(Effect.orDie),
  );

  return nonce;
});

export const connectInviteClaimNonce = (cookieHeader: string | null | undefined) =>
  Option.fromNullable(cookieHeader).pipe(
    Option.flatMap((header) =>
      Option.fromNullable(Cookies.parseHeader(header)[CONNECT_INVITE_COOKIE]),
    ),
    Option.filter((nonce) => nonce.length > 0),
  );

export const readConnectInviteClaim = Effect.fn("connect.inviteClaim.read")(function* (
  nonce: string,
) {
  const redis = yield* RedisClientService;

  const raw = yield* redis.get(claimKey(nonce));

  const claim = Option.flatMap(
    Option.fromNullable(raw),
    Schema.decodeUnknownOption(ConnectInviteClaimSchema),
  );

  if (Option.isNone(claim)) return Option.none<string>();

  return yield* loadUsableInvite(claim.value.token).pipe(
    Effect.as(Option.some(claim.value.token)),
    Effect.catchTag("ConnectInviteInvalidError", () => Effect.succeed(Option.none<string>())),
  );
});

export const hasUsableConnectInviteClaim = Effect.fn("connect.inviteClaim.allowsSignup")(function* (
  cookieHeader: string | null | undefined,
) {
  const nonce = connectInviteClaimNonce(cookieHeader);

  if (Option.isNone(nonce)) return false;

  const token = yield* readConnectInviteClaim(nonce.value);

  return Option.isSome(token);
});

export const dropConnectInviteClaim = Effect.fn("connect.inviteClaim.drop")(function* (
  nonce: string,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(claimKey(nonce));

  yield* HttpApp.appendPreResponseHandler((_request, response) =>
    Effect.succeed(
      HttpServerResponse.expireCookie(response, CONNECT_INVITE_COOKIE, COOKIE_OPTIONS),
    ),
  );
});
