import { createHash } from "node:crypto";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";

const WHITESPACE_RUN = /\s+/gu;
const MEMORY_LABEL = /^memory:\s*/iu;

export const MEMORY_CONTENT_HASH_LENGTH = 32;

export const normalizeMemoryText = (text: string) =>
  neutralizeSystemMetadataSentinel(text.normalize("NFKC").replace(WHITESPACE_RUN, " ").trim())
    .replace(MEMORY_LABEL, "")
    .trim();

export const memoryContentHash = (text: string) =>
  createHash("sha256")
    .update(normalizeMemoryText(text).toLowerCase())
    .digest("hex")
    .slice(0, MEMORY_CONTENT_HASH_LENGTH);

export const sameMemoryText = (left: { readonly text: string }, right: { readonly text: string }) =>
  memoryContentHash(left.text) === memoryContentHash(right.text);
