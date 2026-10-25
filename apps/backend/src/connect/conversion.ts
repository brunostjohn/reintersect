import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import {
  connectInviteClaimNonce,
  dropConnectInviteClaim,
  readConnectInviteClaim,
} from "./inviteClaim";
import { joinAsReintersectPeer } from "./join";
import { workspaceMemberPaid } from "./paid";

export interface ConvertedWorkspace {
  readonly organizationId: string;
  readonly userId: string;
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

  const owner = yield* workspaceMemberPaid({
    organizationId: workspace.organizationId,
    member: { userId: workspace.userId },
  });
  const paid = yield* owner;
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
