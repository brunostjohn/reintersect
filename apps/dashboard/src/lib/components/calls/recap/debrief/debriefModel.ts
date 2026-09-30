import type { CallDebrief, CallDebriefCarried } from "@reintersect/calls";
import type {
  DebriefCarriedRow,
  DebriefKeepPhase,
  DebriefKeepState,
  DebriefLine,
  DebriefMemoryInput,
  DebriefRowInput,
  DebriefSource,
  DebriefView,
} from "./types";
import {
  CALL_DEBRIEF_MEMORY_CITE_PREFIX,
  CallDebriefSchema,
  callDebriefRef,
  isCallDebriefEmpty,
} from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { recapCites } from "@reintersect/recap-svelte";
import { CALL_DEBRIEF_SOURCES_MAX, CALL_RECAP_CITED_SEGMENTS_MAX } from "@reintersect/zero";
import { Array, Option, Order, pipe, Record, Schema } from "effect";
import { carriedText } from "./carriedText";
import { debriefSource, formatDebriefDate } from "./debriefSources";

const decodeDebrief = Schema.decodeUnknownOption(CallDebriefSchema);

interface FreshDebriefOptions {
  readonly row: DebriefRowInput | undefined;
  readonly summaryAt: number | null;
}

export const freshDebrief = ({ row, summaryAt }: FreshDebriefOptions) =>
  pipe(
    Option.fromNullable(row),
    Option.filter(({ updatedAt }) => summaryAt !== null && updatedAt >= summaryAt),
    Option.flatMap(({ debrief }) => decodeDebrief(debrief)),
    Option.filter((debrief) => !isCallDebriefEmpty(debrief)),
  );

const memoryCiteId = (cite: string) =>
  cite.startsWith(CALL_DEBRIEF_MEMORY_CITE_PREFIX)
    ? Option.some(cite.slice(CALL_DEBRIEF_MEMORY_CITE_PREFIX.length))
    : Option.none();

const lineCites = ({ lede, annotations }: CallDebrief) => [
  ...(lede?.cites ?? []),
  ...Array.flatMap(annotations, ({ cites }) => cites),
];

export const debriefMemoryIds = (debrief: CallDebrief) =>
  Array.take(
    Array.dedupe([
      ...Array.map(debrief.carried, ({ memoryId }) => memoryId),
      ...Array.filterMap(lineCites(debrief), memoryCiteId),
    ]),
    CALL_DEBRIEF_SOURCES_MAX,
  );

export const debriefSeqs = (debrief: CallDebrief) =>
  Array.take(
    Array.sort(Array.dedupe(recapCites(lineCites(debrief))), Order.number),
    CALL_RECAP_CITED_SEGMENTS_MAX,
  );

interface Resolution {
  readonly memories: ReadonlyMap<string, DebriefMemoryInput>;
  readonly requested: ReadonlySet<string>;
}

interface LineOptions extends Resolution {
  readonly key: string;
  readonly target: DebriefLine["target"];
  readonly text: string;
  readonly cites: readonly string[];
}

const debriefLine = ({ key, target, text, cites, memories, requested }: LineOptions) => {
  const ids = Array.filterMap(cites, memoryCiteId);
  const forgotten = Array.every(ids, (id) => requested.has(id) && !memories.has(id));

  if (Array.isNonEmptyReadonlyArray(ids) && forgotten) return Option.none<DebriefLine>();

  const sources = pipe(
    ids,
    Array.filterMap((id) => Option.map(Option.fromNullable(memories.get(id)), debriefSource)),
    Array.dedupeWith((a: DebriefSource, b: DebriefSource) => a.key === b.key),
  );

  return Option.some<DebriefLine>({
    key,
    target,
    text,
    cites: { seqs: recapCites(cites), sources },
  });
};

interface CarriedOptions {
  readonly carried: CallDebriefCarried;
  readonly memory: DebriefMemoryInput;
  readonly phase: DebriefKeepPhase;
  readonly today: string;
}

const carriedRow = ({ carried, memory, phase, today }: CarriedOptions): DebriefCarriedRow => {
  const source = debriefSource(memory);
  const date = formatDebriefDate(carried.source.at);

  return {
    memoryId: carried.memoryId,
    side: carried.side,
    ...carriedText(carried.text),
    due: carried.due,
    overdue: carried.overdue || (carried.due !== null && carried.due < today),
    from: {
      ...source,
      label:
        source.title === null
          ? m.calls_recap_debrief_from({ date })
          : m.calls_recap_debrief_from_source({ date, title: source.title }),
    },
    phase,
  };
};

interface CarriedRowsOptions extends Resolution {
  readonly carried: readonly CallDebriefCarried[];
  readonly states: ReadonlyMap<string, DebriefKeepState>;
  readonly today: string;
}

const carriedRows = ({ carried, memories, states, today }: CarriedRowsOptions) =>
  Array.filterMap(carried, (entry) => {
    const state = states.get(entry.memoryId) ?? "idle";
    const memory = memories.get(entry.memoryId);

    if (state === "gone" || memory === undefined) return Option.none();
    if (memory.keptAt !== null && state !== "done") return Option.none();

    return Option.some(carriedRow({ carried: entry, memory, phase: state, today }));
  });

interface DebriefViewOptions {
  readonly debrief: CallDebrief;
  readonly memories: readonly DebriefMemoryInput[];
  readonly states: ReadonlyMap<string, DebriefKeepState>;
  readonly today: string;
}

export const debriefView = ({ debrief, memories, states, today }: DebriefViewOptions) => {
  const resolution: Resolution = {
    memories: new Map(Array.map(memories, (memory) => [memory.id, memory] as const)),
    requested: new Set(debriefMemoryIds(debrief)),
  };
  const lede = Option.flatMap(Option.fromNullable(debrief.lede), ({ text, cites }) =>
    debriefLine({ key: "lede", target: { _tag: "debriefLede" }, text, cites, ...resolution }),
  );
  const annotationLines = Array.filterMap(debrief.annotations, ({ target, text, cites }, index) =>
    Option.map(
      debriefLine({
        key: `annotation:${index}`,
        target: { _tag: "debriefAnnotation", index },
        text,
        cites,
        ...resolution,
      }),
      (line) => [callDebriefRef(target), line] as const,
    ),
  );
  const carried = carriedRows({ carried: debrief.carried, states, today, ...resolution });
  const annotations = new Map(
    Record.toEntries(
      Record.map(
        Array.groupBy(annotationLines, ([ref]) => ref),
        (group) => Array.map(group, ([, line]) => line),
      ),
    ),
  );
  const empty = Option.isNone(lede) && annotations.size === 0 && carried.length === 0;

  return empty
    ? Option.none<DebriefView>()
    : Option.some<DebriefView>({ lede: Option.getOrNull(lede), annotations, carried });
};

interface SourcesReadyOptions {
  readonly ids: readonly string[];
  readonly complete: boolean;
  readonly rows: readonly { readonly id: string }[];
}

export const sourcesReady = ({ ids, complete, rows }: SourcesReadyOptions) => {
  const loaded = new Set(Array.map(rows, ({ id }) => id));

  return complete || Array.every(ids, (id) => loaded.has(id));
};
