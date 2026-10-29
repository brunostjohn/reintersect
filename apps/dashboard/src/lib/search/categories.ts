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
      "story",
      "file",
      "link",
      "importedMessage",
      "directMessage",
      "appObject",
      "agentConversation",
      "call",
      "callTurn",
      "action",
      "askAgent",
    ],
    meiliIndexes: [
      "posts",
      "comments",
      "members",
      "circles",
      "decisions",
      "stories",
      "assets",
      "assetParts",
      "agentConversations",
      "links",
      "importedMessages",
      "directMessages",
      "calls",
      "appObjects",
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
    id: "stories",
    label: m.palette_category_stories(),
    kinds: ["story"],
    meiliIndexes: ["stories"],
  },
  {
    id: "files",
    label: m.palette_category_files(),
    kinds: ["file"],
    meiliIndexes: ["assets", "assetParts"],
  },
  {
    id: "calls",
    label: m.palette_category_calls(),
    kinds: ["call", "callTurn"],
    meiliIndexes: ["calls"],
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

interface VisibleCategoriesOptions {
  agentsEnabled: boolean;
  callsEnabled: boolean;
}

export const visibleCategories = ({ agentsEnabled, callsEnabled }: VisibleCategoriesOptions) =>
  CATEGORIES.filter(
    ({ id }) => (agentsEnabled || id !== "agentChats") && (callsEnabled || id !== "calls"),
  );

interface PaletteIndexGates {
  memoryExtras: boolean;
  callsEnabled: boolean;
  directMessagesEnabled: boolean;
  appObjects?: boolean;
}

export const paletteIndexesFor = (
  category: SearchCategory,
  { memoryExtras, callsEnabled, directMessagesEnabled, appObjects = false }: PaletteIndexGates,
): readonly PaletteIndex[] =>
  (CATEGORIES.find((definition) => definition.id === category)?.meiliIndexes ?? []).filter(
    (index) =>
      (memoryExtras || index !== "agentConversations") &&
      (callsEnabled || index !== "calls") &&
      (directMessagesEnabled || index !== "directMessages") &&
      (appObjects || index !== "appObjects"),
  );
