import type { ViewResources, ViewVideoResource } from "./types";
import { Array, Record } from "effect";

export const EMPTY_VIEWER_RESOURCES: ViewResources = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  screenStudio: {},
  calls: {},
};

const laterExpiry = (loaded: ViewVideoResource, incoming: ViewVideoResource) =>
  (incoming.expiresAt ?? 0) >= (loaded.expiresAt ?? 0) ? incoming : loaded;

const mergePage = (merged: ViewResources, page: ViewResources): ViewResources => ({
  files: { ...merged.files, ...page.files },
  videos: Record.union(merged.videos, page.videos, laterExpiry),
  customEmoji: { ...merged.customEmoji, ...page.customEmoji },
  mentions: { ...merged.mentions, ...page.mentions },
  quotes: { ...merged.quotes, ...page.quotes },
  references: { ...merged.references, ...page.references },
  referenceWhy: { ...merged.referenceWhy, ...page.referenceWhy },
  decisions: { ...merged.decisions, ...page.decisions },
  textReactions: { ...merged.textReactions, ...page.textReactions },
  slack: { ...merged.slack, ...page.slack },
  screenStudio: { ...merged.screenStudio, ...page.screenStudio },
  calls: { ...merged.calls, ...page.calls },
});

export const mergeViewerResources = (pages: ReadonlyArray<ViewResources>) =>
  Array.reduce(pages, EMPTY_VIEWER_RESOURCES, mergePage);
