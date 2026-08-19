import type { JSONContent } from "@tiptap/core";
import type { DecidedDecisionExtraction, DecisionMember } from "#schemas";
import type { MessageKinds } from "./provenance";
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

interface DetailsOptions {
  content: ReadonlyArray<JSONContent>;
  title: string;
}

export const paragraph = (content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "paragraph",
  content: Array.fromIterable(content),
});

const list = (items: ReadonlyArray<ReadonlyArray<JSONContent>>): JSONContent => ({
  type: "bulletList",
  content: Array.map(items, (content) => ({ type: "listItem", content: [paragraph(content)] })),
});

export const details = ({ title, content }: DetailsOptions): JSONContent => ({
  type: "details",
  attrs: { open: false },
  content: [
    { type: "detailsSummary", content: [{ type: "text", text: title }] },
    { type: "detailsContent", content: Array.fromIterable(content) },
  ],
});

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
      {
        type: "mention",
        attrs: { id: member.memberId, text: member.displayName, itemType: "person" },
      },
      {
        type: "text",
        text: ` will ${options.item.statement}`,
        marks: sourcesMark(options.item.ownershipSources, options.kinds),
      },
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
        {
          type: "heading",
          attrs: { level: 3 },
          content: [{ type: "text", text: "Alternatives considered" }],
        },
        list(
          Array.map(alternatives, (option) => {
            const cited = sourcesMark(option.sources, messageKinds);

            return [
              {
                type: "text",
                marks: [{ type: "bold" }],
                text: String.capitalize(option.disposition),
              },
              { type: "text", text: ` ${option.statement}`, marks: cited },
              ...(option.dispositionReason === null
                ? []
                : [
                    {
                      type: "text",
                      marks: [
                        { type: "italic" },
                        ...sourcesMark(option.dispositionSources, messageKinds),
                      ],
                      text: ` ${option.dispositionReason}`,
                    },
                  ]),
            ];
          }),
        ),
      ];
};
