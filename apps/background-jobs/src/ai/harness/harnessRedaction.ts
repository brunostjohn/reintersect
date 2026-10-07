import type { UIMessage } from "ai";
import type { HarnessStreamPart } from "./harnessStream";
import {
  redactExactValues,
  redactSecrets,
  trailingSecretPrefixLength,
} from "@reintersect/effect/utils";
import { getToolName, isToolUIPart } from "ai";
import { Array, HashMap, HashSet, Match, Option, Predicate, Record, Stream } from "effect";

type DeltaPart = Extract<
  HarnessStreamPart,
  { type: "text-delta" | "reasoning-delta" | "tool-input-delta" }
>;

type Scrub = (text: string) => string;

interface Scrubbers {
  readonly exact: Scrub;
  readonly patterns: Scrub;
}

interface PendingDelta {
  readonly part: DeltaPart;
  readonly text: string;
}

type PendingDeltas = HashMap.HashMap<string, PendingDelta>;

type Redacted = readonly [PendingDeltas, ReadonlyArray<HarnessStreamPart>];

type Withheld = readonly [HashSet.HashSet<string>, ReadonlyArray<HarnessStreamPart>];

type TranscriptPart = UIMessage["parts"][number];

const COMMAND_TOOL_NAMES = HashSet.make("bash", "exec", "exec_command");

const NUL = "\u0000";

const CONTENT_FIELDS: ReadonlySet<string> = new Set(["text", "input", "output", "errorText"]);

const scrubbers = (secrets: ReadonlyArray<string>): Scrubbers => ({
  exact: (text) => redactExactValues(text, secrets).replaceAll(NUL, ""),
  patterns: (text) => redactSecrets(text, secrets).replaceAll(NUL, ""),
});

const redactValue = (value: unknown, scrub: Scrub): unknown => {
  if (Predicate.isString(value)) return scrub(value);
  if (Predicate.isError(value)) return { name: value.name, message: scrub(value.message) };
  if (Array.isArray(value)) return Array.map(value, (entry) => redactValue(entry, scrub));
  if (!Predicate.isRecord(value)) return value;

  return Record.map(value, (entry) => redactValue(entry, scrub));
};

const toolScrub = ({ exact, patterns }: Scrubbers, toolName: string) =>
  HashSet.has(COMMAND_TOOL_NAMES, toolName) ? patterns : exact;

const redactPart = (part: HarnessStreamPart, scrub: Scrubbers): HarnessStreamPart =>
  Match.value(part).pipe(
    Match.when({ type: "tool-call" }, (call) => ({
      ...call,
      input: redactValue(call.input, toolScrub(scrub, call.toolName)),
    })),
    Match.when({ type: "tool-result" }, (result) => ({
      ...result,
      input: redactValue(result.input, toolScrub(scrub, result.toolName)),
      output: redactValue(result.output, toolScrub(scrub, result.toolName)),
    })),
    Match.when({ type: "tool-error" }, (failure) => ({
      ...failure,
      input: redactValue(failure.input, toolScrub(scrub, failure.toolName)),
      error: redactValue(failure.error, scrub.patterns),
    })),
    Match.when({ type: "error" }, (failure) => ({
      ...failure,
      error: redactValue(failure.error, scrub.patterns),
    })),
    Match.when({ type: "raw" }, (raw) => ({
      ...raw,
      rawValue: redactValue(raw.rawValue, scrub.exact),
    })),
    Match.orElse(() => part),
  );

const deltaKey = (type: DeltaPart["type"], id: string) => `${type}:${id}`;

const deltaText = (part: DeltaPart) => (part.type === "tool-input-delta" ? part.delta : part.text);

const withDeltaText = (part: DeltaPart, text: string): DeltaPart =>
  part.type === "tool-input-delta" ? { ...part, delta: text } : { ...part, text };

interface BufferDeltaOptions {
  readonly pending: PendingDeltas;
  readonly part: DeltaPart;
  readonly secrets: ReadonlyArray<string>;
  readonly scrub: Scrubbers;
}

