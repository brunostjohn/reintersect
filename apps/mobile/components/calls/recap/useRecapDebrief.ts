import { useQuery } from "@reintersect/database/zero/react";
import { CALL_DEBRIEF_SOURCES_MAX, queries } from "@reintersect/zero";
import { Array, Option, pipe, Record, Schema } from "effect";

const MEMORY_CITE_PREFIX = "mem_";

const DebriefTarget = Schema.Union(
  Schema.TaggedStruct("item", { topic: Schema.Number, item: Schema.Number }),
  Schema.TaggedStruct("nextStep", { index: Schema.Number }),
);

const DebriefLine = Schema.Struct({ text: Schema.String, cites: Schema.Array(Schema.String) });

const DebriefSchema = Schema.Struct({
  lede: Schema.NullOr(DebriefLine),
  annotations: Schema.Array(Schema.extend(DebriefLine, Schema.Struct({ target: DebriefTarget }))),
});

type Debrief = typeof DebriefSchema.Type;

const decodeDebrief = Schema.decodeUnknownOption(DebriefSchema);

const targetKey = (target: Debrief["annotations"][number]["target"]) =>
  target._tag === "item" ? `i:${target.topic}:${target.item}` : `n:${target.index}`;

const memoryIds = (cites: readonly string[]) =>
  Array.filterMap(cites, (cite) =>
    cite.startsWith(MEMORY_CITE_PREFIX)
      ? Option.some(cite.slice(MEMORY_CITE_PREFIX.length))
      : Option.none(),
  );

const debriefMemoryIds = ({ lede, annotations }: Debrief) =>
  Array.take(
    Array.dedupe([
      ...memoryIds(lede?.cites ?? []),
      ...Array.flatMap(annotations, ({ cites }) => memoryIds(cites)),
    ]),
    CALL_DEBRIEF_SOURCES_MAX,
  );

export interface RecapDebriefOptions {
  callId: string;
  teamId: string;
  summaryAt: number | null;
  enabled: boolean;
}

export interface RecapDebriefNote {
  key: string;
  text: string;
}

export interface RecapDebriefView {
  lede: string | null;
  annotations: ReadonlyMap<string, readonly RecapDebriefNote[]>;
}

export const useRecapDebrief = ({
  callId,
  teamId,
  summaryAt,
  enabled,
}: RecapDebriefOptions): RecapDebriefView | null => {
  const [row] = useQuery(enabled && queries.calls.debrief({ callId }));
  const debrief = pipe(
    Option.fromNullable(row),
    Option.filter(({ updatedAt }) => summaryAt !== null && updatedAt >= summaryAt),
    Option.flatMap(({ debrief: value }) => decodeDebrief(value)),
    Option.getOrNull,
  );
  const ids = debrief === null ? [] : debriefMemoryIds(debrief);
  const [sources, sourceDetails] = useQuery(
    ids.length > 0 && queries.calls.debriefSources({ callId, teamId, memoryIds: ids }),
  );
  const loaded = new Set(Array.map(sources ?? [], ({ id }) => id));
  const ready = sourceDetails.type === "complete" || ids.every((id) => loaded.has(id));

  if (debrief === null || !ready) return null;

  const visible = (cites: readonly string[]) => {
    const cited = memoryIds(cites);

    return cited.length === 0 || cited.some((id) => loaded.has(id));
  };
  const annotations = Record.map(
    Array.groupBy(
      Array.filterMap(debrief.annotations, ({ cites, target, text }, index) =>
        visible(cites)
          ? Option.some({ line: targetKey(target), key: `annotation:${index}`, text })
          : Option.none(),
      ),
      ({ line }) => line,
    ),
    (group) => Array.map(group, ({ key, text }): RecapDebriefNote => ({ key, text })),
  );
  const lede = debrief.lede !== null && visible(debrief.lede.cites) ? debrief.lede.text : null;

  if (lede === null && Record.isEmptyRecord(annotations)) return null;

  return { lede, annotations: new Map(Record.toEntries(annotations)) };
};
