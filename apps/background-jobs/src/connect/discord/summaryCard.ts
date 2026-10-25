import type { CallSummary, CallSummaryAgreement, CallSummaryItem } from "@reintersect/calls";
import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { CallSource, SummaryOwners } from "#connect/calls/source";
import type { ReintersectWorkspaces } from "#connect/slack/types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { voiceNumberName } from "@reintersect/effect/calls";
import { actorIdentity } from "@reintersect/effect/utils";
import { escapeDiscordMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, pipe } from "effect";
import { loadSummaryCredits, summaryStepOwner } from "#connect/calls/source";
import { botRendering } from "#connect/discord/botMessage";
import {
  DISCORD_EMBED_DESCRIPTION_MAX_CHARS,
  DISCORD_EMBED_TITLE_MAX_CHARS,
} from "#connect/discord/cards";
import { clipText } from "#connect/discord/names";
import {
  externalPersonName,
  loadReintersectWorkspaces,
  localPersonName,
} from "#connect/slack/names";

const AGREED_LIMIT = 5;

const NEXT_STEPS_LIMIT = 8;

const DUE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const isAgreement = (item: CallSummaryItem): item is CallSummaryAgreement =>
  item._tag === "agreement";

const fitLines = (lines: ReadonlyArray<string>, max: number) =>
  Array.reduce(lines, "", (text, line) => {
    const next = text === "" ? line : `${text}\n${line}`;

    return next.length > max ? text : next;
  });

interface ParticipantNameOptions {
  readonly participant: CallSource["participants"][number];
  readonly voiceNumbers: ReadonlyMap<string, number>;
  readonly workspaces: ReintersectWorkspaces;
  readonly sourcePeer: TeamConnectionPeer;
}

const participantName = ({
  participant,
  voiceNumbers,
  workspaces,
  sourcePeer,
}: ParticipantNameOptions) => {
  const memberName = () =>
    Option.map(Option.fromNullable(participant.member?.actor), (actor) =>
      localPersonName({ name: actorIdentity(actor).name, workspaces, sourcePeer }),
    );

  return Match.value(participant.kind).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when("member", memberName),
    Match.when("external", () =>
      Option.flatMap(Option.fromNullable(participant.actor), (actor) =>
        Option.map(Option.fromNullable(actor.displayName), (name) =>
          externalPersonName({
            name,
            sourcePeerId: actor.sourcePeerId,
            externalWorkspaceName: actor.externalWorkspaceName,
            workspaces,
          }),
        ),
      ),
    ),
    Match.when("guest", () => Option.fromNullable(participant.guestName)),
    Match.when("agent", () => Option.none()),
    Match.when("voice", () =>
      Option.orElse(memberName(), () =>
        Option.some(
          participant.person?.name ??
            voiceNumberName(voiceNumbers.get(participant.id) ?? (participant.voiceIndex ?? 0) + 1),
        ),
      ),
    ),
    Match.exhaustive,
  );
};

export interface SummaryOwnerNamesOptions {
  readonly call: CallSource;
  readonly connectionId: string;
  readonly sourcePeer: TeamConnectionPeer;
}

export const summaryOwnerNames = Effect.fn("connect.discord.summaryOwnerNames")(function* ({
  call,
  connectionId,
  sourcePeer,
}: SummaryOwnerNamesOptions) {
  const { handles, probableRefs } = yield* loadSummaryCredits(call);
  const workspaces = yield* loadReintersectWorkspaces(connectionId);

  const voiceNumbers = voiceDisplayNumbers(call.participants);
  const names = new Map(
    Array.filterMap(call.participants, (participant) =>
      Option.all([
        Option.fromNullable(handles.get(participant.id)),
        participantName({ participant, voiceNumbers, workspaces, sourcePeer }),
      ]),
    ),
  );

  return { names, probableRefs } satisfies SummaryOwners;
});

export interface RenderDiscordSummaryCardOptions {
  readonly summary: CallSummary;
  readonly ownerNames: SummaryOwners;
  readonly recapUrl: string;
}

export const renderDiscordSummaryCard = ({
  summary,
  ownerNames,
  recapUrl,
}: RenderDiscordSummaryCardOptions) => {
  const agreements = pipe(
    summary.topics,
    Array.flatMap(({ items }) => items),
    Array.filter(isAgreement),
  );
  const nextStepLine = ({ text, owner, due }: CallSummary["nextSteps"][number], index: number) =>
    Array.join(
      [
        `- ${escapeDiscordMarkdown(text)}`,
        ...Array.map(
          Option.toArray(summaryStepOwner(ownerNames, owner, index)),
          escapeDiscordMarkdown,
        ),
        ...Array.map(Option.toArray(Option.fromNullable(due)), (date) =>
          m.connect_discord_summary_due({
            date: DUE_FORMAT.format(Date.parse(`${date}T00:00:00Z`)),
          }),
        ),
      ],
      " · ",
    );
  const section = (heading: string, lines: ReadonlyArray<string>) =>
    Array.match(lines, {
      onEmpty: () => [],
      onNonEmpty: (present) => ["", `**${heading}**`, ...present],
    });
  const description = fitLines(
    [
      escapeDiscordMarkdown(summary.overview.text),
      ...section(
        m.connect_discord_summary_agreed(),
        Array.map(
          Array.take(agreements, AGREED_LIMIT),
          ({ text }) => `- ${escapeDiscordMarkdown(text)}`,
        ),
      ),
      ...section(
        m.connect_discord_summary_next_steps(),
        Array.map(Array.take(summary.nextSteps, NEXT_STEPS_LIMIT), nextStepLine),
      ),
    ],
    DISCORD_EMBED_DESCRIPTION_MAX_CHARS,
  );
  const counts = Array.filterMap(
    [
      [agreements.length, m.connect_discord_summary_agreed_count({ count: agreements.length })],
      [
        summary.nextSteps.length,
        m.connect_discord_summary_next_steps_count({ count: summary.nextSteps.length }),
      ],
      [
        summary.topics.length,
        m.connect_discord_summary_topics_count({ count: summary.topics.length }),
      ],
    ] as const,
    ([count, label]) => Option.liftPredicate(label, () => count > 0),
  );

  return botRendering(
    [
      {
        author: { name: m.connect_discord_summary_heading() },
        title: clipText(summary.headline, DISCORD_EMBED_TITLE_MAX_CHARS),
        description,
        ...Array.match(counts, {
          onEmpty: () => ({}),
          onNonEmpty: (labels) => ({ footer: { text: Array.join(labels, " · ") } }),
        }),
      },
    ],
    [{ label: m.connect_discord_view_in_full(), url: recapUrl }],
  );
};
