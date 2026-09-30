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

export interface CallClipRichContentOptions extends CallClipContentOptions {
  readonly identity: CallClipIdentity;
}

export const callClipAnchor = ({ body }: CallClip) =>
  Match.value(body).pipe(
    Match.tag("transcript", ({ fromSeq }): CallClipAnchor => ({ kind: "segment", seq: fromSeq })),
    Match.tag("chat", ({ messageId }): CallClipAnchor => ({ kind: "message", messageId })),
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
  Option.orElse(Option.fromNullable(spokenAt), () =>
    Option.map(Option.fromNullable(timelineOriginMs), (origin) => Math.round(origin + startMs)),
  );

const quoteContent = ({ clip, identity }: CallClipRichContentOptions) =>
  Match.value(clip.body).pipe(
    Match.tag("transcript", (body) =>
      Option.map(spokenAtOf(body, identity), (spokenAt) => [
        makeCallQuoteNode({
          source: {
            kind: "call",
            id: identity.callId,
            postId: identity.postId,
            fromSeq: body.fromSeq,
            toSeq: body.toSeq,
            startMs: body.startMs,
            spokenAt,
          },
          turns: body.turns,
        }),
      ]),
    ),
    Match.tag("chat", (body) =>
      Option.some([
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
      ]),
    ),
    Match.tag("text", () => Option.none<JSONContent[]>()),
    Match.exhaustive,
  );

export const callClipRichContent = (options: CallClipRichContentOptions) =>
  Option.orElse(options.support.quote ? quoteContent(options) : Option.none<JSONContent[]>(), () =>
    referenceContent(options),
  );
