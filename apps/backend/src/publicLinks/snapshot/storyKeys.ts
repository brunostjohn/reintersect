import type { PurgeEvidenceRef } from "@reintersect/story-doc";
import { PURGE_EVIDENCE_REF_KINDS } from "@reintersect/story-doc";
import { Array, Option, Schema } from "effect";

export const STORY_CITE_MARK = "storyCite";

export const STORY_FILE_KEY_KIND = "file";

export type StoryKeyKind = PurgeEvidenceRef["kind"] | typeof STORY_FILE_KEY_KIND;

export interface StoryKeyParts {
  readonly kind: StoryKeyKind;
  readonly id: string;
}

const StoryKeyKindSchema = Schema.Literal(...PURGE_EVIDENCE_REF_KINDS, STORY_FILE_KEY_KIND);

export const StoryCiteAttrsSchema = Schema.Struct({
  keys: Schema.Array(Schema.String),
  machine: Schema.Boolean,
  deletable: Schema.Boolean,
});

export const StoryQuoteKeysSchema = Schema.Struct({ keys: Schema.Array(Schema.String) });

export const StoryChartKeysSchema = Schema.Struct({
  keys: Schema.Array(Schema.String),
  machine: Schema.Boolean,
});

export const storyKey = ({ kind, id }: StoryKeyParts) => `${kind}:${id}`;

export const fileKey = (id: string) => storyKey({ kind: STORY_FILE_KEY_KIND, id });

export const parseStoryKey = (key: string) => {
  const split = key.indexOf(":");

  return Option.all({
    kind: Schema.decodeUnknownOption(StoryKeyKindSchema)(key.slice(0, Math.max(split, 0))),
    id: Option.liftPredicate(key.slice(split + 1), (id) => split > 0 && id.length > 0),
  });
};

export const evidenceRefOf = (key: string) =>
  Option.flatMap(parseStoryKey(key), ({ kind, id }) =>
    kind === STORY_FILE_KEY_KIND ? Option.none() : Option.some<PurgeEvidenceRef>({ kind, id }),
  );

export const fileIdOf = (key: string) =>
  Option.flatMap(parseStoryKey(key), ({ kind, id }) =>
    Option.liftPredicate(id, () => kind === STORY_FILE_KEY_KIND),
  );

export const splitStoryKeys = (keys: ReadonlyArray<string>) => ({
  refs: Array.filterMap(keys, evidenceRefOf),
  fileIds: Array.dedupe(Array.filterMap(keys, fileIdOf)),
});
