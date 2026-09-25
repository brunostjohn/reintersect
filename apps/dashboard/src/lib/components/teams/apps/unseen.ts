import { Array, pipe } from "effect";
import { isRevoked, isSubscribed } from "./appConversation";

interface WatermarkStream {
  readonly id: string;
  readonly createdAt: number;
  readonly revokedAt?: number | null;
  readonly subscriptions?:
    | { readonly subscribed: boolean; readonly lastSeenAt?: number | null }
    | undefined;
}

interface StreamWatermarkOptions {
  readonly stream: { readonly createdAt: number };
  readonly subscription: { readonly lastSeenAt?: number | null } | undefined;
  readonly myMembershipCreatedAt: number;
}

export interface UnseenTargetsOptions {
  readonly streams: ReadonlyArray<WatermarkStream>;
  readonly myMembershipCreatedAt: number;
  readonly selectedStreamId?: string | null;
}

export const UNSEEN_COUNT_LIMIT = 100;

export const streamWatermark = ({
  stream,
  subscription,
  myMembershipCreatedAt,
}: StreamWatermarkOptions) =>
  subscription?.lastSeenAt ?? Math.max(stream.createdAt, myMembershipCreatedAt);

export const unseenTargets = ({
  streams,
  myMembershipCreatedAt,
  selectedStreamId = null,
}: UnseenTargetsOptions) =>
  pipe(
    streams,
    Array.filter(
      (stream) => !isRevoked(stream) && (isSubscribed(stream) || stream.id === selectedStreamId),
    ),
    Array.map((stream) => ({
      id: stream.id,
      after: streamWatermark({
        stream,
        subscription: stream.subscriptions,
        myMembershipCreatedAt,
      }),
    })),
  );

export const unseenLabel = (count: number) => (count >= UNSEEN_COUNT_LIMIT ? "99+" : `${count}`);
