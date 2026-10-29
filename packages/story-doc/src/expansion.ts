import type { AnchorEntry, Projection } from "./types.ts";
import { StepMap } from "@tiptap/pm/transform";
import { Array, Order, pipe } from "effect";

const byViewPos = Order.mapInput(Order.number, (anchor: AnchorEntry) => anchor.viewPos);

export const expansionMap = ({ anchors }: Pick<Projection, "anchors">) =>
  new StepMap(
    pipe(
      Array.fromIterable(anchors.values()),
      Array.sort(byViewPos),
      Array.flatMap((anchor) => [anchor.viewPos, 1, anchor.coreTo - anchor.coreFrom]),
    ),
  );

export const collapseMap = (projection: Pick<Projection, "anchors">) =>
  expansionMap(projection).invert();
