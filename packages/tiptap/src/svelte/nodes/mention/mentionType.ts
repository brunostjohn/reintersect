import type { Mentionable } from "#isomorphic/index.ts";

export type MentionDisplayType = Mentionable | "unknown";

export const normalizeMentionType = (type?: string | null): MentionDisplayType => {
  if (type === "person") return "person";
  if (type === "circle") return "circle";
  if (type === "post") return "post";
  return "unknown";
};
