import type { PublicStoryQuoteAttrsWire } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option } from "effect";

const QUOTED_ON = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export type StoryQuoteGlyph = "face" | "call" | "video";

export interface StoryQuoteSource {
  readonly glyph: StoryQuoteGlyph;
  readonly label: string | null;
}

const callMessageLabel = ({ author }: PublicStoryQuoteAttrsWire) =>
  Option.match(Option.fromNullable(author), {
    onNone: () => m.public_links_viewer_call(),
    onSome: ({ name }) => m.editor_quote_call_message_source({ name }),
  });

export const storyQuoteSource = (attrs: PublicStoryQuoteAttrsWire) =>
  Match.value(attrs.kind).pipe(
    Match.withReturnType<StoryQuoteSource>(),
    Match.whenOr("message", "conversation", () => ({
      glyph: "face",
      label: attrs.author?.name ?? null,
    })),
    Match.when("call", () => ({ glyph: "call", label: m.public_links_viewer_call() })),
    Match.when("callMessage", () => ({ glyph: "call", label: callMessageLabel(attrs) })),
    Match.when("callSummary", () => ({
      glyph: "call",
      label: m.editor_quote_call_summary_source_untitled(),
    })),
    Match.when("video", () => ({ glyph: "video", label: m.public_links_viewer_video() })),
    Match.exhaustive,
  );

export const storyQuoteDate = ({ at }: PublicStoryQuoteAttrsWire) =>
  Option.getOrNull(
    Option.map(
      Option.filter(Option.fromNullable(at), (iso) => !Number.isNaN(Date.parse(iso))),
      (iso) => QUOTED_ON.format(Date.parse(iso)),
    ),
  );
