import type { Resource } from "@/components/posts/postResourceRows";
import { m } from "@reintersect/copy/messages";
import { referenceDetailsOfRecord } from "@reintersect/effect/schema/connectorResourceProjection";
import { Option, pipe, Schema } from "effect";

const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const DAY_YEAR_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const decodeSummaryHeadline = Schema.decodeUnknownOption(
  Schema.Struct({ headline: Schema.String }),
);

type ConnectorRow = Pick<
  NonNullable<Resource["resource"]>,
  | "provider"
  | "externalRef"
  | "url"
  | "title"
  | "description"
  | "state"
  | "authorLogin"
  | "authorName"
  | "authorAvatarUrl"
  | "externalCreatedAt"
  | "externalUpdatedAt"
  | "details"
  | "syncedAt"
>;

export interface CallReferenceRow {
  readonly status: string;
  readonly startedAt?: number | null;
  readonly scheduledFor?: number | null;
  readonly durationSeconds?: number | null;
  readonly summary?: unknown;
  readonly liveHeadline?: string | null;
}

const dateOf = (value: number | null) => (value === null ? null : new Date(value));

export const resourceCallId = (row: ConnectorRow | null | undefined) =>
  pipe(
    Option.fromNullable(row),
    Option.flatMap((resource) =>
      referenceDetailsOfRecord({
        provider: resource.provider,
        externalRef: resource.externalRef,
        url: resource.url,
        title: resource.title,
        description: resource.description,
        state: resource.state,
        authorLogin: resource.authorLogin,
        authorName: resource.authorName,
        authorAvatarUrl: resource.authorAvatarUrl,
        externalCreatedAt: dateOf(resource.externalCreatedAt),
        externalUpdatedAt: dateOf(resource.externalUpdatedAt),
        details: resource.details,
        syncedAt: dateOf(resource.syncedAt),
      }),
    ),
    Option.flatMap((details) =>
      details.provider === "reintersect" && details.kind === "call"
        ? Option.some(details.identifier)
        : Option.none(),
    ),
    Option.getOrUndefined,
  );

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

export const referenceDateLabel = (at: number, now = new Date()) => {
  const date = new Date(at);

  return (date.getFullYear() === now.getFullYear() ? DAY_FORMAT : DAY_YEAR_FORMAT).format(date);
};

export const referenceDurationLabel = (seconds: number) => {
  const whole = Math.round(seconds / SECONDS_PER_MINUTE);

  if (whole < 1) return undefined;

  const hours = Math.floor(whole / MINUTES_PER_HOUR);
  const rest = whole % MINUTES_PER_HOUR;

  if (hours === 0) return m.common_time_minutes_compact({ minutes: rest });

  return rest === 0
    ? m.editor_references_duration_hours({ hours })
    : m.editor_references_duration_hours_minutes({ hours, minutes: rest });
};

export const callReferenceWhen = ({
  durationSeconds,
  scheduledFor,
  startedAt,
  status,
}: CallReferenceRow) => {
  if (status === "live") return m.editor_references_call_live();

  const at = startedAt ?? scheduledFor ?? null;
  const parts = [
    at === null ? undefined : referenceDateLabel(at),
    durationSeconds === null || durationSeconds === undefined
      ? undefined
      : referenceDurationLabel(durationSeconds),
  ].filter((part): part is string => part !== undefined);

  return parts.length === 0 ? undefined : parts.join(" · ");
};
