import type { ConnectorToolHit } from "./catalogIndex";
import { Array, HashSet, pipe } from "effect";

const SLUG_REFERENCE = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;

const TOOL_NAME_REFERENCE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g;

const REFERENCES_PER_TOOL = 10;

const RELATED_REFERENCE_LIMIT = 2;

const RELATED_OTHER_TOOLKIT_LIMIT = 1;

const matchesOf = (text: string, pattern: RegExp) =>
  Array.map(Array.fromIterable(text.matchAll(pattern)), (match) => match[0]);

const composioReferencesOf = (hit: ConnectorToolHit) => {
  const prefix = `${hit.toolkit.toUpperCase()}_`;

  return pipe(
    [
      ...matchesOf(hit.description, SLUG_REFERENCE),
      ...Array.map(
        matchesOf(hit.description, TOOL_NAME_REFERENCE),
        (name) => `${prefix}${name.toUpperCase()}`,
      ),
    ],
    Array.filter((slug) => slug.startsWith(prefix) && slug !== hit.slug),
    Array.dedupe,
    Array.take(REFERENCES_PER_TOOL),
  );
};

export const referencedSlugs = (hit: ConnectorToolHit) =>
  hit.source === "composio" ? composioReferencesOf(hit) : Array.empty<string>();

const slugsOf = (hits: ReadonlyArray<ConnectorToolHit>) =>
  HashSet.fromIterable(Array.map(hits, (hit) => hit.slug));

export interface ComposeRelatedOptions {
  readonly primary: ReadonlyArray<ConnectorToolHit>;
  readonly rest: ReadonlyArray<ConnectorToolHit>;
  readonly referenced: ReadonlyArray<ConnectorToolHit>;
  readonly limit: number;
}

export const composeRelated = ({ primary, rest, referenced, limit }: ComposeRelatedOptions) => {
  const shown = slugsOf(primary);
  const references = pipe(
    referenced,
    Array.filter((hit) => !HashSet.has(shown, hit.slug)),
    Array.take(RELATED_REFERENCE_LIMIT),
  );
  const referencedShown = slugsOf(references);
  const remaining = Array.filter(rest, (hit) => !HashSet.has(referencedShown, hit.slug));
  const primaryToolkits = HashSet.fromIterable(Array.map(primary, (hit) => hit.toolkit));
  const otherToolkit = pipe(
    remaining,
    Array.filter((hit) => !HashSet.has(primaryToolkits, hit.toolkit)),
    Array.take(RELATED_OTHER_TOOLKIT_LIMIT),
  );

  return pipe(
    [...references, ...otherToolkit, ...remaining],
    Array.dedupeWith((left, right) => left.slug === right.slug),
    Array.take(limit),
  );
};
