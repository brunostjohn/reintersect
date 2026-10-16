import type { ReferenceTarget, SlackReferenceAttrs } from "#server/slack/referenceTarget.ts";
import type { DiscordRenderContext } from "./types.ts";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { Option, pipe, Record, String } from "effect";
import { externalReferenceLabel } from "#isomorphic/index.ts";
import { clipLine } from "#server/slack/limits.ts";
import { referenceSuffix, ReferenceTarget as Target } from "#server/slack/referenceTarget.ts";
import { BOLD, linkedSegment, textSegment } from "./segments.ts";

const LINE_TITLE_MAX_CHARS = 150;

const nonEmpty = (value: string | null | undefined) =>
  Option.filter(Option.map(Option.fromNullable(value), String.trim), String.isNonEmpty);

const fallbackTitle = (attrs: SlackReferenceAttrs, label: string) =>
  Option.getOrElse(nonEmpty(attrs.title), () => label);

const resourceTitle = (context: DiscordRenderContext, attrs: SlackReferenceAttrs) =>
  pipe(
    Record.get(context.resources.references, connectViewReferenceKey(attrs)),
    Option.flatMap(({ title }) => nonEmpty(title)),
    Option.orElse(() => nonEmpty(attrs.title)),
    Option.getOrElse(() => externalReferenceLabel(attrs)),
  );

const lineTitle = (context: DiscordRenderContext, target: ReferenceTarget) =>
  Target.$match(target, {
    Decision: ({ attrs, id }) =>
      Option.getOrElse(
        Option.flatMap(Record.get(context.resources.decisions, id), ({ title }) => nonEmpty(title)),
        () => fallbackTitle(attrs, "Decision"),
      ),
    Call: ({ attrs, id }) =>
      Option.getOrElse(
        Option.flatMap(Record.get(context.resources.calls, id), ({ title }) => nonEmpty(title)),
        () => fallbackTitle(attrs, "Call"),
      ),
    Conversation: ({ attrs }) => fallbackTitle(attrs, "Conversation"),
    Connector: ({ attrs }) => resourceTitle(context, attrs),
    Integration: ({ attrs }) => resourceTitle(context, attrs),
    Web: ({ attrs }) => resourceTitle(context, attrs),
    Embed: ({ attrs }) => resourceTitle(context, attrs),
  });

const isSuperseded = (context: DiscordRenderContext, target: ReferenceTarget) =>
  target._tag === "Decision" &&
  Option.exists(
    Record.get(context.resources.decisions, target.id),
    ({ status }) => status === "superseded",
  );

export const referenceLineSegments = (context: DiscordRenderContext, target: ReferenceTarget) => {
  const suffix = isSuperseded(context, target) ? "Decision, superseded" : referenceSuffix(target);

  return [
    linkedSegment({
      label: clipLine(lineTitle(context, target), LINE_TITLE_MAX_CHARS),
      url: target.attrs.url,
      marks: [BOLD],
    }),
    ...(String.isNonEmpty(suffix) ? [textSegment(` · ${suffix}`)] : []),
  ];
};
