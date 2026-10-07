import { HttpApiBuilder } from "@effect/platform";
import { Effect, Predicate } from "effect";
import { Api } from "#api";
import { refreshDiscordConnectNotices } from "#connect/discord/refresh";
import { CurrentPaid } from "#middleware/paid/definition";
import {
  assertCircleAdmin,
  loadConnectionForAdmin,
  loadHostConnectionForAdmin,
  requireConnectAccess,
  resolveActingSide,
} from "./access";
import { chooseConversionPath } from "./conversionChoice";
import { createInvite, readInvite } from "./invite";
import { joinAsReintersectPeer } from "./join";
import { loadReadOnlyUrl, rotateLink } from "./link";
import { createHostConnection, disconnectPeer, retryDeadDeliveries } from "./peers";
import { ensureRosterActor } from "./rosterActor";
import { ConnectRPC } from "./rpc";
import { refreshSlackConnectNotices } from "./slackNotices";

const isInfrastructureFailure = Predicate.isTagged("DbError");

const logFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapError((error) =>
        Effect.if(isInfrastructureFailure(error), {
          onTrue: () => Effect.logError(`Failed to handle connect.${operation}`, { error }),
          onFalse: () => Effect.logInfo(`Rejected connect.${operation}`, { error }),
        }),
      ),
      Effect.tapDefect((cause) =>
        Effect.logError(`Failed to handle connect.${operation}`, { cause }),
      ),
    );

export const ConnectRPCLive = ConnectRPC.toLayer({
  CreateConnection: ({ teamId, backfill }) =>
    Effect.gen(function* () {
      const paid = yield* requireConnectAccess;

      yield* assertCircleAdmin({ paid, teamId });

      const { connection, invite } = yield* createHostConnection({ paid, teamId, backfill });

      return { connectionId: connection.id, inviteToken: invite.token, inviteUrl: invite.url };
    }).pipe(logFailure("createConnection")),
  CreateInvite: ({ connectionId }) =>
    Effect.gen(function* () {
      const { paid } = yield* loadHostConnectionForAdmin(connectionId);

      const { token, url } = yield* createInvite({ connectionId, memberId: paid.member.id });

      return { token, url };
    }).pipe(logFailure("createInvite")),
  GetInvite: ({ token }) => readInvite(token).pipe(logFailure("getInvite")),
  GetReadOnlyLink: ({ connectionId }) =>
    Effect.gen(function* () {
      yield* loadHostConnectionForAdmin(connectionId);

      return yield* loadReadOnlyUrl(connectionId);
    }).pipe(logFailure("getReadOnlyLink")),
  RotateLink: ({ connectionId }) =>
    Effect.gen(function* () {
      const { paid } = yield* loadHostConnectionForAdmin(connectionId);

      const rotated = yield* rotateLink({ connectionId, paid });

      yield* refreshSlackConnectNotices({ connectionId, readOnlyUrl: rotated.readOnlyUrl });
      yield* refreshDiscordConnectNotices({ connectionId, readOnlyUrl: rotated.readOnlyUrl });

      return rotated;
    }).pipe(logFailure("rotateLink")),
  Disconnect: ({ connectionId, peerId }) =>
    Effect.gen(function* () {
      const { paid, ownPeer } = yield* loadConnectionForAdmin(connectionId);

      const by = yield* resolveActingSide({ ownPeer, peerId });

      return yield* disconnectPeer({ connectionId, peerId, by, paid });
    }).pipe(logFailure("disconnect")),
  AcceptConnectInvite: ({ token, circleName }) =>
    Effect.gen(function* () {
      const paid = yield* CurrentPaid;

      const { teamId, slug } = yield* joinAsReintersectPeer({ token, paid, circleName });

      return { teamId, slug };
    }).pipe(logFailure("acceptInvite")),
  RetryDeliveries: ({ connectionId, peerId }) =>
    Effect.gen(function* () {
      const { ownPeer } = yield* loadConnectionForAdmin(connectionId);

      yield* resolveActingSide({ ownPeer, peerId });

      return yield* retryDeadDeliveries({ connectionId, peerId });
    }).pipe(logFailure("retryDeliveries")),
  ChooseConversionPath: ({ peerId, choice }) =>
    Effect.gen(function* () {
      const paid = yield* CurrentPaid;

      return yield* chooseConversionPath({ paid, peerId, choice });
    }).pipe(logFailure("chooseConversionPath")),
  EnsureRosterActor: ({ peerId, externalUserId }) =>
    Effect.gen(function* () {
      const paid = yield* CurrentPaid;

      return yield* ensureRosterActor({ paid, peerId, externalUserId });
    }).pipe(logFailure("ensureRosterActor")),
});

export const ConnectInviteApiLive = HttpApiBuilder.group(Api, "ConnectInvite", (handlers) =>
  handlers.handle("getConnectInvite", ({ path: { token } }) =>
    readInvite(token).pipe(logFailure("getConnectInvite")),
  ),
);
