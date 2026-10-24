import type { JSONContent } from "@tiptap/core";
import type { CircleAgentRosterMember } from "./contextTypes";
import { isCuid } from "@paralleldrive/cuid2";
import {
  getMentionedPersonIds,
  mentionAttrsOption,
  personMentionNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, RegExp as EffectRegExp, HashSet, Option, Order, pipe, String } from "effect";

export const MAX_REPLY_MENTIONS = 3;

const MENTION_TAG = /<Mention\b([^<>]*?)\/?>(?:<\/Mention>)?/gi;

const TAG_ATTRIBUTE = /([A-Za-z]+)\s*=\s*"([^"]*)"/g;

const MARK_START = "\u{E000}";

const MARK_END = "\u{E001}";

const MARKED_MEMBER = /\u{E000}(\d+)\u{E001}/gu;

export interface ReplyMentionOptions {
  readonly roster: ReadonlyArray<CircleAgentRosterMember>;
  readonly askerMemberId: string;
}

interface MentionMatch {
  readonly index: number;
  readonly length: number;
  readonly member: CircleAgentRosterMember;
}

const unescapeAttribute = (value: string) =>
  value
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

const tagAttribute = (source: string, name: string) =>
  pipe(
    Array.fromIterable(source.matchAll(TAG_ATTRIBUTE)),
    Array.findFirst(([, key]) => key?.toLowerCase() === name),
    Option.flatMap(([, , value]) => Option.fromNullable(value)),
    Option.map(unescapeAttribute),
  );

const mentionable = ({ roster, askerMemberId }: ReplyMentionOptions) =>
  Array.filter(roster, ({ memberId }) => memberId !== askerMemberId);

export const markMentionTags = (markdown: string, options: ReplyMentionOptions) =>
  markdown.replace(MENTION_TAG, (_tag, source: string) => {
    const person = Option.exists(tagAttribute(source, "type"), (type) => type === "person");
    const position = Option.flatMap(tagAttribute(source, "id"), (memberId) =>
      Array.findFirstIndex(options.roster, (candidate) => candidate.memberId === memberId),
    );
    const member = Option.flatMap(position, (at) => Array.get(options.roster, at));
    const mentioned = Option.filter(
      position,
      () => person && Option.exists(member, ({ memberId }) => memberId !== options.askerMemberId),
    );

    return Option.match(mentioned, {
      onSome: (at) => `${MARK_START}${at}${MARK_END}`,
      onNone: () =>
        pipe(
          tagAttribute(source, "label"),
          Option.orElse(() => Option.map(member, ({ name }) => name)),
          Option.orElse(() =>
            Option.filter(tagAttribute(source, "id"), (id) => String.isNonEmpty(id) && !isCuid(id)),
          ),
          Option.getOrElse(() => ""),
        ),
    });
  });

const markedMatches = (text: string, roster: ReadonlyArray<CircleAgentRosterMember>) =>
  Array.filterMap(Array.fromIterable(text.matchAll(MARKED_MEMBER)), (match) =>
    Option.map(Array.get(roster, Number(match[1])), (member) => ({
      index: match.index,
      length: match[0].length,
      member,
    })),
  );

const uniquelyNamed = (members: ReadonlyArray<CircleAgentRosterMember>) =>
  Array.filter(
    members,
    (member) =>
      Array.filter(
        members,
        ({ name }) => String.toLowerCase(name) === String.toLowerCase(member.name),
      ).length === 1,
  );

