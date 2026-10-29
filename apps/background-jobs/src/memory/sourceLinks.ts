import type { Prisma } from "@reintersect/database";
import type {
  ConnectorResourceProviderValue,
  ExternalReferenceDetails,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import {
  classifyReferenceUrl,
  parseConnectorResourceUrl,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema";
import { type StoredWebPageContent, WebPages } from "@reintersect/effect/services";
import { shareUrl } from "@reintersect/effect/utils";
import { externalReferenceText, parseExternalReferenceUrl } from "@reintersect/tiptap/isomorphic";
import {
  getExternalReferenceAttrs,
  getLinkHrefs,
} from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { integrationReferenceLink } from "#memory/referenceLink";

export const MEMORY_LINK_EXCERPT_MAX_CHARS = 1000;
export const MEMORY_MESSAGE_LINKS_MAX = 4;
export const MEMORY_MESSAGE_LINKS_MAX_CHARS = 4000;

export const MEMORY_LINK_BLOCK_HEADER = "[links shared with this message]";

const MEMORY_LINK_ABOUT_MAX_CHARS = 400;
const TRUNCATION_MARKER = " [truncated]";
const LINE_SEPARATOR = "\n";
const BLOCK_SEPARATOR = "\n\n";
const WEB_PAGE_READ_CONCURRENCY = 4;

export interface MemoryLinkedRecord {
  readonly about: string | null;
  readonly connectorResourceId: string;
  readonly excerpt: string | null;
  readonly externalRef: string;
  readonly heading: string;
  readonly kind: string | null;
  readonly publicContent: boolean;
  readonly publicHeading: string;
  readonly site: string | null;
  readonly source: string | null;
  readonly url: string;
}

export const sharedLinkedRecord = (record: MemoryLinkedRecord): MemoryLinkedRecord =>
  record.publicContent
    ? record
    : { ...record, about: null, excerpt: null, heading: record.publicHeading };

export interface MemoryLinkedRecordText {
  readonly connectorResourceId: string;
  readonly externalRef: string;
  readonly externalUrl: string;
  readonly text: string;
}

export interface RenderedLinkBlock {
  readonly block: string;
  readonly linked: ReadonlyArray<MemoryLinkedRecordText>;
}

const clipField = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, limit)}${TRUNCATION_MARKER}`;

const labelledLine = (label: string, value: string | null, limit: number) => {
  const text = (value ?? "").trim();

  return text.length === 0 ? [] : [`${label}: ${clipField(text, limit)}`];
};

const recordLines = (record: MemoryLinkedRecord) => [
  record.heading,
  ...labelledLine("kind", record.kind, MEMORY_LINK_ABOUT_MAX_CHARS),
  ...labelledLine("site", record.site, MEMORY_LINK_ABOUT_MAX_CHARS),
  ...labelledLine("source", record.source, MEMORY_LINK_ABOUT_MAX_CHARS),
  ...labelledLine("about", record.about, MEMORY_LINK_ABOUT_MAX_CHARS),
  ...labelledLine("excerpt", record.excerpt, MEMORY_LINK_EXCERPT_MAX_CHARS),
];

export const renderLinkBlock = (records: ReadonlyArray<MemoryLinkedRecord>) => {
  const groups = Array.map(Array.take(records, MEMORY_MESSAGE_LINKS_MAX), (record) => ({
    record,
    text: Array.join(recordLines(record), LINE_SEPARATOR),
  }));
  const fitting = Array.reduce(
    groups,
    { chars: MEMORY_LINK_BLOCK_HEADER.length, kept: Array.empty<(typeof groups)[number]>() },
    (budget, group) => {
      const chars = budget.chars + LINE_SEPARATOR.length + group.text.length;

      return chars > MEMORY_MESSAGE_LINKS_MAX_CHARS
        ? budget
        : { chars, kept: Array.append(budget.kept, group) };
    },
  ).kept;

  return {
    block: Array.isEmptyReadonlyArray(fitting)
      ? ""
      : pipe(
          fitting,
          Array.map(({ text }) => text),
          Array.prepend(MEMORY_LINK_BLOCK_HEADER),
          Array.join(LINE_SEPARATOR),
        ),
    linked: Array.map(fitting, ({ record, text }) => ({
      connectorResourceId: record.connectorResourceId,
      externalRef: record.externalRef,
      externalUrl: record.url,
      text,
    })),
  };
};

export const withLinkBlock = (body: string, rendered: RenderedLinkBlock) => {
  if (rendered.block.length === 0) return body;

  const text = body.trim();

  return text.length === 0 ? rendered.block : `${text}${BLOCK_SEPARATOR}${rendered.block}`;
};

const MEMORY_LINK_RECORD_SELECT = {
  id: true,
  provider: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  state: true,
  authorLogin: true,
  authorName: true,
  authorAvatarUrl: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
  details: true,
  syncedAt: true,
  webPageId: true,
} satisfies Prisma.ConnectorResourceSelect;

const PROVIDER_SOURCES = {
  Github: "GitHub",
  Linear: "Linear",
  Granola: "Granola",
  Web: null,
  Reintersect: "Reintersect",
  Integration: null,
} as const satisfies Record<ConnectorResourceProviderValue, string | null>;

const REINTERSECT_KINDS = {
  post: "conversation",
  message: "message",
  decision: "decision",
  agent: "agent chat",
  call: "call",
  story: "story",
  person: "person",
  circle: "circle",
};

const kindOf = (details: ExternalReferenceDetails) =>
  Match.value(details)
    .pipe(
      Match.discriminatorsExhaustive("provider")({
        github: ({ kind }) => kind,
        linear: ({ kind }) => kind ?? "issue",
        granola: () => "meeting notes",
        web: () => "page",
        reintersect: ({ kind }) => REINTERSECT_KINDS[kind],
        integration: ({ kind }) => kind,
      }),
    )
    .replaceAll("_", " ");

const siteOf = (details: ExternalReferenceDetails) =>
  details.provider === "web" ? (details.siteName ?? details.host) : null;

interface ReferenceOccurrence {
  readonly externalRef: string;
  readonly heading: (title: string) => string;
  readonly publicHeading: string;
}

const attrsLink = (attrs: ExternalReferenceAttrs) => {
  if (attrs.provider === "integration") return integrationReferenceLink(attrs);

  const classified = classifyReferenceUrl(attrs.url, { shareOrigins: [shareUrl] });

  return classified._tag === "skip" ? Option.none() : Option.some(classified.link);
};

const occurrencesIn = (content: JSONContent): ReadonlyArray<ReferenceOccurrence> =>
  Array.dedupeWith(
    [
      ...Array.filterMap(getExternalReferenceAttrs(content), (attrs) =>
        Option.map(attrsLink(attrs), ({ externalRef }) => ({
          externalRef,
          heading: () => externalReferenceText(attrs),
          publicHeading: externalReferenceText(
            attrs.provider === "reintersect" ? { ...attrs, title: null } : attrs,
          ),
        })),
      ),
      ...Array.filterMap(getLinkHrefs(content), (href) =>
        Option.map(parseConnectorResourceUrl(href), ({ externalRef }) => {
          const parsed = Option.fromNullable(parseExternalReferenceUrl(href));

          return {
            externalRef,
            heading: (title: string) =>
              Option.match(parsed, {
                onNone: () => `${title} (${href})`,
                onSome: (attrs) => externalReferenceText({ ...attrs, title: title || null }),
              }),
            publicHeading: Option.match(parsed, {
              onNone: () => href,
              onSome: (attrs) => externalReferenceText({ ...attrs, title: null }),
            }),
          };
        }),
      ),
    ],
    (left, right) => left.externalRef === right.externalRef,
  );

const pageExcerpt = (content: StoredWebPageContent) => {
  const summary = pipe(
    [content.summaryShort, content.summaryText],
    Array.map((text) => text.trim()),
    Array.filter((text) => text.length > 0),
    Array.join(" "),
  );

  return summary.length > 0 ? summary : content.text;
};

export interface MemoryLinkContent {
  readonly content: JSONContent;
  readonly key: string;
}

export interface LoadPostLinksOptions {
  readonly contents: ReadonlyArray<MemoryLinkContent>;
  readonly organizationId: string;
  readonly postId: string;
}

export const loadPostLinks = Effect.fn("memory.sourceLinks.loadPost")(function* ({
  contents,
  organizationId,
  postId,
}: LoadPostLinksOptions) {
  const db = yield* PrismaService;
  const webPages = yield* WebPages;

  const occurrencesByContent = Array.map(
    contents,
    ({ content, key }) => [key, occurrencesIn(content)] as const,
  );
  const bindings = Array.some(occurrencesByContent, ([, found]) =>
    Array.isNonEmptyReadonlyArray(found),
  )
    ? yield* db.postResource.findMany({
        where: {
          organizationId,
          postId,
          boundBy: "post",
          dismissedAt: null,
          resource: { restricted: false },
        },
        select: { resource: { select: MEMORY_LINK_RECORD_SELECT } },
      })
    : [];
  const recordsByRef = HashMap.fromIterable(
    Array.map(bindings, ({ resource }) => [resource.externalRef, resource] as const),
  );
  const matched = Array.map(occurrencesByContent, ([key, found]) => {
    const pairs = Array.filterMap(found, (occurrence) =>
      Option.map(HashMap.get(recordsByRef, occurrence.externalRef), (record) => ({
        occurrence,
        record,
      })),
    );

    return [key, Array.take(pairs, MEMORY_MESSAGE_LINKS_MAX)] as const;
  });
  const webPageIds = pipe(
    matched,
    Array.flatMap(([, pairs]) =>
      Array.filterMap(pairs, ({ record }) => Option.fromNullable(record.webPageId)),
    ),
    Array.dedupe,
  );
  const pageTexts = HashMap.fromIterable(
    yield* Effect.forEach(
      webPageIds,
      (webPageId) =>
        Effect.map(
          webPages.readContent(webPageId),
          (content) => [webPageId, Option.map(content, pageExcerpt)] as const,
        ),
      { concurrency: WEB_PAGE_READ_CONCURRENCY },
    ),
  );
  const pageTextOf = (webPageId: string | null) =>
    pipe(
      Option.fromNullable(webPageId),
      Option.flatMap((id) => HashMap.get(pageTexts, id)),
      Option.flatten,
      Option.getOrNull,
    );

  return HashMap.fromIterable(
    Array.map(
      matched,
      ([key, pairs]) =>
        [
          key,
          Array.map(pairs, ({ occurrence, record }): MemoryLinkedRecord => {
            const details = referenceDetailsOfRecord(record);
            const contentful = record.provider === "Granola" || record.provider === "Reintersect";
            const publicContent = record.provider === "Web";

            return {
              about: contentful ? record.state : record.description || record.state,
              connectorResourceId: record.id,
              excerpt: contentful ? record.description : pageTextOf(record.webPageId),
              externalRef: record.externalRef,
              heading: occurrence.heading(record.title),
              kind: Option.getOrNull(Option.map(details, kindOf)),
              publicContent,
              publicHeading: publicContent
                ? occurrence.heading(record.title)
                : occurrence.publicHeading,
              site: Option.getOrNull(Option.flatMapNullable(details, siteOf)),
              source: PROVIDER_SOURCES[record.provider],
              url: record.url,
            };
          }),
        ] as const,
    ),
  );
});

export const linksFor = (
  loaded: HashMap.HashMap<string, ReadonlyArray<MemoryLinkedRecord>>,
  key: string,
): ReadonlyArray<MemoryLinkedRecord> =>
  Option.getOrElse(HashMap.get(loaded, key), () => Array.empty<MemoryLinkedRecord>());
