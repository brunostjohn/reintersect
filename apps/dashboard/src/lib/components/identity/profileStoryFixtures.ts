// i18n-ignore-file: story fixture data, not product copy
import type { MemberProfileView } from "./types";

const svgBanner = (from: string, to: string, glow: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient><radialGradient id="r" cx="0.8" cy="0.2" r="0.6"><stop offset="0" stop-color="${glow}" stop-opacity="0.8"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs><rect width="500" height="200" fill="url(#g)"/><rect width="500" height="200" fill="url(#r)"/></svg>`,
  )}`;

export const STORY_BANNERS = {
  violet: { image: svgBanner("#4c1d95", "#a855f7", "#f0abfc"), accent: "#7c3aed" },
  teal: { image: svgBanner("#134e4a", "#14b8a6", "#99f6e4"), accent: "#0f766e" },
  sunset: { image: svgBanner("#9a3412", "#f59e0b", "#fde68a"), accent: "#ea580c" },
  broken: { image: "https://banner.invalid/missing-banner.png", accent: "#2563eb" },
} as const;

export type StoryBanner = keyof typeof STORY_BANNERS;

export const STORY_LINKS = [
  "https://github.com/adalovelace",
  "https://www.linkedin.com/in/ada-lovelace",
  "https://x.com/adalovelace",
  "https://analyticalengine.dev",
  "https://notes.analyticalengine.dev/notes/on-the-engine",
];

export const STORY_SHORT_BIO = "Designing how teams decide.\nBased in London, usually up early.";

export const STORY_LONG_BIO =
  "Leading design for onboarding, billing and the workspace switcher. Previously at two seed-stage teams.\n\nAsk me about type, maps or the history of computing.";

export const EMPTY_STORY_PROFILE: MemberProfileView = {
  bio: null,
  bannerImage: null,
  bannerAccent: null,
  links: [],
  phone: null,
  email: null,
  shareEmail: false,
};

interface StoryProfileOptions {
  readonly banner?: StoryBanner;
  readonly bio?: string;
  readonly links?: ReadonlyArray<string>;
  readonly contact?: boolean;
}

export const storyProfile = ({
  banner,
  bio,
  links = [],
  contact = false,
}: StoryProfileOptions): MemberProfileView => ({
  bio: bio ?? null,
  bannerImage: banner ? STORY_BANNERS[banner].image : null,
  bannerAccent: banner ? STORY_BANNERS[banner].accent : null,
  links,
  phone: contact ? "+44 20 7946 0018" : null,
  email: contact ? "ada@analyticalengine.dev" : null,
  shareEmail: contact,
});
