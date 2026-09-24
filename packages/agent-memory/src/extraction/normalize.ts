import { normalizeMemoryText } from "#store/contentHash";

const NON_SLUG_RUN = /[^a-z0-9]+/gu;
const SLUG_EDGES = /^-+|-+$/gu;

const CLARIFICATION_ROLE_SLUG_MAX_LENGTH = 32;

export const wordCount = (text: string) =>
  normalizeMemoryText(text).split(" ").filter(Boolean).length;

export const clarificationRoleSlug = (role: string) =>
  normalizeMemoryText(role)
    .toLowerCase()
    .replace(NON_SLUG_RUN, "-")
    .slice(0, CLARIFICATION_ROLE_SLUG_MAX_LENGTH)
    .replace(SLUG_EDGES, "");
