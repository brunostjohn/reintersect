import type { PassportScene } from "#types.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Order, pipe } from "effect";
import { BAND_MINE, BANDS, NODE_TYPES } from "#model/constants.ts";
import { formatMonthYear } from "#model/format.ts";
import { shapeOf } from "#render/map/morph.ts";

const FOCUS_ROW_CAP = 7;

interface FocusLink {
  readonly index: number;
  readonly verb: string;
}

const humaniseRelation = (relation: string) => relation.replaceAll(/[\s_]+/g, " ").trim();

const glyphOf = (scene: PassportScene, index: number) => shapeOf(NODE_TYPES[scene.type[index]]);

const isYours = (scene: PassportScene, index: number) => scene.band[index] === BAND_MINE;

const focusLinks = (scene: PassportScene, index: number) => {
  const { offsets, neighbours, edgeOf } = scene.adjacency;
  const { edges } = scene;
  const first = offsets[index];
  const slots = Array.map(
    Array.fromIterable(neighbours.subarray(first, offsets[index + 1]).keys()),
    (step) => first + step,
  );
  const unique = Array.dedupeWith(
    Array.filter(slots, (slot) => neighbours[slot] !== scene.selfIndex),
    (left: number, right: number) => neighbours[left] === neighbours[right],
  );
  const links = Array.map(unique, (slot) => {
    const edge = edgeOf[slot];
    const relation = humaniseRelation(edges.relation[edge]);

    return {
      index: neighbours[slot],
      verb:
        edges.source[edge] === index
          ? relation
          : m.passport_relation_inverse({ relation: relation.replaceAll(" ", "_") }),
    };
  });

  return Array.sort(
    links,
    Order.combine(
      Order.mapInput(Order.number, (link: FocusLink) => scene.band[link.index]),
      Order.reverse(Order.mapInput(Order.number, (link: FocusLink) => scene.salience[link.index])),
    ),
  );
};

const groupedLinks = (scene: PassportScene, links: ReadonlyArray<FocusLink>) => {
  const verbs = Array.dedupe(Array.map(links, (link) => link.verb));
  const groups = Array.map(verbs, (verb) => Array.filter(links, (link) => link.verb === verb));
  const ordered = Array.sort(
    groups,
    Order.combine(
      Order.reverse(
        Order.mapInput(
          Order.number,
          (group: ReadonlyArray<FocusLink>) =>
            Array.filter(group, (link) => isYours(scene, link.index)).length,
        ),
      ),
      Order.reverse(
        Order.mapInput(Order.number, (group: ReadonlyArray<FocusLink>) => group.length),
      ),
    ),
  );

  return Array.flatMap(ordered, (group) =>
    Array.map(group, (link, position) => ({ ...link, repeat: position > 0 })),
  );
};

export const focusKeep = (scene: PassportScene, index: number) => {
  const { offsets, neighbours } = scene.adjacency;
  const keep = new Uint8Array(scene.count);

  for (const neighbour of neighbours.subarray(offsets[index], offsets[index + 1])) {
    keep[neighbour] = 1;
  }

  keep[index] = 1;

  return keep;
};

export const nodeName = (scene: PassportScene, index: number) =>
  index === scene.selfIndex ? m.passport_node_you() : scene.names[index];

export const nodeTypeLabel = (scene: PassportScene, index: number) =>
  index === scene.selfIndex
    ? m.passport_node_you()
    : m.passport_node_type({ type: NODE_TYPES[scene.type[index]] });

export const focusAnnouncement = (scene: PassportScene, index: number) => {
  const name = scene.names[index];
  const type = nodeTypeLabel(scene, index);
  const count = focusLinks(scene, index).length;

  return name.length > 0
    ? m.passport_focus_announcement({ name, type, count })
    : m.passport_focus_announcement_unnamed({ type, count });
};

export const focusCardModel = (scene: PassportScene, index: number) => {
  const links = focusLinks(scene, index);
  const type = m.passport_node_type({ type: NODE_TYPES[scene.type[index]] });
  const meta = pipe(
    Array.findFirst(scene.territories, (territory) => territory.id === scene.territory[index]),
    Option.match({
      onNone: () => type,
      onSome: (territory) =>
        m.passport_focus_meta({
          type,
          territory: territory.name,
          date: formatMonthYear(scene.firstSeenMs[index]),
        }),
    }),
  );
  const rows = Array.map(Array.take(groupedLinks(scene, links), FOCUS_ROW_CAP), (link) => ({
    verb: link.verb,
    repeat: link.repeat,
    index: link.index,
    name: nodeName(scene, link.index),
    yours: isYours(scene, link.index),
    glyph: glyphOf(scene, link.index),
  }));

  return {
    yours: isYours(scene, index),
    band: m.passport_map_band({ band: BANDS[scene.band[index]] }),
    glyph: glyphOf(scene, index),
    title: nodeName(scene, index),
    meta,
    connections: links.length,
    rows,
    more: links.length - rows.length,
  };
};
