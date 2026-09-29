import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";
import { isPollComplete, type PollAttrs, PollAttrsSchema } from "./attrs.ts";

const authoredPollNodes = (content: JSONContent | null | undefined): readonly JSONContent[] => {
  if (!content || content.type === "quote") return [];

  return [
    ...(content.type === "poll" ? [content] : []),
    ...(content.content ?? []).flatMap(authoredPollNodes),
  ];
};

const PollListSchema = Schema.Array(PollAttrsSchema).pipe(
  Schema.filter((polls) =>
    new Set(polls.map(({ id }) => id)).size === polls.length
      ? true
      : "Poll IDs must be unique in a document",
  ),
);

export const getPolls = (content: JSONContent | null | undefined): readonly PollAttrs[] =>
  Schema.decodeUnknownSync(PollListSchema)(authoredPollNodes(content).map(({ attrs }) => attrs));

export const hasIncompletePoll = (content: JSONContent | null | undefined) => {
  const nodes = authoredPollNodes(content);

  return (
    nodes.some(({ attrs }) => !isPollComplete(attrs)) ||
    new Set(nodes.map(({ attrs }) => attrs?.id)).size !== nodes.length
  );
};
