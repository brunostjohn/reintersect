import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { Paid } from "#middleware/paid/definition";
import {
  connectInviteClaimNonce,
  dropConnectInviteClaim,
  readConnectInviteClaim,
} from "./inviteClaim";
import { joinAsReintersectPeer } from "./join";

export interface ConvertedWorkspace {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly user: { readonly id: string; readonly email: string };
}

export interface JoinConvertedWorkspaceOptions {
  readonly cookieHeader: string | undefined;
  readonly workspace: ConvertedWorkspace;
}

interface JoinFailure {
  readonly _tag: string;
}

const joinDeclined = (failure: JoinFailure) =>
  Effect.logInfo("Did not join the new workspace to its connect invite", {
    causeTag: failure._tag,
  }).pipe(Effect.as(Option.none()));

const joinFailed = (failure: JoinFailure) =>
  Effect.logError("Failed to join the new workspace to its connect invite", {
    cause: failure,
  }).pipe(Effect.as(Option.none()));

const ownerPaid = Effect.fn("connect.conversion.ownerPaid")(function* ({
  organizationId,
  organizationName,
  user,
}: ConvertedWorkspace) {
  const db = yield* PrismaService;

  const row = yield* db.member
    .findFirst({ where: { organizationId, userId: user.id } })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the workspace owner" })));
  const member = yield* Option.fromNullable(row);

  return new Paid({
    paid: true,
    org: { id: organizationId, name: organizationName },
    member: {
      id: member.id,
      role: member.role,
      userId: member.userId,
      organizationId,
      createdAt: member.createdAt,
    },
    session: { userId: user.id, activeOrganizationId: organizationId },
    user,
  });
});

interface JoinFromClaimOptions {
  readonly nonce: string;
  readonly workspace: ConvertedWorkspace;
}

const joinFromClaim = Effect.fn("connect.conversion.join")(function* ({
  nonce,
  workspace,
}: JoinFromClaimOptions) {
  const analytics = yield* AnalyticsService;

  const token = yield* readConnectInviteClaim(nonce);

  if (Option.isNone(token)) return Option.none();

  const paid = yield* ownerPaid(workspace);
  const joined = yield* joinAsReintersectPeer({ token: token.value, paid, via: "conversion" });

  yield* analytics
    .sessionFromAuth(paid, { circleId: joined.teamId })
    .capture("connect_workspace_created_from_invite", {
      target_connection_id: joined.connectionId,
    });

  return Option.some(joined);
});

export const joinConvertedWorkspace = Effect.fn("connect.conversion.joinConvertedWorkspace")(
  function* ({ cookieHeader, workspace }: JoinConvertedWorkspaceOptions) {
    const nonce = connectInviteClaimNonce(cookieHeader);

    if (Option.isNone(nonce)) return Option.none();

    const joined = yield* joinFromClaim({ nonce: nonce.value, workspace }).pipe(
      Effect.catchTags({
        ConnectInviteInvalidError: joinDeclined,
        ConnectAlreadyConnectedError: joinDeclined,
        InvalidArgumentException: joinDeclined,
        AlreadyExistsException: joinDeclined,
        NoSuchElementException: joinFailed,
        RedisError: joinFailed,
        DbError: joinFailed,
      }),
    );

    yield* dropConnectInviteClaim(nonce.value).pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Failed to drop the connect invite claim", { cause: error }),
      ),
    );

    return joined;
  },
);
