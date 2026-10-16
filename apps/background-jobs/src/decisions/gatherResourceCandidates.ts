import type { DecisionExternalResourceReference } from "@reintersect/decisions";
import type {
  ConnectorResourceLink,
  ConnectorResourceProviderValue,
} from "@reintersect/effect/schema";
import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import type { InlineResourceLink, ResolvedInlineResourceLink, ResourceRow } from "./types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { integrationToolkitSlug, parseGranolaDocumentRef } from "@reintersect/effect/schema";
import { storedGranolaNote } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Match, Option, pipe } from "effect";
import { referenceLink } from "#memory/referenceLink";

const LINKED_BOUND_BY = ["post", "tool", "write_back"] as const;

const RESOURCE_ROW_SELECT = {
  externalRef: true,
  provider: true,
  url: true,
  title: true,
  state: true,
  syncedAt: true,
  goneAt: true,
} satisfies Prisma.ConnectorResourceSelect;

const resourceProvider = (
  provider: ConnectorResourceProviderValue,
): Option.Option<DecisionExternalResourceReference["provider"]> =>
  Match.value(provider).pipe(
    Match.when("Web", () => Option.some("web" as const)),
    Match.when("Reintersect", () => Option.none()),
    Match.when("Integration", () => Option.none()),
    Match.orElse((nativeProvider) => Option.some(integrationToolkitSlug(nativeProvider))),
  );

interface CanonicalLinkOptions {
  readonly link: ConnectorResourceLink;
  readonly organizationId: string;
}

const canonicalLink = ({ link, organizationId }: CanonicalLinkOptions) =>
  Option.isNone(parseGranolaDocumentRef(link.externalRef))
    ? Effect.succeed(link)
    : storedGranolaNote({ organizationId, url: link.url }).pipe(
        Effect.map(
          Option.match({
            onNone: () => link,
            onSome: ({ externalRef }): ConnectorResourceLink => ({ ...link, externalRef }),
          }),
        ),
      );

interface LoadDecisionResourceCandidatesOptions {
  readonly connectedCircle: boolean;
  readonly organizationId: string;
  readonly postId: string;
  readonly projectedSegments: readonly ProjectedSegment[];
}

export const loadDecisionResourceCandidates = Effect.fn("decision.resourceCandidates")(function* ({
  connectedCircle,
  organizationId,
  postId,
  projectedSegments,
}: LoadDecisionResourceCandidatesOptions) {
  const db = yield* PrismaService;

  const inlineLinks = yield* Effect.forEach(
    Array.filterMap(projectedSegments, (segment): Option.Option<InlineResourceLink> => {
      if (segment.type === "externalReference") {
        return Option.some({ url: segment.attrs.url, attrs: segment.attrs });
      }
      if (segment.type === "text" && segment.href !== undefined) {
        return Option.some({ url: segment.href, attrs: null });
      }

      return Option.none();
    }),
    ({ url, attrs }) => {
      const candidateLink = referenceLink({
        appOrigins: [appUrl],
        form: attrs === null ? "link" : "chip",
        ...(attrs === null ? {} : { node: attrs }),
        url,
      });

      return Option.match(candidateLink, {
        onNone: () => Effect.succeed(Option.none<ResolvedInlineResourceLink>()),
        onSome: (link) =>
          canonicalLink({ link, organizationId }).pipe(
            Effect.map((canonical) => Option.some({ url, attrs, link: canonical })),
          ),
      });
    },
  ).pipe(Effect.map(Array.getSomes));
  const postRows = yield* db.postResource.findMany({
    where: { postId },
    select: {
      externalRef: true,
      provider: true,
      boundBy: true,
      dismissedAt: true,
      resource: { select: RESOURCE_ROW_SELECT },
    },
  });
  const dismissed = HashSet.fromIterable(
    pipe(
      postRows,
      Array.filter((item) => item.dismissedAt !== null),
      Array.map((item) => item.externalRef),
    ),
  );
  const linkedRows = Array.filter(
    postRows,
    (item) => item.dismissedAt === null && Array.contains(LINKED_BOUND_BY, item.boundBy),
  );
  const linkedRefs = HashSet.fromIterable(Array.map(linkedRows, (item) => item.externalRef));
  const inlineCandidates = pipe(
    inlineLinks,
    Array.filter(({ link }) => !HashSet.has(dismissed, link.externalRef)),
    Array.filterMap(({ url, attrs, link }) =>
      Option.map(resourceProvider(link.provider), (provider) => ({
        link,
        sourceUrl: url,
        provider,
        attrs,
        linkedToPost: HashSet.has(linkedRefs, link.externalRef),
      })),
    ),
  );
  const inlineRefs = HashSet.fromIterable(
    Array.map(inlineCandidates, ({ link }) => link.externalRef),
  );
  const linkedCandidates = pipe(
    linkedRows,
    Array.filter((item) => !(connectedCircle || HashSet.has(inlineRefs, item.externalRef))),
    Array.filterMap((item) =>
      Option.map(resourceProvider(item.provider), (provider) => ({
        link: { provider: item.provider, externalRef: item.externalRef, url: item.resource.url },
        provider,
        attrs: null,
        linkedToPost: true,
      })),
    ),
  );
  const candidates = Array.dedupeWith(
    [...inlineCandidates, ...linkedCandidates],
    (left, right) => left.link.externalRef === right.link.externalRef,
  );
  const rowsByRef = HashMap.fromIterable(
    Array.map(postRows, (item) => [item.externalRef, item.resource] as const),
  );
  const missingRefs = pipe(
    candidates,
    Array.filter(({ link }) => !HashMap.has(rowsByRef, link.externalRef)),
    Array.map(({ link }) => link.externalRef),
  );
  const fetchedRows = yield* Effect.if(missingRefs.length === 0, {
    onTrue: () => Effect.succeed([] as readonly ResourceRow[]),
    onFalse: () =>
      db.connectorResource.findMany({
        where: { organizationId, externalRef: { in: missingRefs } },
        select: RESOURCE_ROW_SELECT,
      }),
  });
  const allRows = HashMap.union(
    rowsByRef,
    HashMap.fromIterable(Array.map(fetchedRows, (item) => [item.externalRef, item] as const)),
  );
  return {
    dismissed,
    candidates: Array.map(candidates, (candidate) => ({
      candidate,
      row: HashMap.get(allRows, candidate.link.externalRef),
    })),
    inlineCount: inlineCandidates.length,
    linkedCount: linkedCandidates.length,
    refByUrl: HashMap.fromIterable(
      Array.map(inlineCandidates, ({ sourceUrl, link }) => [sourceUrl, link.externalRef] as const),
    ),
  };
});
