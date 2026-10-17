import type { PeopleSection, PeopleSectionKey } from "./personRanking";
import type { PersonSignal } from "./personSignals";
import type { PeopleAllItem } from "./types";
import { Array } from "effect";
import { rowLine } from "./peopleAllRows";

export interface EveryoneSlot<S extends PersonSignal> {
  readonly id: string;
  readonly signal: S | null;
}

export interface EveryoneItemsInput<S extends PersonSignal> {
  readonly heading: boolean;
  readonly count: string | null;
  readonly failed: boolean;
  readonly empty: boolean;
  readonly slots: ReadonlyArray<EveryoneSlot<S>>;
}

export interface PeopleAllItemsOptions<S extends PersonSignal> {
  readonly sections: ReadonlyArray<PeopleSection<S>>;
  readonly quietExpanded: boolean;
  readonly now: number;
  readonly everyone: EveryoneItemsInput<S>;
}

interface PersonItemsOptions<S extends PersonSignal> {
  readonly section: PeopleSectionKey;
  readonly signals: ReadonlyArray<S>;
  readonly now: number;
}

const personItems = <S extends PersonSignal>({ section, signals, now }: PersonItemsOptions<S>) =>
  Array.map(
    signals,
    (signal): PeopleAllItem<S> => ({
      kind: "person",
      key: `${section}:${signal.personId}`,
      section,
      entry: { signal, line: rowLine({ signal, section, now }) },
    }),
  );

const sectionItems = <S extends PersonSignal>(
  { key, signals }: PeopleSection<S>,
  { quietExpanded, now }: Pick<PeopleAllItemsOptions<S>, "quietExpanded" | "now">,
): ReadonlyArray<PeopleAllItem<S>> => {
  const quiet = key === "quiet";
  const header: PeopleAllItem<S> = {
    kind: "header",
    key: `header:${key}`,
    section: key,
    count: String(signals.length),
    quiet: quiet ? { expanded: quietExpanded, count: signals.length } : null,
  };

  return quiet && !quietExpanded
    ? [header]
    : Array.prepend(personItems({ section: key, signals, now }), header);
};

const everyoneItems = <S extends PersonSignal>(
  { heading, count, failed, empty, slots }: EveryoneItemsInput<S>,
  { sections, now }: Pick<PeopleAllItemsOptions<S>, "sections" | "now">,
): ReadonlyArray<PeopleAllItem<S>> => {
  const header: ReadonlyArray<PeopleAllItem<S>> = heading
    ? [{ kind: "header", key: "header:everyone", section: "everyone", count, quiet: null }]
    : [];

  if (failed) return [...header, { kind: "everyoneFailed", key: "everyone:failed" }];
  if (empty && sections.length === 0) return [...header, { kind: "noResults", key: "noResults" }];

  return [
    ...header,
    ...Array.flatMap(
      slots,
      ({ id, signal }): ReadonlyArray<PeopleAllItem<S>> =>
        signal === null
          ? [{ kind: "placeholder", key: `everyone:${id}` }]
          : personItems({ section: "everyone", signals: [signal], now }),
    ),
  ];
};

export const peopleAllItems = <S extends PersonSignal>({
  sections,
  quietExpanded,
  now,
  everyone,
}: PeopleAllItemsOptions<S>) =>
  Array.appendAll(
    Array.flatMap(sections, (section) => sectionItems(section, { quietExpanded, now })),
    everyoneItems(everyone, { sections, now }),
  );
