import type { JSONContent } from "@tiptap/core";
import { ReferenceKeySchema } from "@reintersect/chat-structuring/contract";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import {
  getExternalReferenceAttrs,
  getLinkHrefs,
  getMentionedPersonIds,
  plainTextFromContent,
} from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, pipe, Schema } from "effect";

const MESSAGE_TEXT_MAX = 40_000;

export interface ReferenceSource {
  readonly provider: string;
  readonly identifier: string;
  readonly url: string;
}

const githubKey = ({ url, identifier }: ReferenceSource) =>
  pipe(
    Option.fromNullable(parseGithubReferenceUrl(url)),
    Option.flatMap((parsed) =>
      Match.value(parsed).pipe(
        Match.when({ kind: "pull_request" }, ({ number }) => Option.some(`github:pr:${number}`)),
        Match.when({ kind: "issue" }, ({ number }) => Option.some(`github:issue:${number}`)),
        Match.orElse(() => Option.none<string>()),
      ),
    ),
    Option.getOrElse(() => `github:${identifier}`),
  );

export const referenceKey = (source: ReferenceSource) =>
  Match.value(source.provider.toLowerCase()).pipe(
    Match.when("github", () => githubKey(source)),
    Match.when("web", () => `url:${normalizeLinkUrl(source.url)}`),
    Match.orElse((provider) => `${provider}:${source.identifier}`),
  );

export const validReferenceKeys = (keys: ReadonlyArray<string>) =>
  Array.dedupe(Array.filter(keys, Schema.is(ReferenceKeySchema)));

export const contentReferences = (content: JSONContent) =>
  validReferenceKeys([
    ...Array.map(getExternalReferenceAttrs(content), referenceKey),
    ...Array.map(getLinkHrefs(content), (href) => `url:${normalizeLinkUrl(href)}`),
  ]);

const codePointHead = (text: string, max: number) =>
  Array.join(Array.take(Array.fromIterable(text), max), "");

export const contentText = (content: JSONContent, references: ReadonlyArray<string>) =>
  codePointHead(
    Array.join(
      Array.filter(
        [plainTextFromContent(content), ...Array.map(references, (key) => `[ref:${key}]`)],
        (part) => part !== "",
      ),
      " ",
    ),
    MESSAGE_TEXT_MAX,
  );

export const contentFacts = (content: JSONContent) => {
  const references = contentReferences(content);

  return {
    text: contentText(content, references),
    mentions: getMentionedPersonIds(content),
    references,
  };
};
