import type { Prisma } from "@reintersect/database";
import type { WebPageFailureValue } from "#schema/externalReferences/web";

export type WebFaviconRow = Prisma.WebFaviconModel;

export type WebPageRow = Prisma.WebPageModel & { readonly favicon: WebFaviconRow | null };

export type WebPageContentSource = "firecrawl" | "readability" | "pdf";

export interface SeedWebPageOptions {
  readonly normalizedUrl: string;
  readonly url: string;
  readonly title?: string | null;
  readonly publishedAt?: Date | null;
}

export interface WebPageCrawlMeta {
  readonly finalUrl: string | null;
  readonly canonicalUrl: string | null;
  readonly title: string | null;
  readonly description: string | null;
  readonly siteName: string | null;
  readonly ogType: string | null;
  readonly publishedAt: Date | null;
  readonly modifiedAt: Date | null;
  readonly author: string | null;
  readonly lang: string | null;
  readonly contentType: string | null;
}

export interface WebPageCrawlImage {
  readonly sourceUrl: string;
  readonly key: string | null;
  readonly width: number | null;
  readonly height: number | null;
}

export interface WebPageCrawlContent {
  readonly text: string;
  readonly source: WebPageContentSource;
  readonly truncated: boolean;
}

export interface RecordWebPageCrawlOptions {
  readonly id: string;
  readonly meta: WebPageCrawlMeta;
  readonly image?: WebPageCrawlImage | null;
  readonly faviconId?: string | null;
  readonly contentHash: string;
  readonly content?: WebPageCrawlContent;
}

export interface RecordWebPageFailureOptions {
  readonly id: string;
  readonly failure: WebPageFailureValue;
  readonly upstreamStatus?: number;
}

export interface StoredWebPageContent {
  readonly text: string;
  readonly source: WebPageContentSource;
  readonly version: number;
  readonly truncated: boolean;
  readonly summaryShort: string;
  readonly summaryText: string;
}

export interface WebPageContentHashOptions {
  readonly title: string | null;
  readonly description: string | null;
  readonly imageKey: string | null;
  readonly text: string | null;
}

export interface FannedOutWebReference {
  readonly organizationId: string;
  readonly externalRef: string;
}
