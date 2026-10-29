import type { Node } from "@tiptap/pm/model";
import type { LocatedBlock, OpContext } from "./types.ts";
import { Array, Either, pipe } from "effect";
import { blockHash } from "./hash.ts";
import { blockIdsIn, isStructural, locateBlock } from "./locate.ts";

interface TargetOptions {
  readonly blockId: string;
  readonly expectedHash: string;
}

export const targetBlock = (context: OpContext, { blockId, expectedHash }: TargetOptions) =>
  pipe(
    Either.fromOption(locateBlock(context.scratch.doc, blockId), () => "blockNotFound" as const),
    Either.filterOrLeft(
      (located) => !isStructural(located.node),
      () => "blockProtected" as const,
    ),
    Either.filterOrLeft(
      (located) => blockHash(located.node) === expectedHash,
      () => "blockChanged" as const,
    ),
  );

export const mayRewrite = (context: OpContext, node: Node) =>
  context.origin.requestedByMemberId !== null ||
  !Array.some(blockIdsIn(node), context.options.isProtected);

export const visibleToPass = (context: OpContext, located: LocatedBlock) =>
  located.gate === null || located.gate === context.origin.passGate;
