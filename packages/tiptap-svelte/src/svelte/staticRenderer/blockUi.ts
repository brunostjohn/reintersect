import type { BlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRenderers } from "./types";
import {
  blockUiSchema,
  getBlockUiExtensions,
  sanitizeBlockUiDocument,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { hasBlockUiContent } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Node } from "@tiptap/pm/model";
import { Option, pipe } from "effect";
import { blockUiNodeRenderers } from "#svelte/nodes/blockUi/index.ts";
import { renderToSvelteComponent } from "./svelteStaticRenderer";

export interface RenderBlockUiContext {
  readonly renderers?: NodeRenderers;
}

export const renderBlockUi = (doc: unknown, ctx: RenderBlockUiContext = {}) =>
  pipe(
    sanitizeBlockUiDocument(doc),
    Option.liftPredicate(hasBlockUiContent),
    Option.flatMap(
      Option.liftThrowable((document: BlockUiDocument) =>
        renderToSvelteComponent({
          content: Node.fromJSON(blockUiSchema(), document),
          extensions: getBlockUiExtensions(),
          nodeRenderers: { ...blockUiNodeRenderers(), ...ctx.renderers },
        }),
      ),
    ),
  );
