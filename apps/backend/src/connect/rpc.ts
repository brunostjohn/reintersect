import { Rpc, RpcGroup } from "@effect/rpc";
import {
  ConnectAlreadyConnectedError,
  ConnectCircleNotExternalError,
  ConnectConnectionNotFoundError,
  ConnectConversionClosedError,
  ConnectDisabledError,
  ConnectInviteInvalidError,
  ConnectPeerNotFoundError,
  ConnectPeerStateError,
} from "@reintersect/effect/errors";
import {
  ConnectBackfillSchema,
  ConnectConversionChoiceSchema,
  ConnectInviteInfoSchema,
} from "@reintersect/effect/schema";
import { AlreadyExistsException, InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Schema } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { PaidRpcMiddleware } from "#middleware/paid/definition";

const ConnectIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

const ConnectInviteTokenSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const CreateConnectionPayload = Schema.Struct({
  teamId: ConnectIdSchema,
  backfill: ConnectBackfillSchema,
});

export const CreateConnectionSuccess = Schema.Struct({
  connectionId: Schema.String,
  inviteToken: Schema.String,
  inviteUrl: Schema.String,
});

export const ConnectionIdPayload = Schema.Struct({ connectionId: ConnectIdSchema });

export const CreateConnectInviteSuccess = Schema.Struct({
  token: Schema.String,
  url: Schema.String,
});

export const ConnectInviteTokenPayload = Schema.Struct({ token: ConnectInviteTokenSchema });

export const RotateConnectLinkSuccess = Schema.Struct({ readOnlyUrl: Schema.String });

export const ConnectReadOnlyLinkSuccess = Schema.Struct({ readOnlyUrl: Schema.String });

export const ConnectPeerPayload = Schema.Struct({
  connectionId: ConnectIdSchema,
  peerId: ConnectIdSchema,
});

export const DisconnectConnectPeerSuccess = Schema.Struct({ peerId: Schema.String });

export const AcceptConnectInvitePayload = Schema.Struct({
  token: ConnectInviteTokenSchema,
  circleName: Schema.optional(Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(80))),
});

export const AcceptConnectInviteSuccess = Schema.Struct({
  teamId: Schema.String,
  slug: Schema.String,
});

export const RetryConnectDeliveriesSuccess = Schema.Struct({ retried: Schema.Int });

export const ChooseConversionPathPayload = Schema.Struct({
  peerId: ConnectIdSchema,
  choice: ConnectConversionChoiceSchema,
});

export const ChooseConversionPathSuccess = Schema.Struct({
  choice: ConnectConversionChoiceSchema,
});

export const EnsureRosterActorPayload = Schema.Struct({
  peerId: ConnectIdSchema,
  externalUserId: ConnectIdSchema,
});

export const ConnectRosterTargetKindSchema = Schema.Literal("person", "app", "group");

export const EnsureRosterActorSuccess = Schema.Struct({
  actorId: Schema.String,
  kind: ConnectRosterTargetKindSchema,
});

const CONNECT_ACCESS_ERRORS = [
  ConnectDisabledError,
  ConnectConnectionNotFoundError,
  UnauthorizedError,
  DbError,
] as const;

export class ConnectRPC extends RpcGroup.make(
  Rpc.make("CreateConnection", {
    payload: CreateConnectionPayload,
    success: CreateConnectionSuccess,
    error: Schema.Union(
      ...CONNECT_ACCESS_ERRORS,
      ConnectAlreadyConnectedError,
      ConnectCircleNotExternalError,
    ),
  }),
  Rpc.make("CreateInvite", {
    payload: ConnectionIdPayload,
    success: CreateConnectInviteSuccess,
    error: Schema.Union(...CONNECT_ACCESS_ERRORS, ConnectPeerStateError),
  }),
  Rpc.make("GetInvite", {
    payload: ConnectInviteTokenPayload,
    success: ConnectInviteInfoSchema,
    error: Schema.Union(ConnectInviteInvalidError, DbError),
  }),
  Rpc.make("GetReadOnlyLink", {
    payload: ConnectionIdPayload,
    success: ConnectReadOnlyLinkSuccess,
    error: Schema.Union(...CONNECT_ACCESS_ERRORS, ConnectPeerNotFoundError, ConnectPeerStateError),
  }),
  Rpc.make("RotateLink", {
    payload: ConnectionIdPayload,
    success: RotateConnectLinkSuccess,
    error: Schema.Union(...CONNECT_ACCESS_ERRORS, ConnectPeerNotFoundError, ConnectPeerStateError),
  }),
  Rpc.make("Disconnect", {
    payload: ConnectPeerPayload,
    success: DisconnectConnectPeerSuccess,
    error: Schema.Union(...CONNECT_ACCESS_ERRORS, ConnectPeerNotFoundError, ConnectPeerStateError),
  }),
  Rpc.make("AcceptConnectInvite", {
    payload: AcceptConnectInvitePayload,
    success: AcceptConnectInviteSuccess,
    error: Schema.Union(
      ConnectInviteInvalidError,
      ConnectAlreadyConnectedError,
      InvalidArgumentException,
      AlreadyExistsException,
      DbError,
    ),
  }),
  Rpc.make("RetryDeliveries", {
    payload: ConnectPeerPayload,
    success: RetryConnectDeliveriesSuccess,
    error: Schema.Union(...CONNECT_ACCESS_ERRORS, ConnectPeerNotFoundError),
  }),
  Rpc.make("ChooseConversionPath", {
    payload: ChooseConversionPathPayload,
    success: ChooseConversionPathSuccess,
    error: Schema.Union(
      ConnectPeerNotFoundError,
      UnauthorizedError,
      ConnectConversionClosedError,
      DbError,
    ),
  }),
  Rpc.make("EnsureRosterActor", {
    payload: EnsureRosterActorPayload,
    success: EnsureRosterActorSuccess,
    error: Schema.Union(ConnectPeerNotFoundError, DbError),
  }),
).middleware(PaidRpcMiddleware) {}
