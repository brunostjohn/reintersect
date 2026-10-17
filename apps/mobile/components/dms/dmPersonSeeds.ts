import type { DmPerson } from "./types";

interface SeededPerson {
  readonly id: string;
}

export interface RememberPeopleOptions<P extends SeededPerson> {
  readonly people: ReadonlyArray<P>;
  readonly complete: boolean;
}

export const createPersonSeeds = <P extends SeededPerson>() => {
  const state = { seeds: new Map<string, P>() };

  return {
    remember: ({ people, complete }: RememberPeopleOptions<P>) => {
      const known = people.map((person) => [person.id, person] as const);

      state.seeds = complete ? new Map(known) : new Map([...state.seeds, ...known]);
    },
    get: (personId: string) => state.seeds.get(personId),
  };
};

export const dmPersonSeeds = createPersonSeeds<DmPerson>();
