import { decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { deterministicConnectId } from "#connect/ids";

export interface ConnectCallMirrorIdOptions {
  readonly originCallId: string;
  readonly targetPeerId: string;
}

export const connectCallMirrorId = ({ originCallId, targetPeerId }: ConnectCallMirrorIdOptions) =>
  deterministicConnectId(`connect-call-mirror:${originCallId}:${targetPeerId}`);

export const callSummaryOriginRowId = (callId: string) => `${callId}:summary`;

export interface MirroredCallEventIdOptions {
  readonly targetPeerId: string;
  readonly originEventId: string;
}

export const mirroredCallEventId = ({ targetPeerId, originEventId }: MirroredCallEventIdOptions) =>
  deterministicUlid(decodeUlidTime(originEventId), `connect-call:${targetPeerId}:${originEventId}`);
