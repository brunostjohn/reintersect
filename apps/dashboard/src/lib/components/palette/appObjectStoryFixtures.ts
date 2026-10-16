import type { AppObjectSearchResult } from "$lib/search/types";
import { STORY_APP_INSTALL } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
import { resultKey } from "$lib/search/types";

export const STORY_APP_OBJECT_QUERY = "billing";

export const STORY_PALETTE_APP_INSTALLS = [STORY_APP_INSTALL];

export const STORY_APP_OBJECT: AppObjectSearchResult = {
  key: resultKey("appObject", "object-billing"),
  kind: "appObject",
  id: "object-billing",
  title: "Move invoices to the new billing ledger",
  context: STORY_APP_INSTALL.app.name,
  url: "https://hubble.example.com/releases/billing-ledger",
  subtitle: "Release 2026.10 · Ready for review",
  appId: STORY_APP_INSTALL.appId,
  appName: STORY_APP_INSTALL.app.name,
  appIconAssetId: null,
};

export const STORY_APP_OBJECT_WITH_ICON: AppObjectSearchResult = {
  ...STORY_APP_OBJECT,
  key: resultKey("appObject", "object-icon"),
  id: "object-icon",
  appIconAssetId: "story-app-icon",
};

export const STORY_APP_OBJECT_SUBTITLE_MATCH: AppObjectSearchResult = {
  ...STORY_APP_OBJECT,
  key: resultKey("appObject", "object-subtitle"),
  id: "object-subtitle",
  title: "Release gate for the EU region",
  subtitle: "Waiting on the billing sign-off",
  snippet: [
    { text: "Waiting on the ", highlighted: false },
    { text: "billing", highlighted: true },
    { text: " sign-off", highlighted: false },
  ],
};

export const STORY_APP_OBJECT_BODY_MATCH: AppObjectSearchResult = {
  ...STORY_APP_OBJECT,
  key: resultKey("appObject", "object-body"),
  id: "object-body",
  title: "Preview deploy for checkout",
  subtitle: null,
  snippet: [
    { text: "…the checkout preview reads billing totals from the new…", highlighted: false },
  ],
};

const federation = (score: number) => ({
  _federation: { indexUid: "appObjects", queriesPosition: 0, weightedRankingScore: score },
});

export const STORY_APP_OBJECT_HITS = [
  {
    id: STORY_APP_OBJECT.id,
    installId: STORY_APP_INSTALL.id,
    appId: STORY_APP_INSTALL.appId,
    kind: "release",
    externalId: "rel-2026-10",
    title: STORY_APP_OBJECT.title,
    subtitle: STORY_APP_OBJECT.subtitle,
    url: STORY_APP_OBJECT.url,
    updatedAt: 1_791_200_000,
    ...federation(0.81),
  },
  {
    id: STORY_APP_OBJECT_SUBTITLE_MATCH.id,
    installId: STORY_APP_INSTALL.id,
    appId: STORY_APP_INSTALL.appId,
    kind: "release",
    externalId: "rel-eu",
    title: STORY_APP_OBJECT_SUBTITLE_MATCH.title,
    subtitle: STORY_APP_OBJECT_SUBTITLE_MATCH.subtitle,
    url: "https://hubble.example.com/releases/eu-gate",
    updatedAt: 1_791_100_000,
    _matchesPosition: { subtitle: [{ start: 15, length: 7 }] },
    ...federation(0.74),
  },
  {
    id: "object-uninstalled",
    installId: "install-removed",
    appId: "app-removed",
    kind: "release",
    externalId: "rel-old",
    title: "Billing release from an app that was removed",
    subtitle: null,
    url: "https://removed.example.com/releases/old",
    updatedAt: 1_790_000_000,
    ...federation(0.7),
  },
];
