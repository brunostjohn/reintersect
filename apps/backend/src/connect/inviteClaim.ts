import { Cookies, HttpApp, HttpServerResponse } from "@effect/platform";
import { backendUrl } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Schema } from "effect";
import { dropOneTime, putOneTime, readOneTime } from "#connect/oneTimeStore";
import { loadUsableInvite } from "./invite";

export const CONNECT_INVITE_COOKIE = "reintersect_connect_invite";

export const CONNECT_INVITE_CLAIM_TTL = Duration.minutes(10);

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: backendUrl.startsWith("https://"),
  path: "/",
} as const;

const inviteClaimStore = {
  name: "invite-claim",
  schema: Schema.Struct({ token: Schema.String }),
  ttl: CONNECT_INVITE_CLAIM_TTL,
};

export const claimConnectInvite = Effect.fn("connect.inviteClaim.claim")(function* (token: string) {
  yield* loadUsableInvite(token);

  const nonce = yield* putOneTime({ store: inviteClaimStore, value: { token } });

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
  const claim = yield* readOneTime({ store: inviteClaimStore, id: nonce });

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
  yield* dropOneTime({ store: inviteClaimStore, id: nonce });

  yield* HttpApp.appendPreResponseHandler((_request, response) =>
    Effect.succeed(
      HttpServerResponse.expireCookie(response, CONNECT_INVITE_COOKIE, COOKIE_OPTIONS),
    ),
  );
});