const namedMatches = (text: string, options: ReplyMentionOptions) => {
  const named = pipe(
    uniquelyNamed(mentionable(options)),
    Array.sort(
      Order.reverse(
        Order.mapInput(Order.number, ({ name }: CircleAgentRosterMember) => name.length),
      ),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(named)) return [];

  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}@])@(${Array.map(named, ({ name }) => EffectRegExp.escape(name)).join("|")})(?![\\p{L}\\p{N}])`,
    "giu",
  );

  return Array.filterMap(Array.fromIterable(text.matchAll(pattern)), (match) =>
    Option.map(
      Array.findFirst(
        named,
        ({ name }) => String.toLowerCase(name) === String.toLowerCase(match[1] ?? ""),
      ),
      (member): MentionMatch => ({ index: match.index, length: match[0].length, member }),
    ),
  );
};

const textPiece = (source: JSONContent, text: string) =>
  text.length === 0 ? [] : [{ ...source, text }];

interface MentionPiecesOptions {
  readonly source: JSONContent;
  readonly text: string;
  readonly mentions: ReplyMentionOptions;
}

const mentionPieces = ({ source, text, mentions }: MentionPiecesOptions) => {
  const matches = pipe(
    [...markedMatches(text, mentions.roster), ...namedMatches(text, mentions)],
    Array.sort(Order.mapInput(Order.number, ({ index }: MentionMatch) => index)),
  );
  const pieces = Array.reduce(
    matches,
    { cursor: 0, nodes: Array.empty<JSONContent>() },
    ({ cursor, nodes }, match) =>
      match.index < cursor
        ? { cursor, nodes }
        : {
            cursor: match.index + match.length,
            nodes: [
              ...nodes,
              ...textPiece(source, text.slice(cursor, match.index)),
              personMentionNode(match.member.memberId, match.member.name),
            ],
          },
  );

  return [...pieces.nodes, ...textPiece(source, text.slice(pieces.cursor))];
};

const unmarked = (text: string, roster: ReadonlyArray<CircleAgentRosterMember>) =>
  text.replace(MARKED_MEMBER, (_mark, position: string) =>
    Option.getOrElse(
      Option.map(Array.get(roster, Number(position)), ({ name }) => name),
      () => "",
    ),
  );

export const mentionTagsAsText = (markdown: string, options: ReplyMentionOptions) =>
  unmarked(markMentionTags(markdown, options), options.roster);

const hasMark = (node: JSONContent, type: string) =>
  Array.some(node.marks ?? [], (mark) => mark.type === type);

interface MentionChildOptions {
  readonly child: JSONContent;
  readonly literal: boolean;
  readonly mentions: ReplyMentionOptions;
}

const mentionChild = ({
  child,
  literal,
  mentions,
}: MentionChildOptions): ReadonlyArray<JSONContent> => {
  if (child.type !== "text" || child.text === undefined) {
    return [withMentionNodes(child, mentions)];
  }

  if (literal || hasMark(child, "code") || hasMark(child, "link")) {
    return textPiece(child, unmarked(child.text, mentions.roster));
  }

  return mentionPieces({ source: child, text: child.text, mentions });
};

const withMentionNodes = (node: JSONContent, options: ReplyMentionOptions): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.flatMap(node.content, (child) =>
          mentionChild({ child, literal: node.type === "codeBlock", mentions: options }),
        ),
      };

const demotedMention = (node: JSONContent, allowed: HashSet.HashSet<string>) =>
  pipe(
    mentionAttrsOption(node.attrs),
    Option.filter((attrs) => node.type === "mention" && attrs.itemType === "person"),
    Option.filter(({ id }) => !HashSet.has(allowed, id)),
    Option.map(({ text }) => textPiece({ type: "text" }, text ?? "")),
  );

const demoted = (node: JSONContent, allowed: HashSet.HashSet<string>): ReadonlyArray<JSONContent> =>
  Option.getOrElse(demotedMention(node, allowed), () => [
    node.content === undefined
      ? node
      : { ...node, content: Array.flatMap(node.content, (child) => demoted(child, allowed)) },
  ]);

export const withReplyMentions = (document: JSONContent, options: ReplyMentionOptions) => {
  const mentioned = withMentionNodes(document, options);
  const allowed = HashSet.fromIterable(
    Array.take(getMentionedPersonIds(mentioned), MAX_REPLY_MENTIONS),
  );

  return {
    ...mentioned,
    content: Array.flatMap(mentioned.content ?? [], (child) => demoted(child, allowed)),
  };
};

export interface LimitPersonMentionsOptions {
  readonly allowedMemberIds: ReadonlyArray<string>;
  readonly cap: number;
}

export const limitPersonMentions = (
  document: JSONContent,
  { allowedMemberIds, cap }: LimitPersonMentionsOptions,
) => {
  const allowed = HashSet.fromIterable(
    pipe(
      getMentionedPersonIds(document),
      Array.filter((memberId) => Array.contains(allowedMemberIds, memberId)),
      Array.take(cap),
    ),
  );

  return {
    ...document,
    content: Array.flatMap(document.content ?? [], (child) => demoted(child, allowed)),
  };
};
