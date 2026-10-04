import type { SourceCopy } from "./sourceCopy";
import type { ChannelEvidence, CirclePlacement, ShownSkipReason } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { channelLabel } from "$lib/components/chatImport/format";

const SAME_YEAR_DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const OTHER_YEAR_DATE = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export const shortDate = (at: number, nowMs = Date.now()) =>
  new Date(at).getFullYear() === new Date(nowMs).getFullYear()
    ? SAME_YEAR_DATE.format(at)
    : OTHER_YEAR_DATE.format(at);

const prefixLabel = (prefix: string) => channelLabel(`${prefix}-`);

const appsLine = (names: readonly string[]) => {
  const [first, second, ...rest] = names;

  if (first === undefined) return m.chat_import_evidence_apps_none();
  if (second === undefined) return m.chat_import_evidence_apps_one({ first });
  if (rest.length === 0) return m.chat_import_evidence_apps_two({ first, second });

  return m.chat_import_evidence_apps_more({ first, second, count: rest.length });
};

export interface EvidenceLineOptions {
  readonly evidence: ChannelEvidence;
  readonly circleName: (key: string) => string;
  readonly copy: SourceCopy;
}

export const evidenceLine = ({ evidence, circleName, copy }: EvidenceLineOptions) =>
  Match.value(evidence).pipe(
    Match.discriminatorsExhaustive("kind")({
      sharedPeople: ({ shared, total, circleKey }) =>
        m.chat_import_evidence_shared_people({ shared, total, circle: circleName(circleKey) }),
      namePrefix: ({ prefix }) =>
        m.chat_import_evidence_name_prefix({ prefix: prefixLabel(prefix) }),
      ownCircle: () => m.chat_import_evidence_own_circle(),
      everyoneChannel: () => copy.everyoneChannel,
      none: () => m.chat_import_evidence_best_fit(),
      apps: ({ names }) => appsLine(names),
      people: () => m.chat_import_evidence_people(),
      lastMessage: ({ at }) => m.chat_import_channel_last_message({ date: shortDate(at) }),
      noMessagesSince: ({ since }) =>
        m.chat_import_evidence_no_messages_since({ date: shortDate(since) }),
      archived: () => copy.archived,
      empty: () => m.chat_import_skipped_reason_empty(),
      user: () => m.chat_import_skipped_reason_user(),
    }),
  );

const REVIEW_REASONS = {
  circle: {
    shared: m.chat_import_review_reason_shared,
    prefix: m.chat_import_review_reason_prefix,
    bestFit: m.chat_import_review_reason_best_fit,
  },
  fold: {
    shared: m.chat_import_review_reason_fold_shared,
    prefix: m.chat_import_review_reason_fold_prefix,
    bestFit: m.chat_import_review_reason_fold_best_fit,
  },
} as const;

export interface ReviewLineOptions {
  readonly evidence: ChannelEvidence;
  readonly circle: string;
  readonly kind: keyof typeof REVIEW_REASONS;
}

export const reviewLine = ({ evidence, circle, kind }: ReviewLineOptions) => {
  const reasons = REVIEW_REASONS[kind];

  return Match.value(evidence).pipe(
    Match.discriminator("kind")("sharedPeople", ({ shared, total }) =>
      reasons.shared({ circle, shared, total }),
    ),
    Match.discriminator("kind")("namePrefix", ({ prefix }) =>
      reasons.prefix({ circle, prefix: prefixLabel(prefix) }),
    ),
    Match.orElse(() => reasons.bestFit({ circle })),
  );
};

export interface SkipReasonLabelOptions {
  readonly reason: ShownSkipReason;
  readonly windowDays: number;
  readonly copy: SourceCopy;
}

export const skipReasonLabel = ({ reason, windowDays, copy }: SkipReasonLabelOptions) =>
  Match.value(reason).pipe(
    Match.when("archived", () => copy.archived),
    Match.when("empty", () => m.chat_import_skipped_reason_empty()),
    Match.when("botFeed", () => m.chat_import_skipped_reason_bot_feed()),
    Match.when("inactive", () => m.chat_import_skipped_reason_inactive({ days: windowDays })),
    Match.when("user", () => m.chat_import_skipped_reason_user()),
    Match.exhaustive,
  );

export interface DestinationLabelOptions {
  readonly placement: CirclePlacement;
  readonly circle: string;
  readonly included: boolean;
  readonly copy: SourceCopy;
}

export const destinationLabel = ({
  placement,
  circle,
  included,
  copy,
}: DestinationLabelOptions) => {
  if (placement.kind === "skipped") return copy.staysIn;
  if (!included) return copy.stayingWith({ circle });

  return placement.kind === "fold"
    ? m.chat_import_destination_fold({ circle })
    : m.chat_import_destination_circle({ circle });
};
