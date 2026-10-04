import type { ConnectCallMirrorPerson } from "@reintersect/database";
import type { CallStatus, ConnectPeerKind } from "@reintersect/database/generatedClient";
import type { ApplyConnection } from "#connect/reintersect/types";
import type { ApplyOutcome } from "#connect/types";
import { Data, Duration, type Option } from "effect";

export const CONNECT_CALL_STARTED_WINDOW = Duration.minutes(10);

export type CallMirrorNotification = "started" | "summaryReady";

export type CallMirrorFollowUp = Data.TaggedEnum<{
  Mirrored: {
    readonly mirrorId: string;
    readonly originCallId: string;
    readonly callStatus: CallStatus;
    readonly firstMirror: boolean;
    readonly summaryAt: Option.Option<Date>;
    readonly notifications: ReadonlyArray<CallMirrorNotification>;
  };
  Removed: { readonly mirrorId: string };
}>;

export const CallMirrorFollowUp = Data.taggedEnum<CallMirrorFollowUp>();

export interface CallMirrorResult {
  readonly outcome: ApplyOutcome;
  readonly followUp: Option.Option<CallMirrorFollowUp>;
}

export interface MirroredCallEvent {
  readonly originEventId: string;
  readonly kind: "callStarted" | "callEnded" | "callMoved";
  readonly actorId: string | null;
  readonly callScheduledFor: Date | null;
}

export interface CallMirrorSnapshot {
  readonly createdByActorId: string | null;
  readonly people: ReadonlyArray<ConnectCallMirrorPerson>;
  readonly events: ReadonlyArray<MirroredCallEvent>;
  readonly hash: string;
}

export interface CallMirroredCapture {
  readonly connection: ApplyConnection;
  readonly peerKind: ConnectPeerKind;
  readonly originCallId: string;
  readonly targetPeerId: string;
}
