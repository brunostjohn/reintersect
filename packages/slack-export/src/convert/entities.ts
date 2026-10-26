import type { InlineScope } from "@reintersect/chat-import/tiptap";
import {
  atLabel,
  circleMentionNodes,
  linkNodes,
  personMentionNodes,
  textNodes,
  unescapeHtmlEntities,
} from "@reintersect/chat-import/tiptap";
import { Array, Option, pipe } from "effect";

export interface EntityLabels {
  readonly channels: ReadonlyMap<string, string>;
  readonly usergroups: ReadonlyMap<string, string>;
}

export interface EntityScope extends InlineScope {
  readonly labels: EntityLabels;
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
          (value) => [value.slice(prefix.length), unescapeHtmlEntities(label)] as const,
        ),
      ),
    );

  return { channels: labelsFor("#"), usergroups: labelsFor("!subteam^") };
};

interface EntityNodesOptions {
  readonly id: string;
  readonly scope: EntityScope;
  readonly label?: string;
}

export const channelNodes = ({ id, scope, label }: EntityNodesOptions) =>
  circleMentionNodes({ sourceId: id, scope, label: label ?? scope.labels.channels.get(id) });

export const usergroupNodes = ({ id, scope, label }: EntityNodesOptions) =>
  scope.context.people.has(id)
    ? personMentionNodes({ sourceId: id, scope, label })
    : textNodes(atLabel(label ?? scope.labels.usergroups.get(id) ?? "group"), scope.marks);

export const resolveEntity = (body: string, scope: EntityScope) => {
  const [head = "", ...rest] = body.split("|");
  const label = pipe(
    Option.liftPredicate(rest, Array.isNonEmptyReadonlyArray),
    Option.map((parts) => unescapeHtmlEntities(parts.join("|"))),
    Option.getOrUndefined,
  );

  if (head.startsWith("@")) return personMentionNodes({ sourceId: head.slice(1), scope, label });
  if (head.startsWith("#")) return channelNodes({ id: head.slice(1), scope, label });
  if (head.startsWith("!subteam^")) return usergroupNodes({ id: head.slice(9), scope, label });
  if (BROADCASTS.has(head)) return textNodes(`@${head.slice(1)}`, scope.marks);
  if (head.startsWith("!")) return textNodes(label ?? "", scope.marks);

  return linkNodes({ href: unescapeHtmlEntities(head), marks: scope.marks, label });
};
