import type { JSONContent } from "@tiptap/core";
import type { CallClip, CallClipAnchor } from "./schema";
import {
  anchoredCallRecapUrl,
  type CallRecapLocation,
  callRecapLocation,
  canonicalCallReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { Array, Match, Option, pipe, Schema } from "effect";
import { paragraphNode, textNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import {
  ExternalReferenceAttrsSchema,
  makeExternalReferenceNode,
} from "#isomorphic/externalReference/attrs.ts";
import { quoteNode } from "#isomorphic/quote/attrs.ts";
import { makeCallQuoteNode } from "#isomorphic/quote/call.ts";
import { makeCallSummaryQuoteNode } from "#isomorphic/quote/callSummary.ts";

export interface CallClipIdentity extends CallRecapLocation {
  readonly title: string;
  readonly timelineOriginMs: number | null;
}

export interface CallClipSchemaSupport {
  readonly quote: boolean;
  readonly blockquote: boolean;
  readonly externalReference: boolean;
  readonly link: boolean;
}

export interface CallClipContentOptions {
  readonly clip: CallClip;
  readonly support: CallClipSchemaSupport;
}

export interface CallClipQuoteOptions {
  readonly clip: CallClip;
  readonly identity: CallClipIdentity;
}

export interface CallClipRichContentOptions extends CallClipContentOptions {
  readonly identity: CallClipIdentity;
}

export const callClipAnchor = ({ body }: CallClip) =>
  Match.value(body).pipe(
    Match.tag("transcript", ({ fromSeq }): CallClipAnchor => ({ kind: "segment", seq: fromSeq })),
    Match.tag("chat", ({ messageId }): CallClipAnchor => ({ kind: "message", messageId })),
    Match.tag("summary", ({ target }): CallClipAnchor => ({ kind: "summary", target })),
    Match.tag("text", ({ anchor }) => anchor ?? undefined),
    Match.exhaustive,
  );

export const callClipHref = (clip: CallClip) =>
  Match.value(clip.source).pipe(
    Match.tag("share", ({ url }) => canonicalCallReferenceUrl(url)),
    Match.tag("app", ({ url }) =>
      Option.match(Option.fromNullable(callRecapLocation(url)), {
        onNone: () => url,
        onSome: (location) => anchoredCallRecapUrl({ location, anchor: callClipAnchor(clip) }),
      }),
    ),
    Match.exhaustive,
  );

const nonEmptyLines = (text: string) =>
  pipe(
    text.split("\n"),
    Array.map((line) => line.trim()),
    Array.filter((line) => line.length > 0),
  );

export const callClipLines = (clip: CallClip) =>
  Match.value(clip.body).pipe(
    Match.tag("transcript", ({ turns }) =>
      Array.map(turns, ({ name, text }) => `${name}: ${text}`),
    ),
    Match.tag("chat", ({ anchor }) => nonEmptyLines(anchor.exact)),
    Match.tag("summary", ({ lines }) => lines),
    Match.tag("text", () => nonEmptyLines(clip.text)),
    Match.exhaustive,
  );

const quotedLines = (lines: ReadonlyArray<string>, blockquote: boolean) => {
  const paragraphs = Array.map(lines, textParagraphNode);

  return blockquote ? [{ type: "blockquote", content: paragraphs }] : paragraphs;
};

const sourceLink = (clip: CallClip, link: boolean) => {
  const href = callClipHref(clip);

  return link ? textNode(clip.title, [{ type: "link", attrs: { href } }]) : textNode(href);
};

export const callClipFallbackContent = ({ clip, support }: CallClipContentOptions) => [
  ...quotedLines(callClipLines(clip), support.blockquote),
  paragraphNode([sourceLink(clip, support.link)]),
];

const referenceContent = ({ clip, identity, support }: CallClipRichContentOptions) =>
  pipe(
    Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
      provider: "reintersect",
      identifier: `call:${identity.callId}`,
      url: anchoredCallRecapUrl({ location: identity, anchor: callClipAnchor(clip) }),
      title: identity.title,
    }),
    Option.filter(() => support.externalReference),
    Option.map((attrs): JSONContent[] => [
      ...quotedLines(callClipLines(clip), support.blockquote),
      paragraphNode([makeExternalReferenceNode(attrs)]),
    ]),
  );

const spokenAtOf = (
  { spokenAt, startMs }: { readonly spokenAt: number | null; readonly startMs: number },
  { timelineOriginMs }: CallClipIdentity,
) =>
  pipe(
    Option.fromNullable(spokenAt),
    Option.orElse(() =>
      Option.map(Option.fromNullable(timelineOriginMs), (origin) => Math.round(origin + startMs)),
    ),
    Option.getOrNull,
  );

export const callClipQuoteNode = ({ clip, identity }: CallClipQuoteOptions) =>
  Match.value(clip.body).pipe(
    Match.tag("transcript", (body) =>
      Option.some(
        makeCallQuoteNode({
          source: {
            kind: "call",
            id: identity.callId,
            postId: identity.postId,
            fromSeq: body.fromSeq,
            toSeq: body.toSeq,
            startMs: body.startMs,
            spokenAt: spokenAtOf(body, identity),
          },
          turns: body.turns,
        }),
      ),
    ),
    Match.tag("chat", (body) =>
      Option.some(
        quoteNode({
          source: {
            kind: "callMessage",
            id: body.messageId,
            callId: identity.callId,
            postId: identity.postId,
            teamSlug: identity.teamSlug,
            authorName: body.authorName,
            sentAt: body.sentAt,
          },
          anchor: body.anchor,
          content: Array.map(callClipLines(clip), textParagraphNode),
        }),
      ),
    ),
    Match.tag("summary", ({ target, lines }) =>
      Option.some(
        makeCallSummaryQuoteNode({
          source: {
            kind: "callSummary",
            id: identity.callId,
            postId: identity.postId,
            teamSlug: identity.teamSlug,
            target,
          },
          lines,
        }),
      ),
    ),
    Match.tag("text", () => Option.none<JSONContent>()),
    Match.exhaustive,
  );

export const callClipRichContent = (options: CallClipRichContentOptions) =>
  pipe(
    Option.liftPredicate(options, ({ support }) => support.quote),
    Option.flatMap(callClipQuoteNode),
    Option.map((quote): JSONContent[] => [quote]),
    Option.orElse(() => referenceContent(options)),
  );
