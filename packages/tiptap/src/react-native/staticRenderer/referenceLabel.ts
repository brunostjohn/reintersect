import { m } from "@reintersect/copy/messages";
import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { Match } from "effect";
import {
  type ExternalReferenceAttrs,
  externalReferenceLabel,
} from "#isomorphic/externalReference/attrs.ts";

const githubLabel = ({ url, identifier }: ExternalReferenceAttrs) => {
  const target = parseGithubReferenceUrl(url);
  return target?.kind === "file" ? target.path.slice(target.path.lastIndexOf("/") + 1) : identifier;
};

export const referenceLabel = (attrs: ExternalReferenceAttrs) =>
  Match.value(attrs.provider).pipe(
    Match.when("github", () => attrs.title ?? githubLabel(attrs)),
    Match.when("linear", () => attrs.title ?? attrs.identifier),
    Match.when("granola", () => attrs.title ?? m.editor_references_granola_chip_fallback()),
    Match.orElse(() => externalReferenceLabel(attrs)),
  );
