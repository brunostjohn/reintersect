import type { CallSummary, CallSummaryAgreement, CallSummaryItem } from "@reintersect/calls";
import type { CallSource, SummaryOwners } from "#connect/calls/source";
import type { ReintersectWorkspaces, SlackDeliveryContext } from "#connect/slack/types";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { voiceNumberName } from "@reintersect/effect/calls";
import { Slack } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { escapeMrkdwn, mrkdwnLink } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, pipe } from "effect";
import { captureCallSummaryMirrored } from "#connect/calls/followUps";
import { callSummaryOriginRowId } from "#connect/calls/ids";
import { callRecapUrl } from "#connect/calls/links";
import {
  loadCallSource,
  loadSummaryCredits,
  summaryStepOwner,
  visibleSummary,
} from "#connect/calls/source";
import { ensureObject, findObject } from "#connect/replicas";
import {
  BotMessageResult,
  findSlackMessageReplica,
  isMessageGone,
  upsertBotMessage,
} from "#connect/slack/botMessage";
import {
  externalPersonName,
  loadReintersectWorkspaces,
  localPersonName,
} from "#connect/slack/names";
import { contentHash } from "#connect/transform";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const AGREED_LIMIT = 5;

const NEXT_STEPS_LIMIT = 8;

const SLACK_SECTION_MAX_CHARS = 3000;

const DUE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const isAgreement = (item: CallSummaryItem): item is CallSummaryAgreement =>
  item._tag === "agreement";

const counted = (count: number, one: string, other: string) =>
  count === 1 ? `1 ${one}` : `${count} ${other}`;

const fitSection = (heading: string, lines: ReadonlyArray<string>) =>
  Array.reduce(lines, `*${heading}*`, (text, line) =>
    text.length + line.length + 1 > SLACK_SECTION_MAX_CHARS ? text : `${text}\n${line}`,
  );

