// i18n-ignore-file: storybook fixtures standing in for API key names
import type { ApiKeyAccess } from "@reintersect/effect/schema";

export const API_KEY_STORY_MEMBER_ID = "cmao46f7y0000slj3wzgzqbb2";

const OTHER_MEMBER_ID = "g3fqi8eda9sbsg1jd437idum";
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

interface StoryApiKeyOptions {
  readonly id: string;
  readonly name: string;
  readonly access: ApiKeyAccess;
  readonly start: string;
  readonly createdDaysAgo: number;
  readonly lastUsedDaysAgo?: number;
  readonly expiresInDays?: number;
  readonly enabled?: boolean;
  readonly memberId?: string;
  readonly deletedDaysAgo?: number;
}

const storyApiKey = ({
  id,
  name,
  access,
  start,
  createdDaysAgo,
  lastUsedDaysAgo,
  expiresInDays,
  enabled = true,
  memberId = API_KEY_STORY_MEMBER_ID,
  deletedDaysAgo,
}: StoryApiKeyOptions) => ({
  id,
  name,
  start,
  prefix: "rei_",
  enabled,
  createdAt: NOW - createdDaysAgo * DAY,
  lastRequest: lastUsedDaysAgo === undefined ? null : NOW - lastUsedDaysAgo * DAY,
  expiresAt: expiresInDays === undefined ? null : NOW + expiresInDays * DAY,
  metadata: JSON.stringify({ access, memberId }),
  deletedAt: deletedDaysAgo === undefined ? null : NOW - deletedDaysAgo * DAY,
});

export type StoryApiKey = ReturnType<typeof storyApiKey>;

export const STORY_API_KEYS: ReadonlyArray<StoryApiKey> = [
  storyApiKey({
    id: "key-deploy",
    name: "Deployments",
    access: "readWrite",
    start: "rei_Xk2p",
    createdDaysAgo: 40,
    lastUsedDaysAgo: 0,
  }),
  storyApiKey({
    id: "key-reporting",
    name: "Weekly reporting",
    access: "read",
    start: "rei_9bQe",
    createdDaysAgo: 80,
    lastUsedDaysAgo: 6,
    expiresInDays: 10,
  }),
  storyApiKey({
    id: "key-sdk",
    name: "SDK prototype",
    access: "read",
    start: "rei_Lm4T",
    createdDaysAgo: 3,
  }),
  storyApiKey({
    id: "key-long",
    name: "Production deployment integration for the customer success workspace",
    access: "readWrite",
    start: "rei_7aRz",
    createdDaysAgo: 120,
    lastUsedDaysAgo: 2,
    expiresInDays: 245,
  }),
  storyApiKey({
    id: "key-expired",
    name: "Temporary migration",
    access: "readWrite",
    start: "rei_Qw81",
    createdDaysAgo: 200,
    lastUsedDaysAgo: 110,
    expiresInDays: -100,
  }),
  storyApiKey({
    id: "key-revoked",
    name: "Old Zapier hook",
    access: "read",
    start: "rei_hd0P",
    createdDaysAgo: 300,
    lastUsedDaysAgo: 150,
    enabled: false,
  }),
  storyApiKey({
    id: "key-deleted",
    name: "Deleted billing sync",
    access: "read",
    start: "rei_b1Ll",
    createdDaysAgo: 400,
    lastUsedDaysAgo: 320,
    enabled: false,
    deletedDaysAgo: 30,
  }),
  storyApiKey({
    id: "key-other-workspace",
    name: "Another workspace's key",
    access: "read",
    start: "rei_zz00",
    createdDaysAgo: 5,
    memberId: OTHER_MEMBER_ID,
  }),
];

export const STORY_INACTIVE_API_KEYS = STORY_API_KEYS.filter(
  ({ id }) => id === "key-expired" || id === "key-revoked",
);
