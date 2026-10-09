import type { StorySegmentKind } from "./types";

export const CHAPTER_MS: Readonly<Record<StorySegmentKind, number>> = {
  time_lapse: 7600,
  people: 8400,
  territory: 7600,
  decisions: 8400,
};

export const STORY_PEOPLE_LISTED = 5;

const PERSON_FIRST_MS = 450;

const PERSON_STAGGER_MS = 300;

export const PERSON_LAND_MS = 260;

export const personAppearMs = (rank: number) => PERSON_FIRST_MS + rank * PERSON_STAGGER_MS;

const TERRITORY_FIRST_MS = 500;

const TERRITORY_STAGGER_MS = 220;

export const territoryAppearMs = (rank: number) => TERRITORY_FIRST_MS + rank * TERRITORY_STAGGER_MS;

export const TERRITORY_BAR_AT_MS = 600;

export const DECISIONS_SWEEP_FROM_MS = 400;

export const DECISIONS_SWEEP_MS = 1700;

export const COUNT_FROM_MS = 300;

export const COUNT_MS = 1500;

export const PANEL_OUT_MS = 170;

export const PANEL_IN_MS = 280;

export const PANEL_RISE_PX = 10;
