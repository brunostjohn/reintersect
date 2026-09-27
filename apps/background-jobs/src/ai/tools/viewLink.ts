import type { EffectToolFn } from "@reintersect/effect/ai";
import type { WebPageSection } from "#webPages/types";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { LINK_URL_MAX_LENGTH } from "@reintersect/effect/links";
import { CurrentUser, WebReferences } from "@reintersect/effect/services";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Effect, Either, Option, pipe, Schema } from "effect";
import { ToolExecutionFailedError } from "#ai/tools/lib";
import {
  LINK_URL_DESCRIPTION,
  loadLinkSections,
  loadReadableLink,
  type ReadableLink,
} from "#ai/tools/linkAccess";
import { utf8ByteLength, utf8Prefix } from "#assets/textCap";
import { sectionsText } from "#webPages/sections";

const WHOLE_PAGE_TEXT_MAX_BYTES = 12 * 1024;

const PEEK_MAX_BYTES = 2 * 1024;

const OUTLINE_NOTE =
  "This page is long, so it opens with a summary and its sections. Call ViewLink again with section and sectionEnd to read the sections you need, or FindInLink to locate a passage.";

const SUMMARY_PENDING_NOTE = "Its summary is not ready yet.";

const rangeNumber = (description: string) =>
  Schema.optional(
    Schema.Int.pipe(Schema.greaterThanOrEqualTo(1), Schema.annotations({ description })),
  );

export const ViewLink = Tool.make("ViewLink", {
  parameters: {
    url: Schema.propertySignature(
      Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(LINK_URL_MAX_LENGTH)),
    ).annotations({ description: LINK_URL_DESCRIPTION }),
    section: rangeNumber(
      "First section to read, by its 1-based number in the outline. Leave it out to open the whole page, or the outline of a long one.",
    ),
    sectionEnd: rangeNumber(
      "Last section to read, 1-based and inclusive. Defaults to the first one asked for.",
    ),
  },
  description:
    'Read a web page that was shared in this workspace, from the copy Reintersect stored when the link was pasted. Use it when a <ExternalReference provider="web"> marker or a shared link matters to the answer. A short page comes back whole as text with [section N: label] markers; a long page first comes back as a summary and a list of sections, and you then read sections by number or search with FindInLink. Pages nobody shared here cannot be read.',
  dependencies: [CurrentUser, PrismaService, WebReferences],
  success: Schema.Struct({
    url: Schema.String,
    title: Schema.optional(Schema.String),
    host: Schema.optional(Schema.String),
    fetchedAt: Schema.optional(Schema.String),
    delivery: Schema.Literal("text", "outline", "unsupported").pipe(
      Schema.annotations({
        description:
          "text: read the text field. outline: read the summary and sections, then ask for the sections you need. unsupported: read the note.",
      }),
    ),
    text: Schema.optional(Schema.String),
    summary: Schema.optional(Schema.String),
    shortSummary: Schema.optional(Schema.String),
    sections: Schema.optional(
      Schema.Array(
        Schema.Struct({ number: Schema.Int, label: Schema.String, chars: Schema.NonNegativeInt }),
      ),
    ),
    peek: Schema.optional(Schema.String),
    range: Schema.optional(Schema.Struct({ from: Schema.Int, to: Schema.Int })),
    note: Schema.optional(Schema.String),
  }),
  failure: ToolExecutionFailedError,
})
  .annotate(Tool.Title, "View link")
  .annotate(InvocationStatus, { invoking: "Reading a web page", invoked: "Read a web page" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const safeText = (text: string) => neutralizeSystemMetadataSentinel(text);

interface RangeRequest {
  readonly section: number;
  readonly sectionEnd: number | undefined;
}

const rangeView = (
  sections: ReadonlyArray<WebPageSection>,
  { section, sectionEnd }: RangeRequest,
) => {
  const to = Math.min(sectionEnd ?? section, sections.length);

  if (section > sections.length) {
    return {
      delivery: "unsupported" as const,
      note: `This page has ${sections.length} sections; ask for a number from 1 to ${sections.length}.`,
    };
  }
  if (to < section) {
    return { delivery: "unsupported" as const, note: "sectionEnd must not come before section." };
  }

  return {
    delivery: "text" as const,
    text: safeText(sectionsText(sections.slice(section - 1, to))),
    range: { from: section, to },
  };
};

const outlineView = (link: ReadableLink, sections: ReadonlyArray<WebPageSection>) => ({
  delivery: "outline" as const,
  ...(link.summaryText.length > 0 && { summary: link.summaryText }),
  ...(link.summaryShort.length > 0 && { shortSummary: link.summaryShort }),
  sections: Array.map(sections, (section) => ({
    number: section.index + 1,
    label: section.label,
    chars: section.charCount,
  })),
  peek: pipe(
    Array.head(sections),
    Option.map(({ text }) => utf8Prefix(new TextEncoder().encode(text), PEEK_MAX_BYTES)),
    Option.getOrElse(() => ""),
    safeText,
  ),
  note: link.summaryText.length > 0 ? OUTLINE_NOTE : `${OUTLINE_NOTE} ${SUMMARY_PENDING_NOTE}`,
});

const pageView = (link: ReadableLink, sections: ReadonlyArray<WebPageSection>) => {
  const whole = sectionsText(sections);

  return utf8ByteLength(whole) <= WHOLE_PAGE_TEXT_MAX_BYTES
    ? { delivery: "text" as const, text: safeText(whole) }
    : outlineView(link, sections);
};

export const ViewLinkLive = Effect.fn("ai.ViewLinkLive")(function* ({
  section,
  sectionEnd,
  url,
}: Tool.Parameters<typeof ViewLink>): EffectToolFn<typeof ViewLink> {
  const loaded = yield* loadReadableLink(url);

  if (Either.isLeft(loaded)) return { url, delivery: "unsupported", note: loaded.left };

  const link = loaded.right;
  const sections = yield* loadLinkSections(link);
  const view =
    section === undefined ? pageView(link, sections) : rangeView(sections, { section, sectionEnd });

  yield* Effect.annotateCurrentSpan({
    "web_page.id": link.webPageId,
    "web_page.delivery": view.delivery,
    "web_page.sections": sections.length,
    "web_page.ranged": section !== undefined,
  });

  return {
    url: link.url,
    host: link.host,
    ...(link.title !== undefined && { title: link.title }),
    ...(link.fetchedAt !== undefined && { fetchedAt: link.fetchedAt }),
    ...view,
  };
});
