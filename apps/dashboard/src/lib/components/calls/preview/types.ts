import type { CallDevices } from "$lib/components/calls/room/types";
import type { CallMediaChoice, CallParticipantKind } from "$lib/components/calls/types";

export interface DoorwayPerson {
  readonly identity: string;
  readonly name: string;
  readonly kind: CallParticipantKind;
  readonly memberId: string | null;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
  readonly room?: boolean;
}

export interface DoorwayMedia {
  readonly choice: CallMediaChoice;
  readonly devices: CallDevices;
  readonly stream: MediaStream | null;
  readonly speakerSelect: boolean;
  readonly permissionDenied: boolean;
}
