import type { MemoryEntityType } from "@reintersect/agent-memory/schema";
import type {
  PassportAvatar,
  PassportBand,
  PassportBearer,
  PassportPerson,
  PassportTerritory,
} from "#schema/passport";

export interface PassportSubject {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

export interface PassportViewer {
  readonly org: { readonly id: string };
  readonly member: { readonly id: string };
  readonly user: {
    readonly id: string;
    readonly email: string;
  };
}

export interface PassportBearerRecord {
  readonly bearer: PassportBearer;
  readonly circleIds: ReadonlyArray<string>;
  readonly circleJoinedAt: ReadonlyArray<number>;
}

export interface PassportMemberProfile {
  readonly name: string;
  readonly avatar: PassportAvatar | null;
}

export interface PassportGraphNode {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly type: MemoryEntityType;
  readonly band: PassportBand;
  readonly salience: number;
  readonly firstSeenAt: number;
  readonly memberId: string | null;
  readonly avatar: PassportAvatar | null;
  readonly mentions: number;
}

export interface PassportRadiusRange {
  readonly min: number;
  readonly max: number;
}

export interface PassportPair {
  readonly left: string;
  readonly right: string;
  readonly weight: number;
}

export interface PassportTerritoryGroup {
  readonly kind: PassportTerritory["kind"];
  readonly name: string;
  readonly size: number;
  readonly affinity: number;
  readonly nodeIds: ReadonlyArray<string>;
}

export type PassportPersonDraft = Omit<PassportPerson, "node">;

export interface PassportDecisionEvents {
  readonly shaped: ReadonlyArray<number>;
  readonly owned: ReadonlyArray<number>;
  readonly kept: ReadonlyArray<number>;
}

export interface RelaxationLimits {
  readonly radiusMin: number;
  readonly radiusMax: number;
  readonly angleMin: number;
  readonly angleMax: number;
}

export interface RelaxationState {
  readonly ids: ReadonlyArray<string>;
  readonly angle: Float64Array;
  readonly radius: Float64Array;
  readonly span: Float64Array;
  readonly thickness: Float64Array;
  readonly salience: Float64Array;
  readonly limits: ReadonlyArray<RelaxationLimits>;
  readonly random: ReadonlyArray<() => number>;
  readonly groups: ReadonlyArray<ReadonlyArray<number>>;
}
