import type { JSONContent } from "@tiptap/core";
import type { DecidedDecisionExtraction } from "#schemas";
import type { DecisionRenderState, PreparedDecisionRender } from "./types";
import {
  bulletListNode,
  headingNode,
  personMentionNode,
  provenanceMark,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashSet, Option, String } from "effect";
import { isAlternativeOption } from "#composition/projection";
import { resolveMember } from "./segments";

interface ActionItemContentOptions {
  context: PreparedDecisionRender;
  index: number;
  item: DecidedDecisionExtraction["actionItems"][number];
  state: DecisionRenderState;
}

export const actionItemContent = Effect.fn("decision.render.actionItem")(function* (
  options: ActionItemContentOptions,
) {
  const member = yield* resolveMember({
    context: options.context,
    memberId: options.item.ownerMemberId,
    path: ["actionItems", options.index, "ownerMemberId"],
  });
  const marks = yield* options.context.provenance.marksForSources({
    path: ["actionItems", options.index, "ownershipSources"],
    sources: options.item.ownershipSources,
  });

  return {
    content: [
      personMentionNode(member.memberId, member.displayName),
      textNode(` will ${options.item.statement}`, marks),
    ],
    state: {
      seenMembers: HashSet.add(options.state.seenMembers, member.memberId),
    },
  };
});

export const alternativeContent = Effect.fn("decision.render.alternatives")(function* (
  context: PreparedDecisionRender,
) {
  const alternatives = Array.filterMap(context.extraction.options, (option, index) =>
    isAlternativeOption(option) ? Option.some({ index, option }) : Option.none(),
  );

  if (alternatives.length === 0) return [];

  const rendered = yield* Effect.forEach(alternatives, ({ index, option }) =>
    Effect.gen(function* () {
      const cited = yield* context.provenance.marksForSources({
        path: ["options", index, "sources"],
        sources: option.sources,
      });
      const dispositionCited = yield* Effect.if(option.dispositionReason === null, {
        onTrue: () => Effect.succeed(provenanceMark([])),
        onFalse: () =>
          context.provenance.marksForSources({
            path: ["options", index, "dispositionSources"],
            sources: option.dispositionSources,
          }),
      });

      return [
        textNode(String.capitalize(option.disposition), [{ type: "bold" }]),
        textNode(` ${option.statement}`, cited),
        ...(option.dispositionReason === null
          ? []
          : [textNode(` ${option.dispositionReason}`, [{ type: "italic" }, ...dispositionCited])]),
      ];
    }),
  );

  return [
    headingNode(3, [textNode("Alternatives considered")]),
    bulletListNode(rendered),
  ] satisfies readonly JSONContent[];
});
