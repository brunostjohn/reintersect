import type { CallSource } from "#connect/calls/source";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { escapeMrkdwn, mrkdwnLink } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option } from "effect";
import { callDisplayTitle, callJoinUrl, formatCallTime } from "#calls/display";
import { captureCallMirrored } from "#connect/calls/followUps";
import { callViewUrl } from "#connect/calls/links";
import { joinedPeopleCount, loadCallSource } from "#connect/calls/source";
import { isChatConversation } from "#connect/messages/conversations";
import { ensureObject } from "#connect/replicas";
import { BotMessageResult, upsertBotMessage } from "#connect/slack/botMessage";
import { slackThread } from "#connect/slack/threads";
import { contentHash } from "#connect/transform";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const SECONDS_PER_MINUTE = 60;

type FormatTime = (call: CallSource, at: Date) => string;

export const slackCallTime: FormatTime = (call, at) =>
  `<!date^${Math.floor(at.getTime() / 1000)}^{date_short_pretty} at {time}|${escapeMrkdwn(
    formatCallTime({ at, timeZone: call.timeZone }),
  )}>`;

const plainTime: FormatTime = (call, at) => formatCallTime({ at, timeZone: call.timeZone });

const peopleLabel = (count: number) => (count === 1 ? "1 person" : `${count} people`);

const minutesLabel = (minutes: number) => `${minutes} min`;

export const callStatusLine = (call: CallSource, formatTime: FormatTime) =>
  Match.value(call.status).pipe(
    Match.when("scheduled", () =>
      Array.join(
        [
          Option.match(Option.fromNullable(call.scheduledFor), {
            onNone: () => "Starting soon",
            onSome: (at) => `Scheduled for ${formatTime(call, at)}`,
          }),
          ...Array.map(Option.toArray(Option.fromNullable(call.durationMinutes)), minutesLabel),
        ],
        " · ",
      ),
    ),
    Match.when("live", () => "Live now"),
    Match.when("ended", () =>
      Array.join(
        [
          "Ended",
          ...Array.map(Option.toArray(Option.fromNullable(call.durationSeconds)), (seconds) =>
            minutesLabel(Math.max(1, Math.round(seconds / SECONDS_PER_MINUTE))),
          ),
          ...Array.map(
            Array.filter([joinedPeopleCount(call)], (count) => count > 0),
            peopleLabel,
          ),
        ],
        " · ",
      ),
    ),
    Match.when("cancelled", () => "Cancelled"),
    Match.exhaustive,
  );

export interface RenderCallSlackCardOptions {
  readonly call: CallSource;
  readonly title: string;
  readonly viewUrl: string;
  readonly joinable: boolean;
}

export const renderCallSlackCard = ({
  call,
  title,
  viewUrl,
  joinable,
}: RenderCallSlackCardOptions) => {
  const open = joinable && (call.status === "scheduled" || call.status === "live");
  const links = [
    ...(open ? [mrkdwnLink(callJoinUrl(call.shareToken), "Join the call")] : []),
    mrkdwnLink(viewUrl, "View in full"),
  ];
  const blocks = [
    { type: "header", text: { type: "plain_text", text: "Call" } },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${escapeMrkdwn(title)}*\n${callStatusLine(call, slackCallTime)}`,
      },
    },
    { type: "section", text: { type: "mrkdwn", text: Array.join(links, " · ") } },
  ];
  const text = escapeMrkdwn(`Call: ${title} · ${callStatusLine(call, plainTime)}`);

  return { text, blocks, hash: contentHash({ text, blocks }) };
};

interface CallCardPlacement {
  readonly rootObjectId: string | null;
  readonly threadTs: Option.Option<string>;
}

const isCallCardPostable = ({ status, scheduledFor, startedAt }: CallSource) =>
  status === "live" ||
  (status === "scheduled" && scheduledFor !== null) ||
  (status === "ended" && startedAt !== null);

export const applyCallToSlack = Effect.fn("connect.calls.applyToSlack")(function* (
  context: SlackDeliveryContext,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const source = yield* loadCallSource(delivery.sourceRowId);

  if (Option.isNone(source)) return ApplyOutcome.skipped({ reason: "source_missing" });

  const call = source.value;
  const thread = yield* slackThread({
    targetPeerId: targetPeer.id,
    rootPostId: call.postId,
    repliesToId: null,
  });
  const placement = yield* Option.match(thread, {
    onSome: ({ rootObjectId, anchorTs }) =>
      Effect.succeedSome<CallCardPlacement>({ rootObjectId, threadTs: Option.some(anchorTs) }),
    onNone: () =>
      Effect.map(isChatConversation(call.postId), (chat) =>
        Option.liftPredicate<CallCardPlacement>(
          { rootObjectId: null, threadTs: Option.none() },
          () => chat,
        ),
      ),
  });

  if (Option.isNone(placement)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const { rootObjectId, threadTs } = placement.value;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: call.id,
    kind: "call",
    rootObjectId,
    parentObjectId: rootObjectId,
  });

  if (object.retractedAt !== null) return ApplyOutcome.skipped({ reason: "retracted" });

  const viewUrl = yield* callViewUrl({ connection, sourcePeerId: sourcePeer.id, call });
  const title = yield* callDisplayTitle(call);
  const result = yield* upsertBotMessage({
    context,
    objectId: object.id,
    threadTs,
    rendering: renderCallSlackCard({
      call,
      title,
      viewUrl,
      joinable: Array.contains(CONNECT_RECEIVING_PEER_STATUSES, sourcePeer.status),
    }),
    postable: isCallCardPostable(call),
  });

  return yield* BotMessageResult.$match(result, {
    Posted: () =>
      captureCallMirrored(
        { connection, peerKind: "slack", originCallId: call.id, targetPeerId: targetPeer.id },
        call.status,
      ).pipe(Effect.as(ApplyOutcome.delivered())),
    Updated: () => Effect.succeed(ApplyOutcome.delivered()),
    Skipped: ({ reason }) => Effect.succeed(ApplyOutcome.skipped({ reason })),
  });
});
