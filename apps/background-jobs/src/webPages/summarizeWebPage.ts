import type { DocumentSummaryPart } from "#jobs/summarizeDocument/types";
import type { WebPageSection } from "#webPages/types";
import { PrismaService } from "@reintersect/database";
import { linkHostname } from "@reintersect/effect/links";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { documentSummariesActive, generateDocumentSummary } from "#jobs/summarizeDocument/generate";
import { documentSummaryInput } from "#jobs/summarizeDocument/input";
import { localDocumentSummary } from "#jobs/summarizeDocument/tiny";
import { SearchSyncScheduler } from "#services/searchSync";
import { deriveWebPageParts } from "#webPages/deriveWebPageParts";

const SUMMARY_CONTENT_SELECT = {
  version: true,
  partCount: true,
  source: true,
  summarizedVersion: true,
  webPage: { select: { normalizedUrl: true, seedTitle: true, title: true } },
} as const;

const PART_SELECT = { index: true, label: true, text: true, charCount: true, version: true };

interface CurrentPartsOptions {
  readonly partCount: number;
  readonly version: number;
  readonly webPageId: string;
}

const currentParts = Effect.fn("webPages.summarize.parts")(function* ({
  partCount,
  version,
  webPageId,
}: CurrentPartsOptions) {
  const db = yield* PrismaService;

  const stored =
    partCount === 0
      ? []
      : yield* db.webPageContentPart.findMany({
          where: { webPageId },
          orderBy: { index: "asc" },
          select: PART_SELECT,
        });

  if (
    Array.isNonEmptyReadonlyArray(stored) &&
    Array.every(stored, (part) => part.version === version)
  ) {
    return stored;
  }

  const derived = yield* deriveWebPageParts(webPageId);

  return Option.match(derived, {
    onNone: () => Array.empty<WebPageSection>(),
    onSome: ({ sections }) => sections,
  });
});

const summaryPart = (section: WebPageSection): DocumentSummaryPart => ({
  charCount: section.charCount,
  index: section.index,
  kind: "Section",
  label: section.label,
  text: section.text,
});

const scheduleWorkspaceLinkSyncs = Effect.fn("webPages.summarize.linkSync")(function* (
  webPageId: string,
) {
  const db = yield* PrismaService;
  const searchSync = yield* SearchSyncScheduler;

  const references = yield* db.connectorResource.findMany({
    where: { webPageId, provider: "Web" },
    select: { organizationId: true, externalRef: true },
  });

  yield* Effect.forEach(
    references,
    (reference) =>
      searchSync.scheduleLinkSync(reference).pipe(
        logAndIgnoreFailure({
          label: "Could not schedule the link search sync for a summarised page",
          context: { organizationId: reference.organizationId },
        }),
      ),
    { discard: true },
  );
});

export const summarizeWebPage = Effect.fn("webPages.summarize")(function* (webPageId: string) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "web_page.id": webPageId });
  const stored = yield* db.webPageContent
    .findUnique({ where: { webPageId }, select: SUMMARY_CONTENT_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(stored)) {
    return yield* Effect.logInfo("Skipped a web page summary without content", { webPageId });
  }

  const content = stored.value;
  const parts = yield* currentParts({ ...content, webPageId });

  if (content.summarizedVersion >= content.version || !Array.isNonEmptyReadonlyArray(parts)) return;
  if (!(yield* documentSummariesActive)) return;

  const summaryParts = Array.map(parts, summaryPart);
  const page = content.webPage;
  const fileName =
    page.title || page.seedTitle || linkHostname(page.normalizedUrl) || page.normalizedUrl;
  const generated = yield* Option.match(localDocumentSummary(summaryParts), {
    onNone: () =>
      generateDocumentSummary({
        fileUploadId: webPageId,
        input: documentSummaryInput({
          fileName,
          mimeType: content.source === "pdf" ? "application/pdf" : "text/html",
          parts: summaryParts,
        }),
      }),
    onSome: Effect.succeed,
  });
  const { count } = yield* db.webPageContent.updateMany({
    where: { webPageId, version: content.version, summarizedVersion: { lt: content.version } },
    data: {
      summaryModel: generated.model,
      summaryShort: generated.shortSummary,
      summaryText: generated.summary,
      summarizedVersion: content.version,
    },
  });

  if (count === 0) {
    return yield* Effect.logInfo("Dropped a web page summary for a superseded version", {
      webPageId,
    });
  }

  yield* scheduleWorkspaceLinkSyncs(webPageId);
});
