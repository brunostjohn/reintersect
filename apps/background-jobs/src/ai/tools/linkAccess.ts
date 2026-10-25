import type { WebReferenceTarget } from "@reintersect/effect/schema";
import type { PairAudience } from "#ai/tools/audience";
import type { WebPageSection } from "#webPages/types";
import { PrismaService } from "@reintersect/database";
import { linkHostname } from "@reintersect/effect/links";
import { parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import { CurrentUser, WebReferences } from "@reintersect/effect/services";
import { Array, Effect, Either, Option } from "effect";
import { Audience, pairMessageWhere, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { webPageSections } from "#webPages/sections";

export const LINK_URL_DESCRIPTION =
  'Address of the web page: the identifier or url of a <Reference provider="web"> tag, or a link shared in this workspace.';

const INVALID_URL_NOTE = "That is not a web address Reintersect can read.";

const NOT_A_REFERENCE_NOTE =
  "This link is not a reference in this workspace, so Reintersect has not stored its page. Only pages someone shared in a conversation, reply, bookmark, or agent chat can be read.";

const PENDING_NOTE =
  "Reintersect is still reading this page. Try again later in the conversation, or work from the reference title until then.";

const GONE_NOTE = "This page is no longer available.";

const EMPTY_NOTE =
  "Reintersect stored no readable text for this page. It may be an image, a video, or a page that needs a sign-in.";

const LINK_PAGE_SELECT = {
  id: true,
  normalizedUrl: true,
  title: true,
  seedTitle: true,
  status: true,
  failure: true,
  fetchedAt: true,
  content: {
    select: {
      text: true,
      version: true,
      partCount: true,
      summaryShort: true,
      summaryText: true,
    },
  },
} as const;

export interface ReadableLink {
  readonly webPageId: string;
  readonly url: string;
  readonly title: string | undefined;
  readonly host: string;
  readonly fetchedAt: string | undefined;
  readonly summaryShort: string;
  readonly summaryText: string;
  readonly partCount: number;
  readonly text: string;
  readonly version: number;
}

const failedNote = (failure: string | null) =>
  `Reintersect could not read this page${failure === null ? "" : ` (${failure.replaceAll("_", " ")})`}.`;

const unreadyNote = Effect.fn("ai.links.unready")(function* (
  target: WebReferenceTarget,
  failure: Option.Option<string | null>,
) {
  const currentUser = yield* CurrentUser;
  const references = yield* WebReferences;

  return yield* references
    .resolve({ orgId: currentUser.orgId, target, trigger: "agent", requestedBy: currentUser })
    .pipe(
      Effect.as(Option.match(failure, { onNone: () => PENDING_NOTE, onSome: failedNote })),
      Effect.catchTags({
        ExternalReferenceNotFound: () => Effect.succeed(GONE_NOTE),
        ExternalReferenceUnavailable: () => Effect.succeed(PENDING_NOTE),
      }),
    );
});

interface SharedWithPairOptions {
  readonly externalRef: string;
  readonly pair: PairAudience;
}

const sharedWithPair = Effect.fn("ai.links.sharedWithPair")(function* ({
  externalRef,
  pair,
}: SharedWithPairOptions) {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const team = yield* readableCircleWhere(currentUser);
  const occurrence = yield* withSafeToolFailure(
    db.referenceOccurrence.findFirst({
      where: {
        organizationId: currentUser.orgId,
        externalRef,
        OR: [
          { post: { team } },
          { reply: { ...PUBLISHED_COMMENT, OR: [{ post: { team } }, { team }] } },
          { teamBookmark: { team } },
          { sourceKind: "direct_message", directMessage: pairMessageWhere(pair) },
        ],
      },
      select: { id: true },
    }),
  );

  return occurrence !== null;
});

const readableByAudience = (externalRef: string) =>
  Effect.flatMap(
    ToolAudience,
    Audience.$match({
      Caller: () => Effect.succeed(true),
      Circle: () => Effect.succeed(true),
      Pair: (pair) => sharedWithPair({ externalRef, pair }),
    }),
  );

export const loadReadableLink = Effect.fn("ai.links.load")(function* (url: string) {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const target = parseWebReferenceUrl(url.trim());

  if (target === undefined) return Either.left(INVALID_URL_NOTE);

  const externalRef = webRef(target.identifier);
  const resource = yield* withSafeToolFailure(
    db.connectorResource.findUnique({
      where: {
        organizationId_externalRef: { organizationId: currentUser.orgId, externalRef },
      },
      select: { provider: true, webPage: { select: LINK_PAGE_SELECT } },
    }),
  );

  if (resource === null || resource.provider !== "Web") return Either.left(NOT_A_REFERENCE_NOTE);
  if (!(yield* readableByAudience(externalRef))) return Either.left(NOT_A_REFERENCE_NOTE);

  const page =
    resource.webPage ??
    (yield* withSafeToolFailure(
      db.webPage.findUnique({
        where: { normalizedUrl: target.identifier },
        select: LINK_PAGE_SELECT,
      }),
    ));

  yield* Effect.annotateCurrentSpan({ "web_page.status": page?.status ?? "missing" });

  if (page === null || page.status === "Pending") {
    return Either.left(yield* unreadyNote(target, Option.none()));
  }
  if (page.status === "Failed") {
    return Either.left(yield* unreadyNote(target, Option.some(page.failure)));
  }
  if (page.content === null || page.content.text.trim().length === 0) {
    return Either.left(EMPTY_NOTE);
  }

  return Either.right<ReadableLink>({
    webPageId: page.id,
    url: page.normalizedUrl,
    title: page.title ?? page.seedTitle ?? undefined,
    host: linkHostname(page.normalizedUrl),
    fetchedAt: page.fetchedAt?.toISOString(),
    ...page.content,
  });
});

export const loadLinkSections = Effect.fn("ai.links.sections")(function* (link: ReadableLink) {
  const db = yield* PrismaService;

  const stored =
    link.partCount === 0
      ? []
      : yield* withSafeToolFailure(
          db.webPageContentPart.findMany({
            where: { webPageId: link.webPageId, version: link.version },
            orderBy: { index: "asc" },
            select: { index: true, label: true, text: true, charCount: true },
          }),
        );

  return Array.isNonEmptyReadonlyArray(stored)
    ? (stored satisfies ReadonlyArray<WebPageSection>)
    : webPageSections(link.text);
});
