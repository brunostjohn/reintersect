import type { ConvertContext, JSONContent, JSONMark } from "#types";
import {
  MentionIdSchema,
  makeMentionNode,
  personMentionNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { linkMark, textNodes, unescapeMrkdwn } from "./nodes.ts";

export interface EntityLabels {
  readonly channels: ReadonlyMap<string, string>;
  readonly usergroups: ReadonlyMap<string, string>;
}

export interface EntityScope {
  readonly context: ConvertContext;
  readonly labels: EntityLabels;
  readonly marks: ReadonlyArray<JSONMark>;
}

const LABELLED_ENTITY = /<(#C[A-Z0-9]+|!subteam\^[A-Z0-9]+)\|([^<>\n]+)>/g;

const BROADCASTS = new Set(["!here", "!channel", "!everyone"]);

export const entityLabelsFromText = (text: string): EntityLabels => {
  const matches = Array.fromIterable(text.matchAll(LABELLED_ENTITY));

  const labelsFor = (prefix: string) =>
    new Map(
      Array.filterMap(matches, ([, head = "", label = ""]) =>
        Option.map(
          Option.liftPredicate(head, (value) => value.startsWith(prefix)),
          (value) => [value.slice(prefix.length), unescapeMrkdwn(label)] as const,
        ),
      ),
    );

  return { channels: labelsFor("#"), usergroups: labelsFor("!subteam^") };
};

const withAt = (label: string) => (label.startsWith("@") ? label : `@${label}`);

export const personNodes = (userId: string, scope: EntityScope, label?: string) =>
  Option.match(Option.fromNullable(scope.context.people.get(userId)), {
    onNone: () => textNodes(withAt(label ?? "someone"), scope.marks),
    onSome: (person): ReadonlyArray<JSONContent> =>
      person.memberId
        ? [personMentionNode(person.memberId, person.displayName)]
        : textNodes(withAt(person.displayName), scope.marks),
  });

export const channelNodes = (channelId: string, scope: EntityScope, label?: string) =>
  Option.match(Option.fromNullable(scope.context.channels.get(channelId)), {
    onNone: () =>
      textNodes(`#${label ?? scope.labels.channels.get(channelId) ?? "channel"}`, scope.marks),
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

export const usergroupNodes = (usergroupId: string, scope: EntityScope, label?: string) =>
  textNodes(withAt(label ?? scope.labels.usergroups.get(usergroupId) ?? "group"), scope.marks);

export const linkNodes = (href: string, scope: EntityScope, label?: string) =>
  Option.match(linkMark(href), {
    onNone: () => textNodes(label ?? href, scope.marks),
    onSome: (mark) => textNodes(label || href.replace(/^mailto:/i, ""), [...scope.marks, mark]),
  });

export const resolveEntity = (body: string, scope: EntityScope) => {
  const [head = "", ...rest] = body.split("|");
  const label = pipe(
    Option.liftPredicate(rest, Array.isNonEmptyReadonlyArray),
    Option.map((parts) => unescapeMrkdwn(parts.join("|"))),
    Option.getOrUndefined,
  );

  if (head.startsWith("@")) return personNodes(head.slice(1), scope, label);
  if (head.startsWith("#")) return channelNodes(head.slice(1), scope, label);
  if (head.startsWith("!subteam^")) return usergroupNodes(head.slice(9), scope, label);
  if (BROADCASTS.has(head)) return textNodes(`@${head.slice(1)}`, scope.marks);
  if (head.startsWith("!")) return textNodes(label ?? "", scope.marks);

  return linkNodes(unescapeMrkdwn(head), scope, label);
};
