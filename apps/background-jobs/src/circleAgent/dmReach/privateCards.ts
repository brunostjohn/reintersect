import type { JSONContent } from "@tiptap/core";
import type { PrivateCardOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { parseReintersectReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import {
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
} from "@reintersect/tiptap/isomorphic";
import { Effect, Match, Option, Schema } from "effect";
import { resolveCard } from "#circleAgent/visualReply/cards";
import { APP_ORIGINS } from "#circleAgent/visualReply/index";
import { tagAttr } from "#circleAgent/visualReply/tags";
import { conversationMention, markdownLink, presentText } from "./privateMarkup.ts";

type CardTarget = NonNullable<ReturnType<typeof parseReintersectReferenceUrl>>;

const cardTitle = Effect.fn("circleAgent.dmReach.cardTitle")(function* (target: CardTarget) {
  const db = yield* PrismaService;

  const title = yield* Match.value(target).pipe(
    Match.when({ kind: "call" }, ({ identifier }) =>
      db.call
        .findUnique({ where: { id: identifier }, select: { title: true } })
        .pipe(Effect.map((row) => row?.title)),
    ),
    Match.when({ kind: "decision" }, ({ identifier }) =>
      db.teamMessageBoardPostDecision
        .findUnique({ where: { id: identifier }, select: { titleText: true } })
        .pipe(Effect.map((row) => row?.titleText)),
    ),
    Match.orElse(() => Effect.succeed(undefined)),
  );

  return presentText(title);
});

interface CardMarkdownOptions {
  readonly node: JSONContent;
  readonly target: CardTarget;
}

const cardMarkdown = Effect.fn("circleAgent.dmReach.cardMarkdown")(function* ({
  node,
  target,
}: CardMarkdownOptions) {
  if (target.kind === "post" || target.kind === "agent") {
    return conversationMention(target.identifier);
  }

  const title = yield* cardTitle(target).pipe(
    Effect.catchTag("PrismaConnectionError", () => Effect.succeedNone),
  );
  const fallback = Option.match(
    Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs),
    {
      onNone: () => target.url,
      onSome: externalReferenceLabel,
    },
  );

  return markdownLink(
    Option.getOrElse(title, () => fallback),
    target.url,
  );
});

export const privateCard = Effect.fn("circleAgent.dmReach.privateCard")(function* ({
  tag,
  audience,
}: PrivateCardOptions) {
  const href = tagAttr(tag.attrs, "href");
  const readable = yield* Effect.transposeMapOption(
    Option.all({ url: href, readers: audience }),
    ({ url, readers }) => resolveCard({ href: url, audience: readers }),
  );
  const card = Option.all({
    node: Option.flatten(readable),
    target: Option.flatMap(href, (url) =>
      Option.fromNullable(parseReintersectReferenceUrl(url, { extraOrigins: APP_ORIGINS })),
    ),
  });

  return yield* Option.match(card, {
    onNone: () => Effect.succeed(Option.getOrElse(href, () => "")),
    onSome: cardMarkdown,
  });
});
