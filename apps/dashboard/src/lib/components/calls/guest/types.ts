import type { CallParticipantKind } from "$lib/components/calls/types";

export type GuestLobbyStatus = "scheduled" | "lobby" | "joinable" | "ended" | "removed";

export interface CallPresentPerson {
  readonly identity: string;
  readonly name: string;
  readonly kind: CallParticipantKind;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
}

export interface GuestCallState {
  readonly status: GuestLobbyStatus;
  readonly scheduledFor: number | null;
  readonly presentCount: number;
  readonly present: readonly CallPresentPerson[];
}

export interface GuestEntryDetails {
  readonly name: string;
  readonly email: string;
}

export type GuestJoinResult =
  | { readonly url: string; readonly token: string; readonly identity: string }
  | { readonly lobby: true };

export interface GuestCallApi {
  enter(details: GuestEntryDetails): Promise<{ credential: string; participantId: string }>;
  state(credential: string): Promise<GuestCallState>;
  join(credential: string): Promise<GuestJoinResult>;
}
