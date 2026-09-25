const MEMBER_REFERENCE = /(?<![\w$.])(?:m|pwa)\.([a-z][a-z0-9_]*)/g;

const INDEX_REFERENCE = /(?<![\w$.])m\[\s*["'`]([^"'`]+)["'`]\s*\]/g;

export const referencesOf = (source: string) => [
  ...Array.from(source.matchAll(MEMBER_REFERENCE), (match) => match[1]),
  ...Array.from(source.matchAll(INDEX_REFERENCE), (match) => match[1]),
];
