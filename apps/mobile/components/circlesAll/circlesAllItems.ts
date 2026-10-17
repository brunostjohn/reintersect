import type { CircleSection } from "./circleRanking";
import type { CircleSignal } from "./circleSignals";
import type { CircleEntry, CirclesAllItem } from "./types";
import { Array } from "effect";
import { rowLine } from "./circlesAllRows";

export const DISCOVER_PREVIEW = 5;

export interface DiscoverItemsInput<S extends CircleSignal> {
  readonly shown: boolean;
  readonly failed: boolean;
  readonly count: string | null;
  readonly expanded: boolean;
  readonly entries: ReadonlyArray<CircleEntry<S>>;
}

export interface CirclesAllItemsOptions<S extends CircleSignal> {
  readonly sections: ReadonlyArray<CircleSection<S>>;
  readonly quietExpanded: boolean;
  readonly discover: DiscoverItemsInput<S>;
}

const sectionItems = <S extends CircleSignal>(
  section: CircleSection<S>,
  quietExpanded: boolean,
): ReadonlyArray<CirclesAllItem<S>> => {
  const quiet = section.key === "quiet";
  const header: CirclesAllItem<S> = {
    kind: "header",
    key: `header:${section.key}`,
    section: section.key,
    count: String(section.signals.length),
    quiet: quiet ? { expanded: quietExpanded, count: section.signals.length } : null,
  };
  const rows =
    quiet && !quietExpanded
      ? []
      : Array.map(
          section.signals,
          (signal): CirclesAllItem<S> => ({
            kind: "circle",
            key: `${section.key}:${signal.teamId}`,
            section: section.key,
            entry: { signal, line: rowLine(signal, undefined) },
          }),
        );

  return Array.prepend(rows, header);
};

const discoverItems = <S extends CircleSignal>({
  shown,
  failed,
  count,
  expanded,
  entries,
}: DiscoverItemsInput<S>): ReadonlyArray<CirclesAllItem<S>> => {
  if (!shown) return [];

  const header: CirclesAllItem<S> = {
    kind: "header",
    key: "header:discover",
    section: "discover",
    count,
    quiet: null,
  };

  if (failed && entries.length === 0) {
    return [header, { kind: "discoverFailed", key: "discover:failed" }];
  }

  const previewing = !expanded && entries.length > DISCOVER_PREVIEW;
  const rows = Array.map(
    previewing ? Array.take(entries, DISCOVER_PREVIEW) : entries,
    (entry): CirclesAllItem<S> => ({
      kind: "circle",
      key: `discover:${entry.signal.teamId}`,
      section: "discover",
      entry,
    }),
  );
  const more: ReadonlyArray<CirclesAllItem<S>> = previewing
    ? [{ kind: "discoverMore", key: "discover:more" }]
    : [];

  return [header, ...rows, ...more];
};

export const circlesAllItems = <S extends CircleSignal>({
  sections,
  quietExpanded,
  discover,
}: CirclesAllItemsOptions<S>) =>
  Array.appendAll(
    Array.flatMap(sections, (section) => sectionItems(section, quietExpanded)),
    discoverItems(discover),
  );
