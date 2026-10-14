import type { JSONContent } from "@tiptap/core";
import {
  documentNode,
  paragraphNode,
  parseExternalReferenceUrl,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, String } from "effect";

const REFERENCE_TOKEN = /(\[ref:[^\]\s]+\])/u;
const REFERENCE_KEY = /^\[ref:([^\]\s]+)\]$/u;

const GITHUB_REPOSITORY = "https://github.com/reintersect/reintersect";
const LINEAR_WORKSPACE = "https://linear.app/reintersect/issue";

const referenceUrl = (key: string) => {
  const [provider, ...rest] = key.split(":");

  if (provider === "github" && rest[0] === "pr") return `${GITHUB_REPOSITORY}/pull/${rest[1]}`;
  if (provider === "github" && rest[0] === "issue") {
    return `${GITHUB_REPOSITORY}/issues/${rest[1]}`;
  }
  if (provider === "linear") return `${LINEAR_WORKSPACE}/${rest.join(":")}`;

  return undefined;
};

const referenceNode = (key: string) =>
  pipe(
    Option.fromNullable(referenceUrl(key)),
    Option.flatMap((url) => Option.fromNullable(parseExternalReferenceUrl(url))),
    Option.map((attrs): JSONContent => ({ type: "externalReference", attrs })),
  );

const inlineOf = (part: string) =>
  pipe(
    Option.fromNullable(REFERENCE_KEY.exec(part)?.[1]),
    Option.match({
      onNone: () => (String.isEmpty(part) ? Option.none() : Option.some(textNode(part))),
      onSome: referenceNode,
    }),
  );

export const scriptContent = (text: string): JSONContent =>
  documentNode([paragraphNode(Array.filterMap(text.split(REFERENCE_TOKEN), inlineOf))]);
