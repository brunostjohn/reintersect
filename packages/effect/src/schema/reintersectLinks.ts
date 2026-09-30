import { Array, Option } from "effect";
import { parsePublicRecapUrl } from "#schema/externalReferences/reintersectCall";
import {
  getCallRecapPermalink,
  getConversationPermalink,
  parsePermalinkPath,
} from "#schema/permalinkUrls";

const LINK_PATTERN = /https?:\/\/[^\s<>()"']+/gu;
const TRAILING_PUNCTUATION = /[.,;:!?)]+$/u;

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

const appLinkOf = (url: URL, origin: string) => {
  const target = parsePermalinkPath(url.pathname);

  if (target?.kind === "conversation") {
    const { postId, teamSlug } = target;

    return Option.some(getConversationPermalink({ origin, postId, teamSlug }));
  }
  if (target?.kind === "call" || target?.kind === "callRecap") {
    const { callId, postId, teamSlug } = target;

    return Option.some(getCallRecapPermalink({ origin, callId, postId, teamSlug }));
  }

  return Option.none();
};

export interface ExtractReintersectLinksOptions {
  readonly origin: string;
  readonly texts: ReadonlyArray<string>;
  readonly shareOrigin?: string;
}

export const extractReintersectLinks = ({
  origin,
  texts,
  shareOrigin,
}: ExtractReintersectLinksOptions) => {
  const expected = Option.getOrUndefined(parseUrl(origin));
  if (expected === undefined) return Array.empty<string>();

  const shareOptions = { extraOrigins: shareOrigin === undefined ? [] : [shareOrigin] };

  const linkOf = (match: string) => {
    const candidate = match.replace(TRAILING_PUNCTUATION, "");

    return Option.orElse(
      Option.map(
        Option.fromNullable(parsePublicRecapUrl(candidate, shareOptions)),
        ({ url }) => url,
      ),
      () =>
        parseUrl(candidate).pipe(
          Option.filter((url) => url.origin === expected.origin),
          Option.flatMap((url) => appLinkOf(url, origin)),
        ),
    );
  };

  return Array.dedupe(
    Array.flatMap(texts, (text) => Array.filterMap(text.match(LINK_PATTERN) ?? [], linkOf)),
  );
};

export const reintersectLinkPostId = (link: string) =>
  parseUrl(link).pipe(
    Option.flatMap((url) => Option.fromNullable(parsePermalinkPath(url.pathname))),
    Option.flatMap((target) =>
      target.kind === "conversation" || target.kind === "call" || target.kind === "callRecap"
        ? Option.some(target.postId)
        : Option.none(),
    ),
  );
