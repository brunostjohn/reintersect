import type { DiscordJoinCircle, DiscordJoinInfo, DiscordJoinPreview } from "./types";
import { DiscordJoinNotFoundError } from "@reintersect/backend/client";
import { Array, Effect, Option } from "effect";

export const STORY_JOIN_TOKEN = "story-join-token";

export const storyJoinPage = (callbackCode?: string) => {
  const url = new URL(`https://app.reintersect.com/auth/join/${STORY_JOIN_TOKEN}`);

  if (callbackCode) url.searchParams.set("error", callbackCode);

  return {
    sveltekit_experimental: { state: { page: { url, params: { token: STORY_JOIN_TOKEN } } } },
  };
};

const squareMark = (initials: string, fill: string) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' fill='${fill}'/><text x='24' y='30' text-anchor='middle' font-family='sans-serif' font-weight='600' font-size='17' fill='white'>${initials}</text></svg>`;

export const STORY_SERVER_ICON = squareMark("HQ", "%230f766e");

export const STORY_WORKSPACE_LOGO = squareMark("A", "%2318181b");

export const STORY_PERSON_AVATAR = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' fill='%23f59e0b'/><circle cx='32' cy='26' r='12' fill='%23fff7ed'/><rect x='14' y='42' width='36' height='22' rx='11' fill='%23fff7ed'/></svg>`;

interface StoryInviteOptions {
  readonly logos?: boolean;
  readonly active?: boolean;
}

export const storyInvite = ({ logos = true, active = true }: StoryInviteOptions = {}) =>
  ({
    active,
    workspace: {
      name: "Acme",
      logoUrl: logos ? Option.some(STORY_WORKSPACE_LOGO) : Option.none(),
    },
    server: {
      name: "Acme HQ",
      iconUrl: logos ? Option.some(STORY_SERVER_ICON) : Option.none(),
    },
    admin: { name: "Maya", imageUrl: Option.none() },
  }) satisfies DiscordJoinInfo;

const STORY_CIRCLES: ReadonlyArray<DiscordJoinCircle> = [
  { name: "Engineering", emoji: "🛠️" },
  { name: "Design", emoji: "🎨" },
  { name: "General", emoji: "👋" },
  { name: "Launch room", emoji: "🚀" },
  { name: "Support", emoji: "🛟" },
  { name: "Growth", emoji: "🌱" },
  { name: "Hiring", emoji: "🤝" },
  { name: "Infra on call", emoji: "📟" },
  { name: "Research", emoji: "🔬" },
  { name: "Mobile", emoji: "📱" },
  { name: "Data", emoji: "📊" },
  { name: "Random", emoji: "🎲" },
  { name: "Partnerships with very long names", emoji: "🧩" },
  { name: "Docs", emoji: "📚" },
  { name: "Events", emoji: "🎟️" },
];

interface StoryMatchOptions {
  readonly circles: number;
  readonly messages: number;
  readonly avatar?: boolean;
}

export const storyMatch = ({ circles, messages, avatar = false }: StoryMatchOptions) =>
  ({
    _tag: "match",
    person: {
      displayName: "Jordan Okafor",
      avatarUrl: avatar ? Option.some(STORY_PERSON_AVATAR) : Option.none(),
    },
    messageCount: messages,
    circles: Array.take(STORY_CIRCLES, circles),
  }) satisfies DiscordJoinPreview;

export const storyMemberMatch = (options: StoryMatchOptions) =>
  ({
    ...storyMatch(options),
    _tag: "memberMatch",
    organizationId: "org-acme",
    slug: "acme",
  }) satisfies DiscordJoinPreview;

export const STORY_MEMBER_NO_DISCORD = {
  _tag: "memberNoDiscord",
  organizationId: "org-acme",
  slug: "acme",
} satisfies DiscordJoinPreview;

export const STORY_SIGNED_OUT = { _tag: "Nothing" };

export const STORY_SIGNED_IN = {
  _tag: "Partial",
  hasOrganizations: false,
  session: { activeOrganizationId: null },
  user: { id: "user-story-joiner", email: "jordan@example.com", firstName: null, lastName: null },
};

export const joinNotFound = () => Effect.fail(new DiscordJoinNotFoundError());
