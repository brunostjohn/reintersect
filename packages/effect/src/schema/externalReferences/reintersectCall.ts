import type { CallSummaryTarget } from "./callSummaryTarget";
import { Array, Match, Option, pipe, Schema } from "effect";
import { parseLinkUrl } from "#links/index";
import { callRecapPath, getCallRecapPermalink, parsePermalinkPath } from "#schema/permalinkUrls";
import { decodeCallSummaryTargetParam, encodeCallSummaryTargetParam } from "./callSummaryTarget";

const SEGMENT_PARAM = "segment";

const MESSAGE_PARAM = "message";

const ITEM_PARAM = "item";

const PUBLIC_RECAP_HOST = "shared.reintersect.com";

const PUBLIC_RECAP_INTERNAL_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.shared-internal\.corp\.reintersect\.com$/u;

const PUBLIC_RECAP_PATH = /^\/call\/([^/]+)\/?$/u;

const RECAP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

export const CALL_RECAP_MESSAGE_ID_MAX_LENGTH = 256;

export type CallRecapAnchor =
  | { readonly kind: "segment"; readonly seq: number }
  | { readonly kind: "message"; readonly messageId: string }
  | { readonly kind: "summary"; readonly target: CallSummaryTarget };

export interface CallRecapAnchorParams {
  readonly segment?: number;
  readonly message?: string;
  readonly item?: string;
}

export interface PublicRecapUrlOptions {
  readonly extraOrigins?: ReadonlyArray<string>;
}

export interface PublicRecapLink {
  readonly token: string;
  readonly url: string;
}

const decodeSegment = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative()),
);

const decodeMessage = Schema.decodeUnknownOption(
  Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(CALL_RECAP_MESSAGE_ID_MAX_LENGTH)),
);

export const isRecapTokenShape = (token: string) => RECAP_TOKEN_PATTERN.test(token);

export const readCallRecapAnchor = (url: URL) =>
  pipe(
    Option.map(
      decodeSegment(url.searchParams.get(SEGMENT_PARAM)),
      (seq): CallRecapAnchor => ({ kind: "segment", seq }),
    ),
    Option.orElse(() =>
      Option.map(
        decodeMessage(url.searchParams.get(MESSAGE_PARAM)),
        (messageId): CallRecapAnchor => ({ kind: "message", messageId }),
      ),
    ),
    Option.orElse(() =>
      Option.map(
        decodeCallSummaryTargetParam(url.searchParams.get(ITEM_PARAM)),
        (target): CallRecapAnchor => ({ kind: "summary", target }),
      ),
    ),
    Option.getOrUndefined,
  );

export const callRecapAnchorParams = (
  anchor: CallRecapAnchor | undefined,
): CallRecapAnchorParams => {
  if (anchor === undefined) return {};

  return Match.value(anchor).pipe(
    Match.discriminatorsExhaustive("kind")({
      segment: ({ seq }) => ({ segment: seq }),
      message: ({ messageId }) => ({ message: messageId }),
      summary: ({ target }) => ({ item: encodeCallSummaryTargetParam(target) }),
    }),
  );
};

const withoutQuery = (url: URL) => {
  const canonical = new URL(url);

  canonical.search = "";
  canonical.hash = "";
  return canonical;
};

export const callReferenceAnchor = (value: string) =>
  Option.getOrUndefined(
    parseLinkUrl(value).pipe(
      Option.filter((url) => parsePermalinkPath(url.pathname)?.kind === "callRecap"),
      Option.flatMap((url) => Option.fromNullable(readCallRecapAnchor(url))),
    ),
  );

export interface CallRecapLocation {
  readonly origin: string;
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly transcriptVersion?: number;
}

export const callRecapLocation = (value: string) =>
  Option.getOrUndefined(
    parseLinkUrl(value).pipe(
      Option.flatMap((url) => {
        const target = parsePermalinkPath(url.pathname);

        if (target?.kind !== "call" && target?.kind !== "callRecap") return Option.none();

        const transcriptVersion =
          url.searchParams.get("pane") === "transcript"
            ? Option.getOrUndefined(decodeSegment(url.searchParams.get("transcriptVersion")))
            : undefined;

        return Option.some<CallRecapLocation>({
          origin: url.origin,
          callId: target.callId,
          postId: target.postId,
          teamSlug: target.teamSlug,
          ...(transcriptVersion === undefined ? {} : { transcriptVersion }),
        });
      }),
    ),
  );

export interface AnchoredCallRecapUrlOptions {
  readonly location: CallRecapLocation;
  readonly anchor: CallRecapAnchor | undefined;
}

export const anchoredCallRecapUrl = ({ location, anchor }: AnchoredCallRecapUrlOptions) =>
  getCallRecapPermalink({
    ...location,
    ...(location.transcriptVersion === undefined ? {} : { pane: "transcript" }),
    ...callRecapAnchorParams(anchor),
  });

export interface AnchoredCallRecapPathOptions {
  readonly location: Omit<CallRecapLocation, "origin">;
  readonly anchor: CallRecapAnchor | undefined;
}

export const anchoredCallRecapPath = ({ location, anchor }: AnchoredCallRecapPathOptions) =>
  callRecapPath({ ...location, ...callRecapAnchorParams(anchor) });

export const canonicalCallReferenceUrl = (value: string) =>
  Option.match(parseLinkUrl(value), {
    onNone: () => value,
    onSome: (url) => withoutQuery(url).toString(),
  });

const originOf = (value: string) => Option.map(parseLinkUrl(value), (url) => url.origin);

const isHostedPublicRecapUrl = (url: URL) =>
  url.protocol === "https:" &&
  url.port === "" &&
  (url.hostname === PUBLIC_RECAP_HOST || PUBLIC_RECAP_INTERNAL_HOST.test(url.hostname));

export const isPublicRecapOrigin = (url: URL, options: PublicRecapUrlOptions = {}) =>
  isHostedPublicRecapUrl(url) ||
  Array.some(options.extraOrigins ?? [], (origin) => Option.contains(originOf(origin), url.origin));

const tokenOf = (pathname: string) =>
  Option.fromNullable(PUBLIC_RECAP_PATH.exec(pathname)?.[1]).pipe(
    Option.flatMap(Option.liftThrowable(decodeURIComponent)),
    Option.filter(isRecapTokenShape),
  );

export const parsePublicRecapUrl = (value: string, options: PublicRecapUrlOptions = {}) =>
  Option.getOrUndefined(
    parseLinkUrl(value).pipe(
      Option.filter((url) => isPublicRecapOrigin(url, options)),
      Option.flatMap((url) =>
        Option.map(
          tokenOf(url.pathname),
          (token): PublicRecapLink => ({
            token,
            url: new URL(`/call/${encodeURIComponent(token)}`, url.origin).toString(),
          }),
        ),
      ),
    ),
  );
