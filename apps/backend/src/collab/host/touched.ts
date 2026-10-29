import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Schema } from "effect";
import * as Y from "yjs";

type YType = NonNullable<Y.XmlElement["parent"]>;

type DeepEvent = Parameters<Parameters<Y.XmlFragment["observeDeep"]>[0]>[0][number];

const isElement = (type: YType): type is Y.XmlElement => type instanceof Y.XmlElement;

const isDeletedType = (type: YType) =>
  Option.exists(Option.fromNullable(type._item), (item) => item.deleted);

const elementBlockId = (element: Y.XmlElement) =>
  pipe(
    Option.fromNullable(element._map.get(STORY_BLOCK_ID_ATTR)),
    Option.filter((item) => !item.deleted || isDeletedType(element)),
    Option.flatMap((item) => Array.last(item.content.getContent())),
    Option.flatMap((value) => Schema.decodeUnknownOption(Schema.NonEmptyString)(value)),
  );

const nearestBlockId = (type: YType): Option.Option<string> =>
  Option.orElse(Option.flatMap(Option.liftPredicate(type, isElement), elementBlockId), () =>
    Option.flatMap(Option.fromNullable(type.parent), nearestBlockId),
  );

const elementOf = (item: Y.Item) =>
  item.content instanceof Y.ContentType && item.content.type instanceof Y.XmlElement
    ? Option.some(item.content.type)
    : Option.none<Y.XmlElement>();

const itemsFrom = (item: Y.Item | null): ReadonlyArray<Y.Item> =>
  Option.match(Option.fromNullable(item), {
    onNone: () => [],
    onSome: (current) => [current, ...itemsFrom(current.right)],
  });

const subtreeBlockIds = (element: Y.XmlElement): ReadonlyArray<string> => [
  ...Option.toArray(elementBlockId(element)),
  ...Array.flatMap(itemsFrom(element._start), (item) =>
    Option.match(elementOf(item), { onNone: () => [], onSome: subtreeBlockIds }),
  ),
];

const childBlockIds = (event: DeepEvent) => {
  if (event.target instanceof Y.XmlText) return [];

  const { added, deleted } = event.changes;

  return Array.flatMap([...added, ...deleted], (item) =>
    Option.match(elementOf(item), { onNone: () => [], onSome: subtreeBlockIds }),
  );
};

export const touchedBlockIds = (events: ReadonlyArray<DeepEvent>) =>
  Array.dedupe(
    Array.flatMap(events, (event) => [
      ...Option.toArray(nearestBlockId(event.target)),
      ...childBlockIds(event),
    ]),
  );
