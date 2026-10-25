export const OG_CARD_IDS = ["home", "about", "compare-slack", "integrations", "desktop"] as const;

export type OgCardId = (typeof OG_CARD_IDS)[number];

export const isOgCardId = (value: string): value is OgCardId =>
  OG_CARD_IDS.some((id) => id === value);
