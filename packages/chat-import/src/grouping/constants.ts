import type { GroupingThresholds } from "./types.ts";

export const GROUPING_NEIGHBORS = 12;

export const HUB_MEMBER_SHARE = 0.25;

export const CATEGORY_EDGE_WEIGHT = 0.1;

export const BOT_FEED_MIN_SAMPLED_MESSAGES = 10;

export const BOT_FEED_MIN_BOT_SHARE = 0.9;

export const BOT_FEED_MAX_HUMAN_AUTHORS = 1;

export const COMPANY_WIDE_SHARE = 0.4;

export const COMPANY_WIDE_MIN_HUMANS = 15;

export const COMPANY_WIDE_TEAM_SHARE = 0.2;

export const COMPANY_WIDE_MISSED_TEAMS = 0.15;

export const CORE_COMMUNITY_MIN_SIZE = 3;

export const SMALL_WORKSPACE_GRAPH_NODES = 40;

export const COMMUNITY_COUNT_MAX = 80;

export const CHANNELS_PER_MIN_COMMUNITY = 60;

export const COMMUNITY_MAX_SHARE = 0.35;

export const LEIDEN_SEED = 42;

export const LEIDEN_SEED_RUNS = 3;

export const NAMING_BATCH_SIZE = 8;

export const NAMING_CHANNELS_PER_COMMUNITY = 15;

export const NAMING_NEIGHBORS_PER_COMMUNITY = 3;

export const ESCALATION_CANDIDATE_CIRCLES = 3;

export const PROBE_BUDGET = 600;

export const FRAGILE_CIRCLE_MAX_HUMANS = 5;

export const FOLD_NAME_SUPPORT_WEIGHT = 2;

export const REVIEW_VACATED_SEED_SHARE = 0.25;

export const REVIEW_AUDIENCE_FIT_FLOOR = 0.75;

export const REVIEW_FOLD_AUDIENCE_FIT_FLOOR = 0.5;

export const REVIEW_BROAD_AUDIENCE_RATIO = 3;

export const REVIEW_TEXT_ONLY_RIVAL_LEAD = 0.5;

export const CIRCLE_DESCRIPTION_MAX_WORDS = 20;

export const GROUPING_PROMPT_VERSION = "2026-10-03.2";

export const DEFAULT_GROUPING_THRESHOLDS: GroupingThresholds = {
  accept: 0.5,
  margin: 0.15,
  escalationConfidence: 0.6,
};
