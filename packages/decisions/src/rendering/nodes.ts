import type { JSONContent } from "@tiptap/core";
import type { DecidedDecisionExtraction, DecisionMember } from "#schemas";
import type { MessageKinds } from "./provenance";
import {
  bulletListNode,
  headingNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, type HashMap, HashSet, String } from "effect";
import { isAlternativeOption } from "#composition/projection";
import { sourcesMark } from "./provenance";
import { resolveMember } from "./segments";

interface ActionItemContentOptions {
  kinds: MessageKinds;
  item: DecidedDecisionExtraction["actionItems"][number];
  members: HashMap.HashMap<string, DecisionMember>;
  seen: HashSet.HashSet<string>;
}

export const actionItemContent = Effect.fn("decision.render.actionItem")(function* (
  options: ActionItemContentOptions,
) {
  const member = yield* resolveMember({
    memberId: options.item.ownerMemberId,
    members: options.members,
    field: `${options.item.id}.ownerMemberId`,
  });

  return {
    content: [
      personMentionNode(member.memberId, member.displayName),
      textNode(
        ` will ${options.item.statement}`,
        sourcesMark(options.item.ownershipSources, options.kinds),
      ),
    ],
    seen: HashSet.add(options.seen, member.memberId),
  };
});

export const alternativeContent = (
  extraction: DecidedDecisionExtraction,
  messageKinds: MessageKinds,
): readonly JSONContent[] => {
  const alternatives = Array.filter(extraction.options, isAlternativeOption);

  return alternatives.length === 0
    ? []
    : [
        headingNode(3, [textNode("Alternatives considered")]),
        bulletListNode(
          Array.map(alternatives, (option) => {
            const cited = sourcesMark(option.sources, messageKinds);

            return [
              textNode(String.capitalize(option.disposition), [{ type: "bold" }]),
              textNode(` ${option.statement}`, cited),
              ...(option.dispositionReason === null
                ? []
                : [
                    textNode(` ${option.dispositionReason}`, [
                      { type: "italic" },
                      ...sourcesMark(option.dispositionSources, messageKinds),
                    ]),
                  ]),
            ];
          }),
        ),
      ];
};
