import type { ConvertContext, JSONContent, JSONMark } from "#types";
import type { InlineScope } from "./types.ts";
import {
  MentionIdSchema,
  makeCustomEmojiNode,
  makeMentionNode,
  personMentionNode,
} from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { linkMark, textNodes } from "./text.ts";

export const atLabel = (label: string) => (label.startsWith("@") ? label : `@${label}`);

interface MentionNodesOptions {
  readonly sourceId: string;
  readonly scope: InlineScope;
  readonly label?: string;
}

export const personMentionNodes = ({ sourceId, scope, label }: MentionNodesOptions) =>
  Option.match(Option.fromNullable(scope.context.people.get(sourceId)), {
    onNone: () => textNodes(atLabel(label ?? "someone"), scope.marks),
    onSome: (person): ReadonlyArray<JSONContent> =>
      person.memberId
        ? [personMentionNode(person.memberId, person.displayName)]
        : textNodes(atLabel(person.displayName), scope.marks),
  });

export const circleMentionNodes = ({ sourceId, scope, label }: MentionNodesOptions) =>
  Option.match(Option.fromNullable(scope.context.channels.get(sourceId)), {
    onNone: () => textNodes(`#${label ?? "channel"}`, scope.marks),
    onSome: (channel): ReadonlyArray<JSONContent> =>
      channel.teamId
        ? [
            makeMentionNode({
              itemType: "circle",
              id: MentionIdSchema.make(channel.teamId),
              text: channel.name,
              emoji: channel.emoji ?? null,
            }),
          ]
        : textNodes(`#${channel.name}`, scope.marks),
  });

interface LinkNodesOptions {
  readonly href: string;
  readonly marks: ReadonlyArray<JSONMark>;
  readonly label?: string;
}

export const linkNodes = ({ href, marks, label }: LinkNodesOptions) =>
  Option.match(linkMark(href), {
    onNone: () => textNodes(label ?? href, marks),
    onSome: (mark) => textNodes(label || href.replace(/^mailto:/i, ""), [...marks, mark]),
  });

export const customEmojiNodes = (name: string, context: ConvertContext) =>
  Option.map(
    Option.fromNullable(context.customEmoji?.get(name)),
    (emoji): ReadonlyArray<JSONContent> => [
      makeCustomEmojiNode({ id: emoji.id, name: emoji.name }),
    ],
  );
