import type { RenderReintersectTreeOptions } from "#internal/types";
import type { ReintersectChild } from "#types";
import { Effect, Option } from "effect";
import { compileChild } from "#internal/children";
import { compileElement } from "#internal/compiler";

export const renderReintersectTree = Effect.fn("@reintersect/jsx/renderReintersectTree")(
  (content: ReintersectChild, { catalog, family = "async" }: RenderReintersectTreeOptions) =>
    compileChild(
      content,
      { activeContainers: [], catalog: Option.some(catalog), family, strict: false },
      [],
      compileElement,
    ),
);