interface ParticipantNameOptions {
  readonly participant: CallSource["participants"][number];
  readonly voiceNumbers: ReadonlyMap<string, number>;
  readonly workspaces: ReintersectWorkspaces;
  readonly sourcePeer: SlackDeliveryContext["sourcePeer"];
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

interface OwnerNamesOptions {
  readonly call: CallSource;
  readonly connectionId: string;
  readonly sourcePeer: SlackDeliveryContext["sourcePeer"];
}

const ownerNamesByHandle = Effect.fn("connect.calls.summaryOwnerNames")(function* ({
  call,
  connectionId,
  sourcePeer,
}: OwnerNamesOptions) {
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

export interface RenderCallSummaryOptions {
  readonly summary: CallSummary;
  readonly ownerNames: SummaryOwners;
  readonly recapUrl: string;
}

export const renderCallSummarySlackBlocks = ({
  summary,
  ownerNames,
  recapUrl,
}: RenderCallSummaryOptions) => {
  const agreements = pipe(
    summary.topics,
    Array.flatMap(({ items }) => items),
    Array.filter(isAgreement),
  );
  const nextStepLine = ({ text, owner, due }: CallSummary["nextSteps"][number], index: number) =>
    Array.join(
      [
        `• ${escapeMrkdwn(text)}`,
        ...Array.map(Option.toArray(summaryStepOwner(ownerNames, owner, index)), escapeMrkdwn),
        ...Array.map(
          Option.toArray(Option.fromNullable(due)),
          (date) => `due ${DUE_FORMAT.format(Date.parse(`${date}T00:00:00Z`))}`,
        ),
      ],
      " · ",
    );
  const sections = [
    ...Array.match(agreements, {
      onEmpty: () => [],
      onNonEmpty: (items) => [
        fitSection(
          "Agreed",
          Array.map(Array.take(items, AGREED_LIMIT), ({ text }) => `• ${escapeMrkdwn(text)}`),
        ),
      ],
    }),
    ...Array.match(summary.nextSteps, {
      onEmpty: () => [],
      onNonEmpty: (steps) => [
        fitSection("Next steps", Array.map(Array.take(steps, NEXT_STEPS_LIMIT), nextStepLine)),
      ],
    }),
  ];
  const counts = Array.filter(
    [
      [agreements.length, `${agreements.length} agreed`],
      [summary.nextSteps.length, counted(summary.nextSteps.length, "next step", "next steps")],
      [summary.topics.length, counted(summary.topics.length, "topic", "topics")],
    ] as const,
    ([count]) => count > 0,
  );
  const blocks = [
    { type: "header", text: { type: "plain_text", text: "Call summary" } },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${escapeMrkdwn(summary.headline)}*\n${escapeMrkdwn(summary.overview.text)}`,
      },
    },
    ...Array.map(sections, (text) => ({ type: "section", text: { type: "mrkdwn", text } })),
    ...Array.match(counts, {
      onEmpty: () => [],
      onNonEmpty: (entries) => [
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: Array.join(
                Array.map(entries, ([, label]) => label),
                " · ",
              ),
            },
          ],
        },
      ],
    }),
    { type: "section", text: { type: "mrkdwn", text: mrkdwnLink(recapUrl, "View in full") } },
  ];
  const fallback = escapeMrkdwn(`Call summary: ${summary.headline}`);

  return { text: fallback, blocks, hash: contentHash({ text: fallback, blocks }) };
};

const removeSummaryMessage = Effect.fn("connect.calls.removeSlackSummary")(function* (
  context: SlackDeliveryContext,
  objectId: string,
) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const existing = yield* findSlackMessageReplica({ objectId, peerId: context.targetPeer.id });
  const posted = Option.flatMap(existing, ({ id, chatMessageId }) =>
    Option.map(Option.fromNullable(chatMessageId), (ts) => ({ id, ts })),
  );

  if (Option.isNone(posted)) return ApplyOutcome.skipped({ reason: "not_mirrored" });

  yield* slack
    .deleteMessage({ token: context.token, channelId: context.channelId, ts: posted.value.ts })
    .pipe(Effect.catchIf(isMessageGone, () => Effect.void));
  yield* db.connectReplica.delete({ where: { id: posted.value.id }, select: { id: true } });

  return ApplyOutcome.delivered();
});

export const applyCallSummaryToSlack = Effect.fn("connect.calls.applySummaryToSlack")(function* (
  context: SlackDeliveryContext,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const source = yield* loadCallSource(delivery.sourceRowId);

  if (Option.isNone(source)) return ApplyOutcome.skipped({ reason: "source_missing" });

  const call = source.value;
  const callObject = yield* findObject({ originPeerId: sourcePeer.id, originRowId: call.id });
  const card = yield* Effect.transposeMapOption(callObject, ({ id }) =>
    findSlackMessageReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const anchor = pipe(
    card,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ chatAnchorId, chatMessageId }) =>
      Option.fromNullable(chatAnchorId ?? chatMessageId),
    ),
  );

  if (Option.isNone(callObject) || Option.isNone(anchor)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  if (callObject.value.retractedAt !== null) return ApplyOutcome.skipped({ reason: "retracted" });

  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: callSummaryOriginRowId(call.id),
    kind: "callSummary",
    rootObjectId: callObject.value.rootObjectId,
    parentObjectId: callObject.value.id,
  });
  const summary = visibleSummary(call);

  if (Option.isNone(summary)) return yield* removeSummaryMessage(context, object.id);

  const ownerNames = yield* ownerNamesByHandle({
    call,
    connectionId: delivery.connectionId,
    sourcePeer,
  });
  const recapUrl = yield* callRecapUrl({ connection, sourcePeerId: sourcePeer.id, call });
  const result = yield* upsertBotMessage({
    context,
    objectId: object.id,
    threadTs: anchor,
    rendering: renderCallSummarySlackBlocks({ summary: summary.value, ownerNames, recapUrl }),
    postable: true,
  });
  const delivered = Effect.transposeMapOption(Option.fromNullable(call.summaryAt), (summaryAt) =>
    captureCallSummaryMirrored(
      { connection, peerKind: "slack", originCallId: call.id, targetPeerId: targetPeer.id },
      summaryAt,
    ),
  ).pipe(Effect.as(ApplyOutcome.delivered()));

  return yield* BotMessageResult.$match(result, {
    Posted: () => delivered,
    Updated: () => delivered,
    Skipped: ({ reason }) => Effect.succeed(ApplyOutcome.skipped({ reason })),
  });
});
