import type { WorkspaceAccessOptions, WorkspaceAccessReason } from "./types";
import { PrismaService } from "@reintersect/database";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Config, Effect, Option, Predicate, pipe, String } from "effect";
import { loadUsableInvite } from "#connect/invite";
import { connectInviteClaimNonce, readConnectInviteClaim } from "#connect/inviteClaim";
import { DbError } from "#errors/index";
import { bindPublicLinkClaim } from "#publicLinks/claim";

const dbFailure = (message: string) => () => new DbError({ message });

const grant = (reason: WorkspaceAccessReason) => Option.some(reason);

const connectAllowsNewWorkspace = Effect.fn("workspaceAccess.connectAllowsNewWorkspace")(function* (
  token: string,
) {
  const db = yield* PrismaService;

  return yield* loadUsableInvite(token).pipe(
    Effect.flatMap(({ invite }) =>
      Effect.transposeMapOption(Option.fromNullable(invite.conversionSourcePeerId), (peerId) =>
        db.teamConnectionPeer.count({ where: { convertedFromPeerId: peerId } }),
      ),
    ),
    Effect.map((converted) => !Option.exists(converted, (count) => count > 0)),
    Effect.catchTag("ConnectInviteInvalidError", () => Effect.succeed(false)),
    Effect.mapError(dbFailure("Failed to check the Connect conversions")),
  );
});

const connectClaimAllowsNewWorkspace = Effect.fn("workspaceAccess.connectClaim")(function* (
  cookieHeader: string | null | undefined,
) {
  const nonce = connectInviteClaimNonce(cookieHeader);

  if (Option.isNone(nonce)) return false;

  const token = yield* readConnectInviteClaim(nonce.value);

  if (Option.isNone(token)) return false;

  return yield* connectAllowsNewWorkspace(token.value);
});

const publicLinkClaimCheckFailed = (error: { readonly _tag: string }) =>
  Effect.logWarning("Failed to check a public link claim for workspace access", {
    causeTag: error._tag,
  }).pipe(Effect.as(false));

const connectClaimCheckFailed = (error: { readonly _tag: string }) =>
  Effect.logWarning("Failed to check a Connect claim for workspace access", {
    causeTag: error._tag,
  }).pipe(Effect.as(false));

export const workspaceAccess = Effect.fn("workspaceAccess.check")(function* ({
  userId,
  email,
  cookieHeader,
}: WorkspaceAccessOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("user.id", userId);

  const waitlistDisabled = yield* Config.boolean("DISABLE_WAITLIST").pipe(
    Config.withDefault(false),
    Effect.orDie,
  );

  if (waitlistDisabled) return grant("waitlist_disabled");

  const waitlist = yield* db.waitlist
    .findUnique({ where: { email: String.toLowerCase(email) }, select: { accepted: true } })
    .pipe(Effect.mapError(dbFailure("Failed to read the waitlist")));

  if (Option.exists(Option.fromNullable(waitlist), (row) => row.accepted)) {
    return grant("approved_email");
  }

  const approvedDomain = yield* Effect.transposeMapOption(
    pipe(
      normalizeEmailDomain(email),
      Option.filter((domain) => !isPublicEmailDomain(domain)),
    ),
    (domain) => db.approvedEmailDomain.findUnique({ where: { domain }, select: { id: true } }),
  ).pipe(Effect.mapError(dbFailure("Failed to read the approved email domains")));

  if (Option.exists(approvedDomain, Predicate.isNotNull)) return grant("approved_domain");

  const connect = yield* connectClaimAllowsNewWorkspace(cookieHeader).pipe(
    Effect.catchTags({ DbError: connectClaimCheckFailed, RedisError: connectClaimCheckFailed }),
  );

  if (connect) return grant("connect");

  const publicLink = yield* bindPublicLinkClaim({ cookieHeader, email }).pipe(
    Effect.catchTag("RedisError", publicLinkClaimCheckFailed),
  );

  if (publicLink) return grant("public_link");

  return Option.none<WorkspaceAccessReason>();
});
