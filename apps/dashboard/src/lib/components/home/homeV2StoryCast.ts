// i18n-ignore-file: storybook fixtures for the real Home

export const NOW = Date.now();

export const MINUTE = 60_000;

export const HOUR = 60 * MINUTE;

export const AWAY_STARTED_AT = NOW - 15 * HOUR;

export const AWAY_ENDED_AT = NOW - 2 * MINUTE;

export const BACKEND = { id: "circle-backend", name: "Backend", emoji: "🛠️", slug: "backend" };

export const PRODUCT = { id: "circle-product", name: "Product", emoji: "🚀", slug: "product" };

export const PARTNERS = { id: "circle-partners", name: "Partners", emoji: "🤝", slug: "partners" };

export type StoryCircle = typeof BACKEND;

export const THEO = {
  id: "member-theo",
  user: { firstName: "Theo", lastName: "Walsh", image: null },
};

export const MAYA = {
  id: "member-maya",
  user: { firstName: "Maya", lastName: "Chen", image: null },
};

export const ADA = {
  id: "member-ada",
  user: { firstName: "Ada", lastName: "Byrne", image: null },
};

export const MIRA = {
  id: "member-mira",
  user: { firstName: "Mira", lastName: "Okafor", image: null },
};

export const KAI = {
  id: "member-story",
  user: { firstName: "Kai", lastName: "Lindqvist", image: null },
};

export type StoryPerson = typeof THEO;

export const PEOPLE: ReadonlyArray<StoryPerson> = [THEO, MAYA, ADA, MIRA, KAI];
