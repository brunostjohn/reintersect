import type { CodingToolName } from "#agentTranscript/codingToolNames";
import type { TranscriptPart } from "#agentTranscript/types";
import { Array, Hash, HashSet, Option, pipe, Schema } from "effect";
import {
  codexFileChangeOf,
  codexPatchCoverageKeys,
  coversFileChange,
} from "#agentTranscript/codexPatch";
import { isDynamicToolPart } from "#agentTranscript/harnessTools";
import { codingToolName, isToolPart } from "#agentTranscript/parts";

const FILE_MUTATION_TOOL_NAMES: ReadonlySet<string> = new Set([
  "EditFile",
  "CreateFile",
  "DeleteFile",
] satisfies CodingToolName[]);

const APPLY_PATCH_PART_TYPE = "tool-apply_patch";

const FILE_CHANGE_TOOL_NAME = "fileChange";

const PATCH_METADATA_LINE = /^(?:diff --git|index |--- |\+\+\+ )/;

const FileChangeOutput = Schema.Struct(
  { changes: Schema.Array(Schema.Unknown), summary: Schema.String },
  { key: Schema.String, value: Schema.Unknown },
);

const FileChangeIdentity = Schema.Struct({
  path: Schema.String,
  status: Schema.String,
  patch: Schema.String,
  previousPath: Schema.optional(Schema.String),
  beforeHash: Schema.optional(Schema.String),
  afterHash: Schema.optional(Schema.String),
});

const fingerprintToken = (text: string) => Hash.string(text).toString(36);

const fileChangeFingerprint = (change: unknown) =>
  Schema.decodeUnknownOption(FileChangeIdentity)(change).pipe(
    Option.map(({ status, previousPath, path, patch, beforeHash, afterHash }) => {
      const contentHash = afterHash ?? (status === "deleted" ? beforeHash : undefined);
      const normalizedPatch = patch
        .split("\n")
        .filter((line) => !PATCH_METADATA_LINE.test(line))
        .join("\n");
      const identity = [status, previousPath ?? "", path].join("\0");

      return `${fingerprintToken(identity)}.${fingerprintToken(contentHash ?? normalizedPatch)}`;
    }),
  );

export interface DedupeFileChangesOptions {
  part: TranscriptPart;
  fingerprints: HashSet.HashSet<string>;
}

const patchCoverageKeys = (part: TranscriptPart) =>
  pipe(
    Option.liftPredicate(part, isToolPart),
    Option.filter(
      ({ type, state }) => type === APPLY_PATCH_PART_TYPE && state !== "input-streaming",
    ),
    Option.flatMap(({ input }) => Schema.decodeUnknownOption(Schema.String)(input)),
    Option.map(codexPatchCoverageKeys),
  );

const isCoveredFileChange = (part: TranscriptPart, fingerprints: HashSet.HashSet<string>) =>
  isDynamicToolPart(part) &&
  part.toolName === FILE_CHANGE_TOOL_NAME &&
  Option.exists(codexFileChangeOf(part.input), (change) =>
    HashSet.some(fingerprints, (key) => coversFileChange(key, change)),
  );

export const dedupeFileChanges = ({ part, fingerprints }: DedupeFileChangesOptions) => {
  const unchanged = { fingerprints, visible: Option.some<TranscriptPart>(part) };
  const coverage = patchCoverageKeys(part);
  const mutatesFiles = Option.exists(codingToolName(part), (name) =>
    FILE_MUTATION_TOOL_NAMES.has(name),
  );

  if (Option.isSome(coverage)) {
    return { ...unchanged, fingerprints: HashSet.union(fingerprints, coverage.value) };
  }
  if (isCoveredFileChange(part, fingerprints)) {
    return { fingerprints, visible: Option.none<TranscriptPart>() };
  }
  if (!(mutatesFiles && isToolPart(part) && part.state === "output-available")) return unchanged;

  const output = Schema.decodeUnknownOption(FileChangeOutput)(part.output);

  if (Option.isNone(output)) return unchanged;

  const [seen, kept] = Array.mapAccum(output.value.changes, fingerprints, (current, change) => {
    const fingerprint = fileChangeFingerprint(change);

    if (Option.isNone(fingerprint)) return [current, Option.some(change)];
    if (HashSet.has(current, fingerprint.value)) return [current, Option.none()];

    return [HashSet.add(current, fingerprint.value), Option.some(change)];
  });
  const changes = Array.getSomes(kept);

  if (changes.length === 0) return { fingerprints: seen, visible: Option.none<TranscriptPart>() };
  if (changes.length === output.value.changes.length) return { ...unchanged, fingerprints: seen };

  return {
    fingerprints: seen,
    visible: Option.some<TranscriptPart>({ ...part, output: { ...output.value, changes } }),
  };
};
