import { Predicate } from "effect";
import { renderBlockUi } from "#svelte/staticRenderer/blockUi.ts";

type RenderedTree = ReturnType<typeof renderBlockUi>;

const renderedTrees = new WeakMap<object, RenderedTree>();

export const renderBlockUiTree = (tree: unknown) => {
  if (!Predicate.isObject(tree)) return renderBlockUi(tree);

  const cached = renderedTrees.get(tree);
  if (cached !== undefined) return cached;

  const rendered = renderBlockUi(tree);
  renderedTrees.set(tree, rendered);

  return rendered;
};
