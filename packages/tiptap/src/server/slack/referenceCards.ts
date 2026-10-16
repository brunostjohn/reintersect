import type { EmbedTarget } from "@reintersect/effect/schema/embeds";
import type { SlackGlyphName } from "./glyphs.ts";
import type { LineFormOptions } from "./kit.ts";
import type { ReferenceTarget, SlackReferenceAttrs } from "./referenceTarget.ts";
import type {
  SlackBlock,
  SlackCard,
  SlackContextBlock,
  SlackDecisionResource,
  SlackRenderContext,
  SlackSectionBlock,
} from "./types.ts";
import { EMBED_PROVIDER_NAMES } from "@reintersect/effect/schema/embeds";
import { Array, Match, Option, pipe, Record, String } from "effect";
import { boldLink, joinDot, slackDate } from "./format.ts";
import { EMBED_GLYPHS } from "./glyphs.ts";
import { glyphLine, imageElement, lineForm, mutedLine, sectionBlock, whyLine } from "./kit.ts";
import {
  clipLine,
  SLACK_CARD_DESCRIPTION_MAX_CHARS,
  SLACK_CARD_TITLE_MAX_CHARS,
} from "./limits.ts";
import { escapeMrkdwn } from "./mrkdwn.ts";
import {
  referenceKey,
  referenceResource,
  referenceSuffix,
  referenceTitle,
  ReferenceTarget as Target,
  webHost,
} from "./referenceTarget.ts";

const CONNECTOR_GLYPHS: Readonly<Record<string, SlackGlyphName>> = {
  linear: "linear",
  github: "github",
  granola: "granola",
};

const nonEmpty = (value: string | null | undefined) =>
  Option.filter(Option.map(Option.fromNullable(value), String.trim), String.isNonEmpty);

const cardTitle = (title: string) => clipLine(title, SLACK_CARD_TITLE_MAX_CHARS);

const embedThumbnail = (embed: EmbedTarget) =>
  Match.value(embed).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.tag("youtube", ({ id }) => Option.some(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)),
    Match.tag("loom", ({ id }) =>
      Option.some(`https://cdn.loom.com/sessions/thumbnails/${id}-00001.jpg`),
    ),
    Match.orElse(() => Option.none()),
  );

const decisionOf = (context: SlackRenderContext, id: string) =>
  Record.get(context.resources.decisions, id);

const callOf = (context: SlackRenderContext, id: string) => Record.get(context.resources.calls, id);

const isSuperseded = (decision: Option.Option<SlackDecisionResource>) =>
  Option.exists(decision, ({ status }) => status === "superseded");

const fallbackTitle = (attrs: SlackReferenceAttrs, label: string) =>
  Option.getOrElse(nonEmpty(attrs.title), () => label);

const lineTitle = (context: SlackRenderContext, target: ReferenceTarget) =>
  cardTitle(
    Target.$match(target, {
      Decision: ({ attrs, id }) =>
        Option.getOrElse(
          Option.map(decisionOf(context, id), ({ title }) => title),
          () => fallbackTitle(attrs, "Decision"),
        ),
      Call: ({ attrs, id }) =>
        Option.getOrElse(
          Option.flatMap(callOf(context, id), ({ title }) => nonEmpty(title)),
          () => fallbackTitle(attrs, "Call"),
        ),
      Conversation: ({ attrs }) => fallbackTitle(attrs, "Conversation"),
      Connector: ({ attrs }) => referenceTitle(attrs, referenceResource(context, attrs)),
      Web: ({ attrs }) => referenceTitle(attrs, referenceResource(context, attrs)),
      Integration: ({ attrs }) => referenceTitle(attrs, referenceResource(context, attrs)),
      Embed: ({ attrs }) => referenceTitle(attrs, referenceResource(context, attrs)),
    }),
  );

export const referenceLine = (context: SlackRenderContext, target: ReferenceTarget) => ({
  url: target.attrs.url,
  title: lineTitle(context, target),
  suffix:
    target._tag === "Decision" && isSuperseded(decisionOf(context, target.id))
      ? "Decision, superseded"
      : referenceSuffix(target),
});

interface CardParts {
  readonly eyebrow: SlackContextBlock;
  readonly body: SlackSectionBlock;
  readonly extra?: ReadonlyArray<SlackBlock>;
}

const titleSection = (line: LineFormOptions, detail: Option.Option<string> = Option.none()) =>
  [boldLink(line.url, line.title), ...Option.toArray(detail)].join("\n");

interface CardPartsOptions {
  readonly context: SlackRenderContext;
  readonly target: ReferenceTarget;
  readonly line: LineFormOptions;
}

