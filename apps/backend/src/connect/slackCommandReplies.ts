import type { ChatChannelConnection } from "#connect/chat/commands/index";
import { m } from "@reintersect/copy/messages";
import { escapeMrkdwn, mrkdwnLink } from "@reintersect/tiptap/server";
import { Array, Match, Option } from "effect";
import { ChatCommandReply, chatPauseReason, offersResume } from "#connect/chat/commands/index";
import {
  actionsBlock,
  SLACK_DISCONNECT_CANCEL_ACTION,
  SLACK_DISCONNECT_CONFIRM_ACTION,
  SLACK_FORGET_CANCEL_ACTION,
  SLACK_FORGET_CONFIRM_ACTION,
  sectionBlock,
  slackButton,
  slackDate,
  slackReply,
} from "./slackBlocks";

const names = ({ workspaceName, circleName }: ChatChannelConnection) => ({
  workspace: escapeMrkdwn(workspaceName),
  circle: escapeMrkdwn(circleName),
});

const lines = (texts: ReadonlyArray<string>) => sectionBlock(Array.join(texts, "\n"));

const sentences = (texts: ReadonlyArray<string>) => sectionBlock(Array.join(texts, " "));

const single = (text: string) => slackReply(text, [sectionBlock(text)]);

const commandList = () =>
  lines([
    m.connect_chat_help_status(),
    m.connect_chat_help_link(),
    m.connect_chat_help_disconnect(),
    m.connect_chat_help_forget_me(),
    m.connect_chat_help_help(),
  ]);

const introduction = (channel: Option.Option<ChatChannelConnection>) =>
  Option.match(channel, {
    onNone: () => [m.connect_chat_not_connected()],
    onSome: (found) =>
      Match.value(found.state).pipe(
        Match.when("live", () => [
          m.connect_chat_connected(names(found)),
          m.connect_chat_connected_explainer(),
        ]),
        Match.when("ended", () => [
          m.connect_slack_ended({ ...names(found), date: slackDate(found.endedAt) }),
        ]),
        Match.exhaustive,
      ),
  });

const helpReply = (channel: Option.Option<ChatChannelConnection>) => {
  const intro = introduction(channel);

  return slackReply(Array.join(intro, " "), [sentences(intro), commandList()]);
};

const pausedLines = (channel: ChatChannelConnection) => {
  const { workspace } = names(channel);
  const reason = chatPauseReason(channel.statusReason);

  return [
    Match.value(reason).pipe(
      Match.when("billing", () => m.connect_chat_status_paused_billing({ workspace })),
      Match.when("appRemoved", () => m.connect_slack_status_paused_app_removed()),
      Match.when("delivery", () => m.connect_chat_status_paused_delivery()),
      Match.when("unknown", () => m.connect_chat_status_paused_other()),
      Match.exhaustive,
    ),
    ...Array.map(Option.toArray(channel.pausedUntil), (until) =>
      m.connect_chat_status_paused_deadline({ date: slackDate(until) }),
    ),
    ...(offersResume(reason) ? [m.connect_chat_status_paused_resume({ workspace })] : []),
  ];
};

const readOnlyLinkLine = (channel: ChatChannelConnection) =>
  Array.map(Option.toArray(channel.readOnlyUrl), (url) =>
    sectionBlock(mrkdwnLink(url, m.connect_chat_link_label())),
  );

const statusReply = (channel: ChatChannelConnection) => {
  const connected = m.connect_chat_connected(names(channel));
  const sharing = Match.value(channel.status).pipe(
    Match.when("paused", () => pausedLines(channel)),
    Match.orElse(() => [m.connect_chat_status_active({ date: slackDate(channel.joinedAt) })]),
  );
  const others = Match.value(channel.otherWorkspaces).pipe(
    Match.when(0, () => m.connect_chat_status_no_others()),
    Match.orElse((count) => m.connect_chat_status_others({ count })),
  );

  return slackReply(connected, [
    sectionBlock(connected),
    sentences(sharing),
    sectionBlock(others),
    ...readOnlyLinkLine(channel),
  ]);
};

const linkReply = (channel: ChatChannelConnection) => {
  const intro = m.connect_slack_link_intro(names(channel));

  return slackReply(intro, [sectionBlock(intro), ...readOnlyLinkLine(channel)]);
};

const disconnectConfirmReply = (channel: ChatChannelConnection) => {
  const question = m.connect_chat_disconnect_confirm(names(channel));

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

const forgetConfirmReply = (channel: ChatChannelConnection) => {
  const question = m.connect_chat_forget_confirm();

  return slackReply(question, [
    sectionBlock(question),
    sectionBlock(m.connect_chat_forget_effects()),
    actionsBlock([
      slackButton({
        actionId: SLACK_FORGET_CONFIRM_ACTION,
        label: m.connect_chat_forget_button(),
        value: channel.peerId,
        danger: true,
      }),
      slackButton({
        actionId: SLACK_FORGET_CANCEL_ACTION,
        label: m.common_actions_cancel(),
        value: channel.peerId,
      }),
    ]),
  ]);
};

export const slackCommandReply = (reply: ChatCommandReply) =>
  ChatCommandReply.$match(reply, {
    Help: ({ channel }) => helpReply(channel),
    Status: ({ channel }) => statusReply(channel),
    Link: ({ channel }) => linkReply(channel),
    DisconnectConfirm: ({ channel }) => disconnectConfirmReply(channel),
    Disconnected: ({ channel }) => single(m.connect_slack_disconnect_done(names(channel))),
    DisconnectCancelled: () => single(m.connect_chat_disconnect_cancelled()),
    DisconnectRefused: ({ installerExternalUserId }) =>
      single(m.connect_slack_disconnect_refused({ installer: `<@${installerExternalUserId}>` })),
    DisconnectFailed: () => single(m.connect_chat_disconnect_failed()),
    ForgetConfirm: ({ channel }) => forgetConfirmReply(channel),
    ForgetQueued: () => single(m.connect_chat_forget_queued()),
    ForgetCancelled: () => single(m.connect_chat_forget_cancelled()),
    ForgetFailed: () => single(m.connect_chat_forget_failed()),
    CommandFailed: () => single(m.connect_chat_command_failed()),
    RateLimited: () => single(m.connect_slack_rate_limited()),
  });
