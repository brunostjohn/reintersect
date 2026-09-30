import type { HashMap, HashSet, Option } from "effect";

export interface CounterpartGuest {
  readonly email: string | null;
  readonly name: string | null;
  readonly participantId: string;
}

export interface PlannedCounterpart {
  readonly domain: string | null;
  readonly name: string;
  readonly named: boolean;
  readonly normalizedName: string;
}

export interface PlannedContact {
  readonly counterpartKey: Option.Option<string>;
  readonly email: string;
  readonly name: string;
  readonly participantId: string;
}

export interface CounterpartPlan {
  readonly contacts: ReadonlyArray<PlannedContact>;
  readonly counterparts: ReadonlyArray<PlannedCounterpart>;
  readonly internalParticipantIds: HashSet.HashSet<string>;
  readonly primaryKey: Option.Option<string>;
}

export interface CounterpartRef {
  readonly id: string;
  readonly name: string;
  readonly normalizedName: string;
}

export interface CallCounterparts {
  readonly all: ReadonlyArray<CounterpartRef>;
  readonly byParticipant: HashMap.HashMap<string, CounterpartRef>;
  readonly internalParticipantIds: HashSet.HashSet<string>;
  readonly primary: Option.Option<CounterpartRef>;
}
