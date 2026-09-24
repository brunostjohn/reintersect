import type { ConversationPathOptions } from "#schema/permalinkUrls";
import { Array, Option } from "effect";
import { getConversationPermalink, parsePermalinkPath } from "#schema/permalinkUrls";

const LINK_PATTERN = /https?:\/\/[^\s<>()"']+/gu;
const TRAILING_PUNCTUATION = /[.,;:!?)]+$/u;

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

const conversationTarget = (url: URL): Option.Option<ConversationPathOptions> => {
  const target = parsePermalinkPath(url.pathname);
  if (target?.kind !== "conversation") return Option.none();

  return Option.some({ postId: target.postId, teamSlug: target.teamSlug });
};

export interface ExtractReintersectLinksOptions {
  readonly origin: string;
  readonly texts: ReadonlyArray<string>;
}

export const extractReintersectLinks = ({ origin, texts }: ExtractReintersectLinksOptions) => {
  const expected = Option.getOrUndefined(parseUrl(origin));
  if (expected === undefined) return Array.empty<string>();

  const links = Array.flatMap(texts, (text) =>
    Array.filterMap(text.match(LINK_PATTERN) ?? [], (match) =>
      parseUrl(match.replace(TRAILING_PUNCTUATION, "")).pipe(
        Option.filter((url) => url.origin === expected.origin),
        Option.flatMap(conversationTarget),
        Option.map((target) => getConversationPermalink({ ...target, origin })),
      ),
    ),
  );

  return Array.dedupe(links);
};

export const reintersectLinkPostId = (link: string) =>
  parseUrl(link).pipe(
    Option.flatMap(conversationTarget),
    Option.map(({ postId }) => postId),
  );
