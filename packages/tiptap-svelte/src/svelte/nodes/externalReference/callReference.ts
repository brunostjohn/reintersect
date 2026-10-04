import {
  type CallRecapAnchor,
  callRecapAnchorParams,
  callReferenceAnchor,
} from "@reintersect/effect/schema/externalReferences";
import { callPath, callRecapPath } from "@reintersect/effect/schema/permalinkUrls";
import { Option, pipe, Schema } from "effect";
import { referenceDateLabel, referenceDurationLabel } from "./referenceFormats.ts";

const SECONDS_PER_MINUTE = 60;

const PATH_BASE = "https://app.reintersect.com";

const decodeSummaryHeadline = Schema.decodeUnknownOption(
  Schema.Struct({ headline: Schema.String }),
);

export interface CallReferenceRow {
  readonly status: string;
  readonly startedAt?: number | null;
  readonly scheduledFor?: number | null;
  readonly durationSeconds?: number | null;
  readonly summary?: unknown;
  readonly liveHeadline?: string | null;
}

const present = (text: string | null | undefined) =>
  pipe(
    Option.fromNullable(text),
    Option.map((value) => value.trim()),
    Option.filter((value) => value.length > 0),
  );

export const callReferenceHeadline = ({ liveHeadline, status, summary }: CallReferenceRow) =>
  Option.getOrUndefined(
    Option.orElse(
      Option.flatMap(decodeSummaryHeadline(summary), ({ headline }) => present(headline)),
      () => (status === "live" ? present(liveHeadline) : Option.none()),
    ),
  );

const dateLabel = (at: number | null | undefined) =>
  at === null || at === undefined ? undefined : referenceDateLabel(new Date(at).toISOString());

const durationLabel = (seconds: number | null | undefined) =>
  seconds === null || seconds === undefined
    ? undefined
    : referenceDurationLabel(seconds / SECONDS_PER_MINUTE);

export const callReferenceWhen = ({
  durationSeconds,
  scheduledFor,
  startedAt,
  status,
}: CallReferenceRow) =>
  status === "live"
    ? { live: true, date: undefined, duration: undefined }
    : {
        live: false,
        date: dateLabel(startedAt ?? scheduledFor),
        duration: durationLabel(durationSeconds),
      };

export interface CallReferenceHrefOptions {
  readonly callId: string;
  readonly postId: string;
  readonly status: string;
  readonly teamSlug: string;
  readonly anchor?: CallRecapAnchor;
}

export const callReferenceHref = ({ status, anchor, ...call }: CallReferenceHrefOptions) =>
  status === "ended"
    ? callRecapPath({ ...call, ...callRecapAnchorParams(anchor) })
    : callPath(call);

export const callAnchorOfLink = (link: string | undefined) =>
  link === undefined || !URL.canParse(link, PATH_BASE)
    ? undefined
    : callReferenceAnchor(new URL(link, PATH_BASE).toString());
