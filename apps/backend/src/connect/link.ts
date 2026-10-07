import type { Prisma } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/paid/definition";
import type { KeyedConnection } from "./types";
import { PrismaService } from "@reintersect/database";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { CONNECT_CHAT_PEER_KINDS, connectViewUrl } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  deriveConnectKey,
  mintConnectToken,
  shareUrl,
  verifyConnectKey,
} from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { DbError } from "#errors/index";

export const READ_ONLY_LINK_CONNECTION_WHERE = {
  peers: { some: { kind: { in: [...CONNECT_CHAT_PEER_KINDS] } } },
} satisfies Prisma.TeamConnectionWhereInput;

export const readOnlyUrl = ({ id, secret }: KeyedConnection) =>
  connectViewUrl({
    shareUrl,
    connectionId: id,
    key: deriveConnectKey({ nonce: secret.linkNonce, connectionId: id }),
  });

const loadReadOnlyLinkSecret = Effect.fn("connect.loadReadOnlyLinkSecret")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  return yield* db.teamConnectionSecret
    .findFirst({
      where: { connectionId, connection: READ_ONLY_LINK_CONNECTION_WHERE },
      select: { linkNonce: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the read-only link" })));
});

export const loadReadOnlyUrl = Effect.fn("connect.loadReadOnlyUrl")(function* (
  connectionId: string,
) {
  const secret = yield* loadReadOnlyLinkSecret(connectionId).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(new ConnectPeerNotFoundError())),
  );

  return { readOnlyUrl: readOnlyUrl({ id: connectionId, secret }) };
});

export interface RotateLinkOptions {
  readonly connectionId: string;
  readonly paid: Paid;
}

export const rotateLink = Effect.fn("connect.rotateLink")(function* ({
  connectionId,
  paid,
}: RotateLinkOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const rotatedAt = yield* Clock.currentTimeMillis;
  const linkNonce = mintConnectToken();

  const { count } = yield* db
    .$transaction(
      Effect.gen(function* () {
        const rotated = yield* db.teamConnectionSecret.updateMany({
          where: { connectionId, connection: READ_ONLY_LINK_CONNECTION_WHERE },
          data: { linkNonce, rotatedAt: new Date(rotatedAt) },
        });

        yield* db.connectViewerSession
          .deleteMany({ where: { connectionId } })
          .pipe(Effect.when(() => rotated.count > 0));

        return rotated;
      }),
    )
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to rotate the read-only link" })));

  if (count === 0) return yield* new ConnectPeerNotFoundError();

  yield* analytics
    .sessionFromAuth(paid)
    .capture("connect_link_rotated", { target_connection_id: connectionId });

  return { readOnlyUrl: readOnlyUrl({ id: connectionId, secret: { linkNonce } }) };
});

export interface VerifyReadOnlyKeyOptions {
  readonly connectionId: string;
  readonly key: string;
}

export const verifyReadOnlyKey = Effect.fn("connect.verifyReadOnlyKey")(function* ({
  connectionId,
  key,
}: VerifyReadOnlyKeyOptions) {
  const secret = yield* loadReadOnlyLinkSecret(connectionId);

  return Option.fromNullable(secret).pipe(
    Option.exists(({ linkNonce }) => verifyConnectKey({ nonce: linkNonce, connectionId, key })),
  );
});
