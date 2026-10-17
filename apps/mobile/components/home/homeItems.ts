import type {
  HomeBlockKey,
  HomeItem,
  HomeItemsInput,
  HomeListSection,
  HomeRowTypes,
  HomeSectionKey,
} from "./types";
import { Array } from "effect";

export const HOME_UPCOMING_LIMIT = 3;

const block = <T extends HomeRowTypes>(key: HomeBlockKey): HomeItem<T> => ({
  kind: "block",
  key: `block:${key}`,
  block: key,
});

interface SectionOptions<T extends HomeRowTypes> {
  readonly section: HomeSectionKey;
  readonly collapsed: ReadonlySet<HomeSectionKey>;
  readonly rows: () => ReadonlyArray<HomeItem<T>>;
}

const sectionItems = <T extends HomeRowTypes>({ section, collapsed, rows }: SectionOptions<T>) => {
  const open = !collapsed.has(section);
  const header: HomeItem<T> = { kind: "header", key: `${section}:header`, section, open };

  return open ? [header, ...rows()] : [header];
};

const circleRows = <T extends HomeRowTypes>(
  signals: ReadonlyArray<T["circle"]>,
  prefix: HomeListSection,
) =>
  Array.map(
    signals,
    (signal): HomeItem<T> => ({
      kind: "circle",
      key: `${prefix}:${signal.teamId}`,
      signal,
    }),
  );

const upcomingItems = <T extends HomeRowTypes>({ upcoming }: HomeItemsInput<T>) => {
  const { calls, expanded } = upcoming;
  const rest = calls.length - HOME_UPCOMING_LIMIT;

  if (calls.length === 0) return [];

  const shown = expanded ? calls : calls.slice(0, HOME_UPCOMING_LIMIT);
  const more: ReadonlyArray<HomeItem<T>> =
    rest > 0 ? [{ kind: "callsMore", key: "upcoming:more", expanded, rest }] : [];

  const header: HomeItem<T> = {
    kind: "header",
    key: "upcoming:header",
    section: "upcoming",
    open: true,
  };

  return [
    header,
    ...Array.map(
      shown,
      (entry): HomeItem<T> => ({ kind: "call", key: `upcoming:${entry.call.id}`, entry }),
    ),
    ...more,
  ];
};

interface ListContentOptions<T extends HomeRowTypes> {
  readonly isAdminOrOwner: boolean;
  readonly failed: boolean;
  readonly loading: boolean;
  readonly populated: boolean;
  readonly section: "circles" | "people";
  readonly rows: ReadonlyArray<HomeItem<T>>;
}

const listContent = <T extends HomeRowTypes>({
  isAdminOrOwner,
  failed,
  loading,
  populated,
  section,
  rows,
}: ListContentOptions<T>): ReadonlyArray<HomeItem<T>> => {
  if (failed) return [{ kind: "error", key: `${section}:error`, section }];
  if (!populated) return loading ? [] : [{ kind: "empty", key: `${section}:empty`, section }];

  const add: ReadonlyArray<HomeItem<T>> = isAdminOrOwner
    ? [{ kind: "add", key: `${section}:add`, section }]
    : [];

  return [...rows, { kind: "seeMore", key: `${section}:seeMore`, section }, ...add];
};

const bodyItems = <T extends HomeRowTypes>({
  body,
  collapsed,
  isAdminOrOwner,
}: HomeItemsInput<T>): ReadonlyArray<HomeItem<T>> => {
  if (body.state === "cold") return body.offline ? [block<T>("offline")] : [];

  const { circles, external, people } = body;
  const externalSeeAll: ReadonlyArray<HomeItem<T>> = external.seeAll
    ? [{ kind: "seeMore", key: "external:seeMore", section: "external" }]
    : [];
  const externalItems = external.shown
    ? sectionItems<T>({
        section: "external",
        collapsed,
        rows: () => [...circleRows<T>(external.top, "external"), ...externalSeeAll],
      })
    : [];

  return [
    ...sectionItems<T>({
      section: "circles",
      collapsed,
      rows: () =>
        listContent<T>({
          isAdminOrOwner,
          failed: circles.failed,
          loading: circles.loading,
          populated: circles.hasCircles || circles.pinned.length > 0,
          section: "circles",
          rows: [
            ...circleRows<T>(circles.pinned, "circles"),
            ...circleRows<T>(circles.active, "circles"),
            ...Array.map(
              circles.peeks,
              (signal): HomeItem<T> => ({ kind: "peek", key: `peek:${signal.teamId}`, signal }),
            ),
          ],
        }),
    }),
    ...externalItems,
    ...sectionItems<T>({
      section: "people",
      collapsed,
      rows: () =>
        listContent<T>({
          isAdminOrOwner,
          failed: people.failed,
          loading: people.loading,
          populated: people.hasPeople,
          section: "people",
          rows: Array.map(
            [...people.pinned, ...people.active],
            (signal): HomeItem<T> => ({ kind: "person", key: `people:${signal.personId}`, signal }),
          ),
        }),
    }),
  ];
};

const favouriteItems = <T extends HomeRowTypes>({
  favourites,
  collapsed,
}: HomeItemsInput<T>): ReadonlyArray<HomeItem<T>> => {
  const { rows, failed, editing } = favourites;

  if (failed) return [{ kind: "error", key: "favourites:error", section: "favourites" }];
  if (rows.length === 0) return [];

  return sectionItems<T>({
    section: "favourites",
    collapsed,
    rows: () =>
      editing && rows.length > 1
        ? [{ kind: "favouriteReorder", key: "favourites:reorder" }]
        : Array.map(
            rows,
            (favourite, index): HomeItem<T> => ({
              kind: "favourite",
              key: `favourites:${favourite.id}`,
              favourite,
              index,
              count: rows.length,
            }),
          ),
  });
};

export const homeItems = <T extends HomeRowTypes>(
  input: HomeItemsInput<T>,
): ReadonlyArray<HomeItem<T>> => {
  const middle = input.chatEnabled
    ? [block<T>("catchUp"), ...bodyItems(input), ...favouriteItems(input), block<T>("drafts")]
    : [block<T>("drafts"), ...favouriteItems(input), ...bodyItems(input)];

  return [
    block<T>("warnings"),
    block<T>("chatImport"),
    block<T>("checklist"),
    ...upcomingItems(input),
    ...middle,
    block<T>("accountLinks"),
  ];
};
