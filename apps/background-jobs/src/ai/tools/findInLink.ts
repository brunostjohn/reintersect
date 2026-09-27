import type { EffectToolFn } from "@reintersect/effect/ai";
import type { ReadableLink } from "#ai/tools/linkAccess";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { LINK_URL_MAX_LENGTH } from "@reintersect/effect/links";
import { CurrentUser, WebReferences } from "@reintersect/effect/services";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Effect, Either, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { LINK_URL_DESCRIPTION, loadReadableLink } from "#ai/tools/linkAccess";
import { webPageSections } from "#webPages/sections";

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 10;
const QUERY_MAX_LENGTH = 200;
const EXCERPT_CHARS = 240;

const QUERY_DESCRIPTION =
  "Words to find in the page: a phrase, a figure, or a name. Matching ignores case.";

const NO_MATCH_NOTE =
  "Nothing on this page matched. Try other words, or open its sections with ViewLink.";

export const FindInLink = Tool.make("FindInLink", {
  parameters: {
    url: Schema.propertySignature(
      Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(LINK_URL_MAX_LENGTH)),
    ).annotations({ description: LINK_URL_DESCRIPTION }),
    query: Schema.propertySignature(
      Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(QUERY_MAX_LENGTH)),
    ).annotations({ description: QUERY_DESCRIPTION }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, MAX_LIMIT))).annotations({
      description: `How many sections to return, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
    }),
  },
  description:
    "Find where words appear in a long web page shared in this workspace: the sections that contain them, each with a short excerpt. Use it after ViewLink returned an outline and you need a passage you cannot place from the section labels, then read the matching sections with ViewLink.",
  dependencies: [CurrentUser, PrismaService, WebReferences],
  success: Schema.Struct({
    url: Schema.String,
    title: Schema.optional(Schema.String),
    matches: Schema.Array(
      Schema.Struct({ number: Schema.Int, label: Schema.String, excerpt: Schema.String }),
    ),
    note: Schema.optional(Schema.String),
  }),
  failure: ToolExecutionFailedError,
})
  .annotate(Tool.Title, "Find in link")
  .annotate(InvocationStatus, { invoking: "Searching a web page", invoked: "Searched a web page" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const excerptAround = (text: string, query: string) => {
  const at = Math.max(0, text.toLowerCase().indexOf(query.toLowerCase()));
  const context = Math.max(0, Math.floor((EXCERPT_CHARS - query.length) / 2));
  const start = Math.max(0, at - context);
  const end = Math.min(text.length, Math.max(at + query.length + context, start + EXCERPT_CHARS));

  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
};

interface MatchingSectionsOptions {
  readonly limit: number;
  readonly link: ReadableLink;
  readonly query: string;
}

const matchingSections = Effect.fn("ai.FindInLink.search")(function* ({
  limit,
  link,
  query,
}: MatchingSectionsOptions) {
  const db = yield* PrismaService;

  if (link.partCount === 0) {
    const needle = query.toLowerCase();

    return Array.take(
      Array.filter(webPageSections(link.text), ({ text }) => text.toLowerCase().includes(needle)),
      limit,
    );
  }

  return yield* withSafeToolFailure(
    db.webPageContentPart.findMany({
      where: {
        webPageId: link.webPageId,
        version: link.version,
        text: { contains: query, mode: "insensitive" },
      },
      orderBy: { index: "asc" },
      take: limit,
      select: { index: true, label: true, text: true },
    }),
  );
});

export const FindInLinkLive = Effect.fn("ai.FindInLinkLive")(function* ({
  limit,
  query,
  url,
}: Tool.Parameters<typeof FindInLink>): EffectToolFn<typeof FindInLink> {
  const loaded = yield* loadReadableLink(url);

  if (Either.isLeft(loaded)) return { url, matches: [], note: loaded.left };

  const link = loaded.right;
  const sections = yield* matchingSections({ limit: limit ?? DEFAULT_LIMIT, link, query });
  const matches = Array.map(sections, (section) => ({
    number: section.index + 1,
    label: section.label,
    excerpt: neutralizeSystemMetadataSentinel(excerptAround(section.text, query)),
  }));

  yield* Effect.annotateCurrentSpan({
    "web_page.id": link.webPageId,
    "web_page.find.results": matches.length,
  });

  return {
    url: link.url,
    ...(link.title !== undefined && { title: link.title }),
    matches,
    ...(matches.length === 0 && { note: NO_MATCH_NOTE }),
  };
});
