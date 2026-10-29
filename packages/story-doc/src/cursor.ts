import type { Node } from "@tiptap/pm/model";
import type { Projection } from "./types.ts";
import { Array, Option, pipe } from "effect";

export interface MapCaretOptions {
  readonly from: Pick<Projection, "doc" | "expansion">;
  readonly to: Pick<Projection, "doc" | "anchors" | "collapse">;
  readonly pos: number;
}

export interface MapSelectionOptions extends Pick<MapCaretOptions, "from" | "to"> {
  readonly anchor: number;
  readonly head: number;
}

interface CoreRange {
  readonly start: number;
  readonly end: number;
}

const ANCHOR_SIDE = -1;

const withinDoc = (pos: number, doc: Node) => pos >= 0 && pos <= doc.content.size;

const reachesHidden = ({ anchors }: Pick<Projection, "anchors">, { start, end }: CoreRange) =>
  Array.some(
    Array.fromIterable(anchors.values()),
    ({ coreFrom, coreTo }) => start < coreTo && end > coreFrom,
  );

export const mapCaret = ({ from, to, pos }: MapCaretOptions) =>
  pipe(
    Option.liftPredicate(pos, (each) => withinDoc(each, from.doc)),
    Option.map((each) => from.expansion.map(each, ANCHOR_SIDE)),
    Option.filter((core) => !reachesHidden(to, { start: core, end: core })),
    Option.map((core) => to.collapse.map(core, ANCHOR_SIDE)),
    Option.filter((each) => withinDoc(each, to.doc)),
  );

export const mapSelection = ({ from, to, anchor, head }: MapSelectionOptions) =>
  pipe(
    Option.all({
      anchor: mapCaret({ from, to, pos: anchor }),
      head: mapCaret({ from, to, pos: head }),
    }),
    Option.filter(() => {
      const coreAnchor = from.expansion.map(anchor, ANCHOR_SIDE);
      const coreHead = from.expansion.map(head, ANCHOR_SIDE);

      return !reachesHidden(to, {
        start: Math.min(coreAnchor, coreHead),
        end: Math.max(coreAnchor, coreHead),
      });
    }),
  );
