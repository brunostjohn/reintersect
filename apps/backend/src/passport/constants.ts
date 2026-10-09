import type { PassportBand } from "#schema/passport";
import type { PassportRadiusRange } from "./types";
import { Duration } from "effect";

export const PASSPORT_MIN_NODES = 40;

export const PASSPORT_CACHE_TTL = Duration.minutes(10);

export const PASSPORT_ELIGIBLE_VERDICT_TTL = Duration.hours(24);

export const PASSPORT_INELIGIBLE_VERDICT_TTL = Duration.minutes(2);

export const PASSPORT_EDGE_LIMIT = 6000;

export const PASSPORT_EDGES_PER_NODE = 24;

export const PASSPORT_LEIDEN_NODE_LIMIT = 4000;

export const PASSPORT_DEGREE_SALIENCE_WEIGHT = 0.5;

export const PASSPORT_RELATION_PAIR_WEIGHT = 2;

export const PASSPORT_CO_MENTION_PAIR_WEIGHT = 1;

export const PASSPORT_COMMUNITY_SIZE_FLOOR = 8;

export const PASSPORT_COMMUNITY_SIZE_SHARE = 0.4;

export const PASSPORT_CLUSTER_MIN_SIZE = 3;

export const PASSPORT_CLUSTER_LIMIT = 11;

export const PASSPORT_AFFINITY_WEIGHTS = {
  mine: 1,
  circles: 0.25,
  unexplored: 0,
} satisfies Record<Exclude<PassportBand, "self">, number>;

export const PASSPORT_TERRITORY_CHAPTER_LIMIT = 3;

export const PASSPORT_TERRITORY_CHAPTER_MIN_AFFINITY = 0.12;

export const PASSPORT_PRIMARY_ANGLE = -Math.PI / 4;

export const PASSPORT_SECTOR_GAP = 0.012;

export const PASSPORT_SECTOR_MIN_SHARE = 0.03;

export const PASSPORT_SECTOR_PAD = 0.01;

export const PASSPORT_SECTOR_PAD_SHARE = 0.1;

export const PASSPORT_BAND_RADII = {
  mine: { min: 0.16, max: 0.4 },
  circles: { min: 0.44, max: 0.68 },
  unexplored: { min: 0.72, max: 0.96 },
} satisfies Record<Exclude<PassportBand, "self">, PassportRadiusRange>;

export const PASSPORT_DEPTH_SALIENCE_WEIGHT = 0.7;

export const PASSPORT_DEPTH_JITTER_WEIGHT = 0.3;

export const PASSPORT_SPAN_BASE = 0.004;

export const PASSPORT_SPAN_SALIENCE_SCALE = 0.05;

export const PASSPORT_SPAN_SALIENCE_EXPONENT = 1.5;

export const PASSPORT_SPAN_MAX_SECTOR_SHARE = 0.6;

export const PASSPORT_RELAXATION_PASSES = 48;

export const PASSPORT_RELAXATION_STALL_PASSES = 8;

export const PASSPORT_THICKNESS_BASE = 0.01;

export const PASSPORT_THICKNESS_SALIENCE_SCALE = 0.014;

export const PASSPORT_RELAXATION_ANGLE_MARGIN = 0.002;

export const PASSPORT_RELAXATION_RADIUS_MARGIN = 0.001;

export const PASSPORT_FLOAT_DECIMALS = 4;

export const PASSPORT_SHARED_CONVERSATION_LIMIT = 64;

export const PASSPORT_PEOPLE_LIMIT = 8;

export const PASSPORT_PEOPLE_SCORE_WEIGHTS = {
  conversations: 1,
  decisions: 1.5,
  calls: 1.5,
  directMessages: 1,
};

export const PASSPORT_WEEK_STARTS_ON = 1;

export const FNV1A32_OFFSET_BASIS = 0x81_1c_9d_c5;

export const FNV1A32_PRIME = 0x01_00_01_93;
