import type {
  CallRelationship,
  CallRelationshipCall,
  CallRelationshipPromise,
  CallRelationships,
  CircleRelationships,
} from "@reintersect/effect/schema";

export type {
  CallRelationship,
  CallRelationshipCall,
  CallRelationshipPromise,
  CallRelationships,
  CircleRelationships,
};

export type CallRelationshipsSource = (callId: string) => Promise<CallRelationships>;

export interface CircleRelationshipsRequest {
  readonly teamId: string;
  readonly emails: readonly string[];
}

export type CircleRelationshipsSource = (
  request: CircleRelationshipsRequest,
) => Promise<CircleRelationships>;

export interface ScheduleGuestLine {
  readonly email: string;
  readonly name: string;
  readonly lastSpokeAt: number | null;
  readonly promise: CallRelationshipPromise | null;
}

export interface DoorwayRelationship {
  readonly name: string;
  readonly lastCall: CallRelationshipCall | null;
  readonly theirs: CallRelationshipPromise | null;
  readonly ours: CallRelationshipPromise | null;
}

export interface GuestTalk {
  readonly memberId: string;
  readonly name: string;
  readonly count: number;
  readonly you: boolean;
}

export interface GuestCard {
  readonly name: string;
  readonly company: string;
  readonly talks: readonly GuestTalk[];
  readonly lastCall: CallRelationshipCall | null;
  readonly theirs: readonly CallRelationshipPromise[];
  readonly ours: readonly CallRelationshipPromise[];
}
