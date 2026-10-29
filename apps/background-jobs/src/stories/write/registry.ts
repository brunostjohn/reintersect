import type { StoryEvidenceRegistry, StoryReadDraft } from "#stories/write/loopTypes";
import type { StoryEvidenceEntry } from "#stories/write/types";
import { Array, Effect, HashMap, Number, Option, pipe, Ref } from "effect";
import { provenanceKey } from "#stories/write/blockList";
import { STORY_EVIDENCE_KEY_PREFIX } from "#stories/write/evidence/rank";

interface RegistryState {
  readonly entries: HashMap.HashMap<string, StoryEvidenceEntry>;
  readonly keyOf: HashMap.HashMap<string, string>;
  readonly next: number;
}

const FRESH_KEY = new RegExp(`^${STORY_EVIDENCE_KEY_PREFIX}\\d+$`);

export const nextEvidenceNumber = (keys: Iterable<string>) =>
  pipe(
    Array.fromIterable(keys),
    Array.filter((key) => FRESH_KEY.test(key)),
    Array.filterMap((key) => Number.parse(key.slice(STORY_EVIDENCE_KEY_PREFIX.length))),
    Array.reduce(0, (highest, number) => Math.max(highest, number)),
    Number.increment,
  );

const seedState = (seed: ReadonlyMap<string, StoryEvidenceEntry>): RegistryState => {
  const entries = Array.fromIterable(seed.values());

  return {
    entries: HashMap.fromIterable(Array.map(entries, (entry) => [entry.key, entry] as const)),
    keyOf: HashMap.fromIterable(
      Array.map(entries, (entry) => [provenanceKey(entry.provenance), entry.key] as const),
    ),
    next: nextEvidenceNumber(seed.keys()),
  };
};

const registerIn = (state: RegistryState, draft: StoryReadDraft) =>
  Option.match(HashMap.get(state.keyOf, provenanceKey(draft.provenance)), {
    onSome: (key) => [key, state] as const,
    onNone: () => {
      const key = `${STORY_EVIDENCE_KEY_PREFIX}${state.next}`;

      return [
        key,
        {
          entries: HashMap.set(state.entries, key, { ...draft, key }),
          keyOf: HashMap.set(state.keyOf, provenanceKey(draft.provenance), key),
          next: state.next + 1,
        },
      ] as const;
    },
  });

export const makeStoryEvidenceRegistry = Effect.fn("stories.write.registry")(function* (
  seed: ReadonlyMap<string, StoryEvidenceEntry>,
) {
  const state = yield* Ref.make(seedState(seed));

  return {
    register: (draft) => Ref.modify(state, (current) => registerIn(current, draft)),
    evidence: Effect.map(Ref.get(state), ({ entries }) => new Map(HashMap.toEntries(entries))),
  } satisfies StoryEvidenceRegistry;
});
