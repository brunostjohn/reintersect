import type { JSONContent } from "@tiptap/core";
import {
  isSafeLinkHref,
  makeExternalReferenceNode,
  parseExternalReferenceUrl,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Match, Option, pipe } from "effect";

export const REPLAY_REFERENCE_PATTERN = String.raw`\[ref:[^\]\s]+\]`;

const REPLAY_GITHUB_REPOSITORY_URL = "https://github.com/acme/launch";
const REPLAY_LINEAR_ISSUE_URL = "https://linear.app/acme/issue";
const REFERENCE_SPAN = /(\s*)\[ref:([^\]\s]+)\](\s*)/g;
const REFERENCE_TOKEN = /^\[ref:([^\]\s]+)\]$/;
const REFERENCE_KEY = /^([a-z][a-z0-9-]*):(\S+)$/;
const GITHUB_TARGET = /^(pr|issue):([1-9]\d*)$/;

const githubReferenceUrl = (target: string) =>
  Option.map(
    Option.fromNullable(GITHUB_TARGET.exec(target)),
    ([, kind, number]) =>
      `${REPLAY_GITHUB_REPOSITORY_URL}/${kind === "pr" ? "pull" : "issues"}/${number}`,
  );

const externalReferenceNode = (url: Option.Option<string>) =>
  pipe(
    url,
    Option.flatMapNullable(parseExternalReferenceUrl),
    Option.map(makeExternalReferenceNode),
  );

const linkNode = (href: string) =>
  Option.map(Option.liftPredicate(href, isSafeLinkHref), (safe) =>
    textNode(safe, [{ type: "link", attrs: { href: safe } }]),
  );

const referenceKeyNode = (key: string) =>
  Option.flatMap(Option.fromNullable(REFERENCE_KEY.exec(key)), ([, provider, target = ""]) =>
    Match.value(provider).pipe(
      Match.when("github", () => externalReferenceNode(githubReferenceUrl(target))),
      Match.when("linear", () =>
        externalReferenceNode(Option.some(`${REPLAY_LINEAR_ISSUE_URL}/${target}`)),
      ),
      Match.when("url", () => linkNode(target)),
      Match.orElse(() => Option.none<JSONContent>()),
    ),
  );

export const replayReferenceNode = (segment: string) =>
  Option.flatMap(Option.fromNullable(REFERENCE_TOKEN.exec(segment)), ([, key = ""]) =>
    referenceKeyNode(key),
  );

export const withoutUnknownReferences = (line: string) =>
  line.replaceAll(REFERENCE_SPAN, (token, leading: string, key: string, trailing: string) =>
    Option.match(referenceKeyNode(key), {
      onSome: () => token,
      onNone: () => (leading === "" || trailing === "" ? "" : " "),
    }),
  );