const cardParts = ({ context, target, line }: CardPartsOptions): CardParts =>
  Target.$match(target, {
    Connector: ({ attrs, kindLabel }) => ({
      eyebrow: glyphLine({
        context,
        glyph: Option.getOrElse(
          Record.get(CONNECTOR_GLYPHS, attrs.provider),
          (): SlackGlyphName => "web",
        ),
        text: escapeMrkdwn(
          attrs.provider === "granola" ? kindLabel : joinDot([kindLabel, attrs.identifier]),
        ),
      }),
      body: sectionBlock(titleSection(line)),
    }),
    Web: ({ attrs }) => {
      const resource = referenceResource(context, attrs);
      const host = webHost(attrs);
      const site = pipe(
        Option.flatMap(resource, ({ siteName }) => nonEmpty(siteName)),
        Option.filter((name) => name.toLowerCase() !== host),
      );

      return {
        eyebrow: glyphLine({
          context,
          glyph: "web",
          text: escapeMrkdwn(joinDot([...Option.toArray(site), host])),
        }),
        body: sectionBlock(
          titleSection(
            line,
            pipe(
              Option.flatMap(resource, ({ why }) => nonEmpty(why?.quote)),
              Option.map(
                (quote) => `> ${escapeMrkdwn(clipLine(quote, SLACK_CARD_DESCRIPTION_MAX_CHARS))}`,
              ),
              Option.orElse(() =>
                Option.map(
                  Option.flatMap(resource, ({ description }) => nonEmpty(description)),
                  (description) =>
                    escapeMrkdwn(clipLine(description, SLACK_CARD_DESCRIPTION_MAX_CHARS)),
                ),
              ),
            ),
          ),
          imageElement({
            context,
            url: Option.flatMap(resource, ({ imageUrl }) => Option.fromNullable(imageUrl)),
            alt: `Preview image for ${line.title}`,
          }),
        ),
      };
    },
    Integration: ({ attrs }) => ({
      eyebrow: glyphLine({ context, glyph: "web", text: escapeMrkdwn(webHost(attrs)) }),
      body: sectionBlock(titleSection(line)),
    }),
    Embed: ({ attrs, embed }) => ({
      eyebrow: glyphLine({
        context,
        glyph: EMBED_GLYPHS[embed._tag],
        text: escapeMrkdwn(EMBED_PROVIDER_NAMES[embed._tag]),
      }),
      body: sectionBlock(
        titleSection(line),
        imageElement({
          context,
          url: pipe(
            Option.flatMap(referenceResource(context, attrs), ({ imageUrl }) =>
              Option.fromNullable(imageUrl),
            ),
            Option.orElse(() => embedThumbnail(embed)),
          ),
          alt: `Thumbnail for ${line.title}`,
        }),
      ),
    }),
    Conversation: ({ attrs }) => ({
      eyebrow: glyphLine({
        context,
        glyph: "conversation",
        text: joinDot([
          "Conversation",
          ...Option.toArray(
            Option.map(
              Option.flatMap(referenceResource(context, attrs), ({ settledAt }) =>
                Option.fromNullable(settledAt),
              ),
              (seconds) => `Settled ${slackDate({ seconds, withYear: false })}`,
            ),
          ),
        ]),
      }),
      body: sectionBlock(titleSection(line)),
    }),
    Decision: ({ id }) => {
      const decision = decisionOf(context, id);
      const current = Option.filter(decision, ({ status }) => status === "current");

      return {
        eyebrow: glyphLine({
          context,
          glyph: "decision",
          text: Option.match(decision, {
            onNone: () => "Decision",
            onSome: ({ status }) =>
              status === "current" ? "Decision · Current" : "Decision · Superseded",
          }),
        }),
        body: sectionBlock(
          titleSection(
            line,
            Option.map(
              Option.flatMap(current, ({ outcome }) => nonEmpty(outcome)),
              escapeMrkdwn,
            ),
          ),
        ),
        extra: Array.map(Option.toArray(current), ({ owners, decidedAt }) =>
          mutedLine(
            joinDot([
              Array.isNonEmptyReadonlyArray(owners)
                ? `Owners: ${escapeMrkdwn(Array.join(owners, ", "))}`
                : "",
              slackDate({ seconds: decidedAt, withYear: true }),
            ]),
          ),
        ),
      };
    },
    Call: ({ id }) => ({
      eyebrow: glyphLine({
        context,
        glyph: "call",
        text: joinDot([
          "Call",
          ...Option.toArray(Option.map(callOf(context, id), ({ statusLine }) => statusLine)),
        ]),
      }),
      body: sectionBlock(titleSection(line)),
    }),
  });

const cardFallback = (target: ReferenceTarget, line: LineFormOptions) =>
  Target.$match(target, {
    Connector: ({ attrs, kindLabel }) =>
      attrs.provider === "granola"
        ? `${kindLabel}: ${line.title}`
        : `${kindLabel} ${attrs.identifier}: ${line.title}`,
    Web: ({ attrs }) => `${line.title} (${webHost(attrs)})`,
    Integration: ({ attrs }) => `${line.title} (${webHost(attrs)})`,
    Embed: ({ embed }) => `${EMBED_PROVIDER_NAMES[embed._tag]}: ${line.title}`,
    Conversation: () => `Conversation: ${line.title}`,
    Decision: () => `${line.suffix}: ${line.title}`,
    Call: () => `Call: ${line.title}`,
  });

const cardKey = (target: ReferenceTarget) =>
  Target.$match(target, {
    Decision: ({ id }) => `decision:${id}`,
    Call: ({ id }) => `call:${id}`,
    Connector: ({ attrs }) => referenceKey(attrs),
    Web: ({ attrs }) => referenceKey(attrs),
    Integration: ({ attrs }) => referenceKey(attrs),
    Embed: ({ attrs }) => referenceKey(attrs),
    Conversation: ({ attrs }) => referenceKey(attrs),
  });

export const referenceCard = (context: SlackRenderContext, target: ReferenceTarget): SlackCard => {
  const line = referenceLine(context, target);
  const { eyebrow, body, extra = [] } = cardParts({ context, target, line });

  return {
    key: Option.some(cardKey(target)),
    blocks: [eyebrow, body, ...extra],
    why: Option.flatMap(referenceResource(context, target.attrs), ({ why }) =>
      whyLine(context, why),
    ),
    collapsed: lineForm(line),
    fallback: escapeMrkdwn(cardFallback(target, line)),
  };
};