const bufferDelta = ({ pending, part, secrets, scrub }: BufferDeltaOptions): Redacted => {
  const key = deltaKey(part.type, part.id);
  const held = Option.match(HashMap.get(pending, key), {
    onNone: () => "",
    onSome: ({ text }) => text,
  });
  const redacted = scrub.exact(held + deltaText(part));
  const cut = redacted.length - trailingSecretPrefixLength(redacted, secrets);
  const safe = redacted.slice(0, cut);
  const next = redacted.slice(cut);

  return [
    next.length === 0
      ? HashMap.remove(pending, key)
      : HashMap.set(pending, key, { part, text: next }),
    safe.length === 0 ? [] : [withDeltaText(part, safe)],
  ];
};

const flushedKeys = (pending: PendingDeltas, part: HarnessStreamPart) =>
  Match.value(part).pipe(
    Match.when({ type: "text-end" }, ({ id }) => [deltaKey("text-delta", id)]),
    Match.when({ type: "reasoning-end" }, ({ id }) => [deltaKey("reasoning-delta", id)]),
    Match.when({ type: "tool-input-end" }, ({ id }) => [deltaKey("tool-input-delta", id)]),
    Match.when({ type: "tool-call" }, ({ toolCallId }) => [
      deltaKey("tool-input-delta", toolCallId),
    ]),
    Match.when({ type: Match.is("finish-step", "finish", "abort", "error") }, () =>
      Array.fromIterable(HashMap.keys(pending)),
    ),
    Match.orElse((): ReadonlyArray<string> => []),
  );

const redactStep = (secrets: ReadonlyArray<string>) => {
  const scrub = scrubbers(secrets);

  return (pending: PendingDeltas, part: HarnessStreamPart): Redacted =>
    Match.value(part).pipe(
      Match.when({ type: Match.is("text-delta", "reasoning-delta", "tool-input-delta") }, (delta) =>
        bufferDelta({ pending, part: delta, secrets, scrub }),
      ),
      Match.orElse((other): Redacted => {
        const keys = flushedKeys(pending, other);
        const flushed = Array.filterMap(keys, (key) =>
          Option.map(HashMap.get(pending, key), (held) => withDeltaText(held.part, held.text)),
        );

        return [HashMap.removeMany(pending, keys), [...flushed, redactPart(other, scrub)]];
      }),
    );
};

const withholdPart = (commands: HashSet.HashSet<string>, part: HarnessStreamPart): Withheld =>
  Match.value(part).pipe(
    Match.when(
      { type: "tool-input-start" },
      (start): Withheld => [
        HashSet.has(COMMAND_TOOL_NAMES, start.toolName)
          ? HashSet.add(commands, start.id)
          : commands,
        [start],
      ],
    ),
    Match.when(
      { type: "tool-input-delta" },
      (delta): Withheld => [commands, HashSet.has(commands, delta.id) ? [] : [delta]],
    ),
    Match.when(
      { type: "tool-input-end" },
      (end): Withheld => [HashSet.remove(commands, end.id), [end]],
    ),
    Match.orElse((): Withheld => [commands, [part]]),
  );

export const redactHarnessParts = (secrets: ReadonlyArray<string>) => {
  const redactable = Array.filter(
    secrets,
    (secret) => redactExactValues(secret, [secret]) !== secret,
  );

  return <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
    stream.pipe(
      Stream.mapAccum(HashSet.empty<string>(), withholdPart),
      Stream.flattenIterables,
      Stream.mapAccum(HashMap.empty<string, PendingDelta>(), redactStep(redactable)),
      Stream.flattenIterables,
    );
};

const redactContent = <P extends Record.ReadonlyRecord<string, unknown>>(
  part: P,
  scrub: Scrub,
): P => ({
  ...part,
  ...Record.filterMap(part, (value, field) =>
    CONTENT_FIELDS.has(field) ? Option.some(redactValue(value, scrub)) : Option.none(),
  ),
});

const redactTranscriptPart = (secrets: ReadonlyArray<string>) => {
  const scrub = scrubbers(secrets);

  return (part: TranscriptPart): TranscriptPart => {
    if ((part.type === "text" || part.type === "reasoning") && part.state === "streaming") {
      const text = scrub.exact(part.text);

      return {
        ...part,
        text: text.slice(0, text.length - trailingSecretPrefixLength(text, secrets)),
      };
    }

    return redactContent(
      part,
      isToolUIPart(part) ? toolScrub(scrub, getToolName(part)) : scrub.exact,
    );
  };
};

export const redactTranscriptParts = (
  parts: ReadonlyArray<TranscriptPart>,
  secrets: ReadonlyArray<string>,
) => Array.map(parts, redactTranscriptPart(secrets));
