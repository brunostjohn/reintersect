import type { SlackChannelConnection } from "./types";
import { m } from "@reintersect/copy/messages";
import { escapeMrkdwn, mrkdwnLink } from "@reintersect/tiptap/server";
import { Array, Match, Option, pipe } from "effect";
import {
  actionsBlock,
  SLACK_DISCONNECT_CANCEL_ACTION,
  SLACK_DISCONNECT_CONFIRM_ACTION,
  sectionBlock,
  slackButton,
  slackDate,
  slackReply,
} from "./slackBlocks";

const BILLING_PAUSE_REASONS: ReadonlyArray<string> = [
  "subscription_lapsed",
  "host_subscription_lapsed",
];

const APP_REMOVED_PAUSE_REASONS: ReadonlyArray<string> = ["app_uninstalled", "tokens_revoked"];

type PauseReason = "billing" | "appRemoved" | "delivery" | "unknown";

const pauseReason = (statusReason: Option.Option<string>) =>
  Option.match(statusReason, {
    onNone: () => "unknown" as const,
    onSome: (reason) =>
      Match.value(reason).pipe(
        Match.withReturnType<PauseReason>(),
        Match.when(
          (value) => Array.contains(BILLING_PAUSE_REASONS, value),
          () => "billing",
        ),
        Match.when(
          (value) => Array.contains(APP_REMOVED_PAUSE_REASONS, value),
          () => "appRemoved",
        ),
        Match.orElse(() => "delivery"),
      ),
  });

const names = ({ workspaceName, circleName }: SlackChannelConnection) => ({
  workspace: escapeMrkdwn(workspaceName),
  circle: escapeMrkdwn(circleName),
});

const lines = (texts: ReadonlyArray<string>) => sectionBlock(Array.join(texts, "\n"));

const sentences = (texts: ReadonlyArray<string>) => sectionBlock(Array.join(texts, " "));

const commandList = () =>
  lines([
    m.connect_slack_help_status(),
    m.connect_slack_help_link(),
    m.connect_slack_help_disconnect(),
    m.connect_slack_help_help(),
  ]);

const introduction = (channel: Option.Option<SlackChannelConnection>) =>
  Option.match(channel, {
    onNone: () => [m.connect_slack_not_connected()],
    onSome: (found) =>
      Match.value(found.state).pipe(
        Match.when("live", () => [
          m.connect_slack_connected(names(found)),
          m.connect_slack_connected_explainer(),
        ]),
        Match.when("ended", () => [
          m.connect_slack_ended({ ...names(found), date: slackDate(found.endedAt) }),
        ]),
        Match.exhaustive,
      ),
  });

export const helpReply = (channel: Option.Option<SlackChannelConnection>) => {
  const intro = introduction(channel);

  return slackReply(Array.join(intro, " "), [sentences(intro), commandList()]);
};

const pausedLines = (channel: SlackChannelConnection) => {
  const { workspace } = names(channel);
  const reason = pauseReason(channel.statusReason);

  return [
    Match.value(reason).pipe(
      Match.when("billing", () => m.connect_slack_status_paused_billing({ workspace })),
      Match.when("appRemoved", () => m.connect_slack_status_paused_app_removed()),
      Match.when("delivery", () => m.connect_slack_status_paused_delivery()),
      Match.when("unknown", () => m.connect_slack_status_paused_other()),
      Match.exhaustive,
    ),
    ...Array.map(Option.toArray(channel.pausedUntil), (until) =>
      m.connect_slack_status_paused_deadline({ date: slackDate(until) }),
    ),
    ...(reason === "appRemoved" || reason === "delivery"
      ? [m.connect_slack_status_paused_resume({ workspace })]
      : []),
  ];
};

const readOnlyLinkLine = (channel: SlackChannelConnection) =>
  Array.map(Option.toArray(channel.readOnlyUrl), (url) =>
    sectionBlock(mrkdwnLink(url, m.connect_slack_link_label())),
  );

const liveStatus = (channel: SlackChannelConnection) => {
  const connected = m.connect_slack_connected(names(channel));
  const sharing = Match.value(channel.status).pipe(
    Match.when("paused", () => pausedLines(channel)),
    Match.orElse(() => [m.connect_slack_status_active({ date: slackDate(channel.joinedAt) })]),
  );
  const others = Match.value(channel.otherWorkspaces).pipe(
    Match.when(0, () => m.connect_slack_status_no_others()),
    Match.orElse((count) => m.connect_slack_status_others({ count })),
  );

  return slackReply(connected, [
    sectionBlock(connected),
    sentences(sharing),
    sectionBlock(others),
    ...readOnlyLinkLine(channel),
  ]);
};

export const statusReply = (channel: Option.Option<SlackChannelConnection>) =>
  pipe(
    Option.filter(channel, ({ state }) => state === "live"),
    Option.match({ onNone: () => helpReply(channel), onSome: liveStatus }),
  );

export const linkReply = (channel: SlackChannelConnection) => {
  const intro = m.connect_slack_link_intro(names(channel));

  return slackReply(intro, [sectionBlock(intro), ...readOnlyLinkLine(channel)]);
};

export const disconnectConfirmReply = (channel: SlackChannelConnection) => {
  const question = m.connect_slack_disconnect_confirm(names(channel));

  return slackReply(question, [
    sectionBlock(question),
    sectionBlock(m.connect_slack_disconnect_effects(names(channel))),
    actionsBlock([
      slackButton({
        actionId: SLACK_DISCONNECT_CONFIRM_ACTION,
        label: m.common_actions_disconnect(),
        value: channel.peerId,
        danger: true,
      }),
      slackButton({
        actionId: SLACK_DISCONNECT_CANCEL_ACTION,
        label: m.common_actions_cancel(),
        value: channel.peerId,
      }),
    ]),
  ]);
};

const single = (text: string) => slackReply(text, [sectionBlock(text)]);

export const disconnectedReply = (channel: SlackChannelConnection) =>
  single(m.connect_slack_disconnect_done(names(channel)));

export const disconnectCancelledReply = () => single(m.connect_slack_disconnect_cancelled());

export const disconnectRefusedReply = (installerSlackUserId: string) =>
  single(m.connect_slack_disconnect_refused({ installer: `<@${installerSlackUserId}>` }));

export const disconnectFailedReply = () => single(m.connect_slack_disconnect_failed());

export const rateLimitedReply = () => single(m.connect_slack_rate_limited());
