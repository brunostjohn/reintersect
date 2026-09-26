import type { CustomEmojiAdapter, CustomEmojiRecord } from "@reintersect/tiptap-svelte";
import type { CustomEmojiStoreOptions } from "./types";
import { Array, Option } from "effect";
import { CustomEmojiStore } from "./customEmojiStore.svelte";

const STORY_CREATED_AT = Date.UTC(2026, 8, 1);

const STORY_TEAM_ID = "team-story-design";

const STORY_ORG_ID = "organization-story";

const svgDataUri = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`,
  )}`;

export const STORY_CUSTOM_EMOJI: ReadonlyArray<CustomEmojiRecord> = [
  {
    id: "emoji-1",
    name: "shipit",
    aliases: ["ship", "launch"],
    teamId: null,
    src: svgDataUri(
      '<circle cx="32" cy="32" r="28" fill="#773aed"/><path d="M20 36l12-18 12 18h-8v10h-8V36z" fill="#fff"/>',
    ),
    srcset: undefined,
    animated: false,
    colourMap: {
      backgroundStyle: ["#773aed", "#9068f7"],
      textStyle: "#ffffff",
      borderStyleReacted: ["#773aed"],
      borderStyleUnreacted: ["#c2b5fd"],
    },
    meaning: "Shipped and celebrating",
    caption: "A white arrow pointing up on a purple circle",
    addedByMemberId: "member-viewer",
    createdAt: STORY_CREATED_AT,
    deletedAt: null,
  },
  {
    id: "emoji-2",
    name: "party-parrot",
    aliases: ["parrot"],
    teamId: null,
    src: svgDataUri(
      '<circle cx="32" cy="32" r="28" fill="#16a34a"/><circle cx="40" cy="26" r="5" fill="#fff"/><path d="M14 40h30l-8 8H18z" fill="#facc15"/>',
    ),
    srcset: undefined,
    animated: true,
    colourMap: {
      backgroundStyle: ["#16a34a", "#facc15"],
      textStyle: "#ffffff",
      borderStyleReacted: ["#16a34a"],
      borderStyleUnreacted: ["#86efac"],
    },
    meaning: null,
    caption: "A parrot with a yellow beak on a green circle",
    addedByMemberId: "member-alex",
    createdAt: STORY_CREATED_AT,
    deletedAt: null,
  },
  {
    id: "emoji-3",
    name: "pixel-perfect",
    aliases: [],
    teamId: STORY_TEAM_ID,
    src: svgDataUri(
      '<rect x="8" y="8" width="48" height="48" rx="10" fill="#0ea5e9"/><rect x="20" y="20" width="24" height="24" fill="#fff"/>',
    ),
    srcset: undefined,
    animated: false,
    colourMap: {
      backgroundStyle: ["#0ea5e9", "#38bdf8"],
      textStyle: "#ffffff",
      borderStyleReacted: ["#0ea5e9"],
      borderStyleUnreacted: ["#7dd3fc"],
    },
    meaning: "Design review passed with no notes",
    caption: null,
    addedByMemberId: "member-priya",
    createdAt: STORY_CREATED_AT,
    deletedAt: null,
  },
  {
    id: "emoji-removed",
    name: "old-logo",
    aliases: [],
    teamId: null,
    src: svgDataUri('<circle cx="32" cy="32" r="28" fill="#dc2626"/>'),
    srcset: undefined,
    animated: false,
    colourMap: {
      backgroundStyle: ["#dc2626", "#f87171"],
      textStyle: "#ffffff",
      borderStyleReacted: ["#dc2626"],
      borderStyleUnreacted: ["#fca5a5"],
    },
    meaning: null,
    caption: null,
    addedByMemberId: "member-alex",
    createdAt: STORY_CREATED_AT,
    deletedAt: STORY_CREATED_AT + 1000,
  },
];

export const makeStoryCustomEmojiAdapter = (
  records: ReadonlyArray<CustomEmojiRecord> = STORY_CUSTOM_EMOJI,
): CustomEmojiAdapter => {
  const offered = Array.filter(records, (record) => record.deletedAt === null);

  return {
    loading: false,
    all: records,
    offered,
    byId: (id) => Option.getOrUndefined(Array.findFirst(records, (record) => record.id === id)),
    byName: (name) =>
      Option.getOrUndefined(
        Array.findFirst(
          offered,
          (record) => record.name === name || Array.contains(record.aliases, name),
        ),
      ),
    sourceOf: (record) =>
      record.teamId === null
        ? { kind: "workspace", orgId: STORY_ORG_ID, name: "Reintersect" }
        : { kind: "circle", teamId: record.teamId, name: "Design systems", emoji: "🎛️" },
    manageHref: () => undefined,
    imageResolver: (image) => image ?? undefined,
  };
};

export const STORY_CUSTOM_EMOJI_ROWS = Array.map(STORY_CUSTOM_EMOJI, (record) => ({
  id: record.id,
  organizationId: STORY_ORG_ID,
  teamId: record.teamId,
  addedByMemberId: record.addedByMemberId,
  name: record.name,
  activeName: record.deletedAt === null ? record.name : null,
  image: record.src,
  imageTransformedAt: null,
  imageAnimated: record.animated,
  colourMap: record.colourMap,
  meaning: record.meaning,
  caption: record.caption,
  captionedAt: record.caption === null ? null : record.createdAt,
  deletedAt: record.deletedAt,
  createdAt: record.createdAt,
  updatedAt: record.createdAt,
  aliases: Array.map(record.aliases, (name) => ({
    id: `${record.id}-alias-${name}`,
    organizationId: STORY_ORG_ID,
    customEmojiId: record.id,
    name,
    createdAt: record.createdAt,
  })),
}));

class StoryCustomEmojiStore extends CustomEmojiStore {
  override readonly imageResolver = (image?: string | null) => image ?? undefined;
}

export const makeStoryCustomEmojiStore = (options: () => CustomEmojiStoreOptions) =>
  new StoryCustomEmojiStore(options);
