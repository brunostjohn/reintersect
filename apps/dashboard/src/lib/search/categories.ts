import type { PaletteIndex, SearchCategory, SearchCategoryDefinition, SearchKind } from "./types";
import { m } from "@reintersect/copy/messages";

export const CATEGORIES: readonly SearchCategoryDefinition[] = [
  {
    id: "everything",
    label: m.palette_category_everything(),
    kinds: [
      "post",
      "reply",
      "member",
      "circle",
      "decision",
      "file",
      "link",
      "slackMessage",
      "agentConversation",
      "action",
      "askAgent",
    ],
    meiliIndexes: [
      "posts",
      "comments",
      "members",
      "circles",
      "decisions",
      "assets",
      "assetParts",
      "links",
      "slackMessages",
    ],
  },
  {
    id: "conversations",
    label: m.palette_category_conversations(),
    kinds: ["post", "reply"],
    meiliIndexes: ["posts", "comments"],
  },
  { id: "people", label: m.common_labels_people(), kinds: ["member"], meiliIndexes: ["members"] },
  { id: "circles", label: m.common_labels_circles(), kinds: ["circle"], meiliIndexes: ["circles"] },
  {
    id: "decisions",
    label: m.palette_category_decisions(),
    kinds: ["decision"],
    meiliIndexes: ["decisions"],
  },
  {
    id: "files",
    label: m.palette_category_files(),
    kinds: ["file"],
    meiliIndexes: ["assets", "assetParts"],
  },
  { id: "links", label: m.palette_category_links(), kinds: ["link"], meiliIndexes: ["links"] },
  {
    id: "agentChats",
    label: m.palette_category_agent_chats(),
    kinds: ["agentConversation"],
    meiliIndexes: ["agentConversations"],
  },
];

export const parseCategoryParam = (value: string | null): SearchCategory => {
  const wanted = value?.trim().toLowerCase().replaceAll("_", "");
  const match = CATEGORIES.find((category) => category.id.toLowerCase() === wanted);

  return match?.id ?? "everything";
};

export const cycleCategory = (
  current: SearchCategory,
  direction: 1 | -1,
  available: readonly SearchCategoryDefinition[] = CATEGORIES,
): SearchCategory => {
  const index = available.findIndex((category) => category.id === current);
  const count = available.length;

  if (count === 0) return current;
  if (index === -1) return available[0].id;

  return available[(index + direction + count) % count].id;
};

export const categoryIncludesKind = (category: SearchCategory, kind: SearchKind) =>
  CATEGORIES.some((definition) => definition.id === category && definition.kinds.includes(kind));

export const visibleCategories = ({ agentsEnabled }: { agentsEnabled: boolean }) =>
  CATEGORIES.filter((category) => agentsEnabled || category.id !== "agentChats");

export const paletteIndexesFor = (
  category: SearchCategory,
  { memoryExtras }: { memoryExtras: boolean },
): readonly PaletteIndex[] => {
  const indexes = CATEGORIES.find((definition) => definition.id === category)?.meiliIndexes ?? [];

  return memoryExtras ? indexes : indexes.filter((index) => index !== "agentConversations");
};
