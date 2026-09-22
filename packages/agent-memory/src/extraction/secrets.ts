import { SECRET_KEY_NAME } from "@reintersect/effect/utils";
import { Array, pipe } from "effect";

const OMITTED = "[value omitted]";

const GIT_SHA_BEFORE = /(?:commit|sha|head)\W{0,12}$/iu;
const GIT_SHA_AFTER = /^\W{0,12}(?:commit|sha|head)/iu;
const GIT_SHA_CONTEXT_WINDOW = 40;

const isGitShaContext = (offset: number, match: string, text: string) => {
  const before = text.slice(Math.max(0, offset - GIT_SHA_CONTEXT_WINDOW), offset);
  const after = text.slice(offset + match.length, offset + match.length + GIT_SHA_CONTEXT_WINDOW);

  return GIT_SHA_BEFORE.test(before) || GIT_SHA_AFTER.test(after);
};

export interface SecretPattern {
  readonly name: string;
  readonly pattern: RegExp;
  readonly scrub: (match: string, offset: number, text: string) => string;
}

const omit = () => OMITTED;

export const SECRET_PATTERNS: ReadonlyArray<SecretPattern> = [
  {
    name: "connectionUrl",
    pattern:
      /\b(?:postgres(?:ql)?|redis|rediss|mongodb(?:\+srv)?|amqps?):\/\/[^\s:/@]+:[^\s@]+@/giu,
    scrub: (match) => `${match.slice(0, match.indexOf("://") + 3)}${OMITTED}@`,
  },
  {
    name: "bearerToken",
    pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{8,}={0,2}/gu,
    scrub: () => `Bearer ${OMITTED}`,
  },
  {
    name: "environmentAssignment",
    pattern: /\b[A-Z][A-Z0-9_]{2,}\s*=\s*(?:"[^"\n]*"|'[^'\n]*'|\S+)/gu,
    scrub: (match) => {
      const key = match.slice(0, match.indexOf("=")).trim();

      return SECRET_KEY_NAME.test(key) ? `${key}=${OMITTED}` : match;
    },
  },
  { name: "githubPersonalAccessToken", pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}/gu, scrub: omit },
  { name: "githubToken", pattern: /\bgh[pousr]_[A-Za-z0-9]{16,}/gu, scrub: omit },
  { name: "openAiKey", pattern: /\bsk-[A-Za-z0-9_-]{16,}/gu, scrub: omit },
  { name: "slackToken", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/gu, scrub: omit },
  { name: "awsAccessKeyId", pattern: /\bAKIA[A-Z0-9]{16}\b/gu, scrub: omit },
  {
    name: "jsonWebToken",
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)?/gu,
    scrub: omit,
  },
  {
    name: "longHexRun",
    pattern: /\b[0-9a-f]{40,}\b/giu,
    scrub: (match, offset, text) => (isGitShaContext(offset, match, text) ? match : OMITTED),
  },
];

export const scrubSecretShapes = (text: string) =>
  pipe(
    SECRET_PATTERNS,
    Array.reduce(text, (scrubbed, { pattern, scrub }) =>
      scrubbed.replace(pattern, (match: string, offset: number) => scrub(match, offset, scrubbed)),
    ),
  );

export const containsSecretShape = (text: string) => scrubSecretShapes(text) !== text;

export interface SecretScanEntity {
  readonly name: string;
}

export interface SecretScanRelation {
  readonly subjectName: string;
  readonly relation: string;
  readonly objectName: string;
}

export interface SecretScanTarget {
  readonly text: string;
  readonly entities: ReadonlyArray<SecretScanEntity>;
  readonly relations: ReadonlyArray<SecretScanRelation>;
}

export const secretScanFields = ({ entities, relations, text }: SecretScanTarget) => [
  text,
  ...Array.map(entities, ({ name }) => name),
  ...Array.flatMap(relations, ({ objectName, relation, subjectName }) => [
    subjectName,
    relation,
    objectName,
  ]),
];

export const containsMemorySecretShape = (target: SecretScanTarget) =>
  Array.some(secretScanFields(target), containsSecretShape);
