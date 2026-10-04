import { Array, Duration, Option, pipe, Schema } from "effect";

export * from "./connectView";

export const ConnectPeerStatusSchema = Schema.Literal(
  "invited",
  "active",
  "paused",
  "disconnected",
  "revoked",
  "gone",
);

export type ConnectPeerStatus = Schema.Schema.Type<typeof ConnectPeerStatusSchema>;

export const CONNECT_LIVE_PEER_STATUSES = [
  "invited",
  "active",
  "paused",
] as const satisfies ReadonlyArray<ConnectPeerStatus>;

export const CONNECT_RECEIVING_PEER_STATUSES = [
  "active",
  "paused",
] as const satisfies ReadonlyArray<ConnectPeerStatus>;

export const CONNECT_ENDED_PEER_STATUSES = [
  "disconnected",
  "revoked",
  "gone",
] as const satisfies ReadonlyArray<ConnectPeerStatus>;

export const CONNECT_PEER_PAUSE = Duration.days(30);

export const CONNECT_CONVERSION_TRANSITION = Duration.days(30);

export const ConnectConversionChoiceSchema = Schema.Literal("reintersect", "slack");

export type ConnectConversionChoice = Schema.Schema.Type<typeof ConnectConversionChoiceSchema>;

export const CONNECT_CONVERSION_STATUS_REASONS = {
  converted: "converted",
  stayedInSlack: "stayed_in_slack",
  transitionExpired: "transition_expired",
} as const;

export const ConnectBackfillSchema = Schema.Literal("none", "days30", "all");

export type ConnectBackfill = Schema.Schema.Type<typeof ConnectBackfillSchema>;

export const CONNECT_INVITE_TTL = Duration.days(14);

export const ConnectJoinPathSchema = Schema.Literal("slack", "reintersect");

const ConnectInviteClosedReasonSchema = Schema.Literal("expired", "consumed", "revoked");

export type ConnectInviteClosedReason = Schema.Schema.Type<typeof ConnectInviteClosedReasonSchema>;

const ConnectInvitePartiesSchema = Schema.Struct({
  connectionId: Schema.String,
  hostOrganizationId: Schema.NullOr(Schema.String),
  hostWorkspaceName: Schema.String,
  hostWorkspaceLogoUrl: Schema.NullOr(Schema.String),
  invitedBy: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      avatarUrl: Schema.NullOr(Schema.String),
    }),
  ),
});

export const ConnectInviteInfoSchema = Schema.Union(
  Schema.TaggedStruct("open", {
    ...ConnectInvitePartiesSchema.fields,
    circleName: Schema.String,
    circleEmoji: Schema.NullOr(Schema.String),
    expiresAt: Schema.DateTimeUtc,
    paths: Schema.Array(ConnectJoinPathSchema),
  }),
  Schema.TaggedStruct("closed", {
    ...ConnectInvitePartiesSchema.fields,
    reason: ConnectInviteClosedReasonSchema,
  }),
);

export type ConnectInviteInfo = Schema.Schema.Type<typeof ConnectInviteInfoSchema>;

export const ConnectBurstStateSchema = Schema.Struct({
  anchorTs: Schema.String,
  memberTs: Schema.Array(Schema.String),
  openUntil: Schema.String,
  title: Schema.String,
  acknowledged: Schema.Boolean,
});

interface CounterpartPeer {
  readonly id: string;
  readonly role: "host" | "peer";
}

interface CounterpartSource<TPeer extends CounterpartPeer> {
  readonly ownPeerId: string;
  readonly peers: ReadonlyArray<TPeer>;
}

export const connectCounterpart = <TPeer extends CounterpartPeer>({
  ownPeerId,
  peers,
}: CounterpartSource<TPeer>) => {
  const others = Array.filter(peers, ({ id }) => id !== ownPeerId);
  const ownIsPeer = Array.some(peers, ({ id, role }) => id === ownPeerId && role === "peer");

  return pipe(
    Array.findFirst(others, ({ role }) => ownIsPeer && role === "host"),
    Option.orElse(() => Array.head(others)),
  );
};
