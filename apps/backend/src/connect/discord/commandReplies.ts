import type { DiscordMessageComponent } from "@reintersect/effect/services";
import type { Redacted } from "effect";
import type { ChatChannelConnection } from "#connect/chat/commands/index";
import { m } from "@reintersect/copy/messages";
import { DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { escapeDiscordMarkdown } from "@reintersect/tiptap/server";
import { Array, Duration, Effect, Match, Option, Schedule } from "effect";
import { ChatCommandReply, chatPauseReason, offersResume } from "#connect/chat/commands/index";
import { isForumLikeKind } from "./access";
import { ignoreDiscordFailure } from "./notices";

const { ButtonStyle, ComponentType } = DiscordApi;

export const DISCORD_DISCONNECT_CONFIRM_PREFIX = "connect_disconnect_confirm:";

export const DISCORD_DISCONNECT_CANCEL = "connect_disconnect_cancel";

export const DISCORD_FORGET_CONFIRM_PREFIX = "connect_forget_confirm:";

export const DISCORD_FORGET_CANCEL = "connect_forget_cancel";

const UNACKNOWLEDGED_RETRY = Schedule.exponential(Duration.millis(250)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const names = ({ workspaceName, circleName }: ChatChannelConnection) => ({
  workspace: escapeDiscordMarkdown(workspaceName),
  circle: escapeDiscordMarkdown(circleName),
});

const discordDate = (date: Date) => `<t:${Math.floor(date.getTime() / 1000)}:D>`;

const message = (content: string, components: ReadonlyArray<DiscordMessageComponent> = []) => ({
  content,
  components,
});

const linkRow = (channel: ChatChannelConnection) =>
  Array.map(
    Option.toArray(channel.readOnlyUrl),
    (url) =>
      ({
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Link,
            label: m.connect_chat_link_label(),
            url,
          },
        ],
      }) satisfies DiscordMessageComponent,
  );

interface ConfirmRowOptions {
  readonly confirmId: string;
  readonly confirmLabel: string;
  readonly cancelId: string;
}

const confirmRow = ({ confirmId, confirmLabel, cancelId }: ConfirmRowOptions) =>
  ({
    type: ComponentType.ActionRow,
    components: [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Danger,
        label: confirmLabel,
        custom_id: confirmId,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Secondary,
        label: m.common_actions_cancel(),
        custom_id: cancelId,
      },
    ],
  }) satisfies DiscordMessageComponent;

const explainer = (channel: ChatChannelConnection) =>
  Option.exists(channel.channelKind, isForumLikeKind)
    ? m.connect_discord_command_forum_explainer()
    : m.connect_chat_connected_explainer();

const introduction = (channel: Option.Option<ChatChannelConnection>) =>
  Option.match(channel, {
    onNone: () => [m.connect_chat_not_connected()],
    onSome: (found) =>
      Match.value(found.state).pipe(
        Match.when("live", () => [m.connect_chat_connected(names(found)), explainer(found)]),
        Match.when("ended", () => [
          m.connect_discord_command_ended({ ...names(found), date: discordDate(found.endedAt) }),
        ]),
        Match.exhaustive,
      ),
  });

const helpMessage = (channel: Option.Option<ChatChannelConnection>) =>
  message(
    Array.join(
      [
        Array.join(introduction(channel), " "),
        Array.join(
          [
            m.connect_chat_help_status(),
            m.connect_chat_help_link(),
            m.connect_chat_help_disconnect(),
            m.connect_chat_help_forget_me(),
            m.connect_chat_help_help(),
          ],
          "\n",
        ),
      ],
      "\n\n",
    ),
  );

const pausedLines = (channel: ChatChannelConnection) => {
  const { workspace } = names(channel);
  const reason = chatPauseReason(channel.statusReason);

  return [
    Match.value(reason).pipe(
      Match.when("billing", () => m.connect_chat_status_paused_billing({ workspace })),
      Match.when("appRemoved", () => m.connect_discord_command_paused_bot_removed()),
      Match.when("delivery", () => m.connect_chat_status_paused_delivery()),
      Match.when("unknown", () => m.connect_chat_status_paused_other()),
      Match.exhaustive,
    ),
    ...Array.map(Option.toArray(channel.pausedUntil), (until) =>
      m.connect_chat_status_paused_deadline({ date: discordDate(until) }),
    ),
    ...(offersResume(reason) ? [m.connect_chat_status_paused_resume({ workspace })] : []),
  ];
};

const statusMessage = (channel: ChatChannelConnection) => {
  const sharing = Match.value(channel.status).pipe(
    Match.when("paused", () => pausedLines(channel)),
    Match.orElse(() => [m.connect_chat_status_active({ date: discordDate(channel.joinedAt) })]),
  );
  const others = Match.value(channel.otherWorkspaces).pipe(
    Match.when(0, () => m.connect_chat_status_no_others()),
    Match.orElse((count) => m.connect_chat_status_others({ count })),
  );

  return message(
    Array.join([m.connect_chat_connected(names(channel)), Array.join(sharing, " "), others], "\n"),
    linkRow(channel),
  );
};

const disconnectConfirmMessage = (channel: ChatChannelConnection) =>
  message(
    Array.join(
      [
        m.connect_chat_disconnect_confirm(names(channel)),
        m.connect_discord_command_disconnect_effects(names(channel)),
      ],
      "\n\n",
    ),
    [
      confirmRow({
        confirmId: `${DISCORD_DISCONNECT_CONFIRM_PREFIX}${channel.peerId}`,
        confirmLabel: m.common_actions_disconnect(),
        cancelId: DISCORD_DISCONNECT_CANCEL,
      }),
    ],
  );

const forgetConfirmMessage = (channel: ChatChannelConnection) =>
  message(Array.join([m.connect_chat_forget_confirm(), m.connect_chat_forget_effects()], "\n\n"), [
    confirmRow({
      confirmId: `${DISCORD_FORGET_CONFIRM_PREFIX}${channel.peerId}`,
      confirmLabel: m.connect_chat_forget_button(),
      cancelId: DISCORD_FORGET_CANCEL,
    }),
  ]);

export const discordCommandReply = (reply: ChatCommandReply) =>
  ChatCommandReply.$match(reply, {
    Help: ({ channel }) => helpMessage(channel),
    Status: ({ channel }) => statusMessage(channel),
    Link: ({ channel }) => message(m.connect_chat_link_intro(names(channel)), linkRow(channel)),
    DisconnectConfirm: ({ channel }) => disconnectConfirmMessage(channel),
    Disconnected: ({ channel }) =>
      message(m.connect_discord_command_disconnect_done(names(channel))),
    DisconnectCancelled: () => message(m.connect_chat_disconnect_cancelled()),
    DisconnectRefused: ({ installerExternalUserId }) =>
      message(
        m.connect_discord_command_disconnect_refused({
          installer: `<@${installerExternalUserId}>`,
        }),
      ),
    DisconnectFailed: () => message(m.connect_chat_disconnect_failed()),
    ForgetConfirm: ({ channel }) => forgetConfirmMessage(channel),
    ForgetQueued: () => message(m.connect_chat_forget_queued()),
    ForgetCancelled: () => message(m.connect_chat_forget_cancelled()),
    ForgetFailed: () => message(m.connect_chat_forget_failed()),
    CommandFailed: () => message(m.connect_chat_command_failed()),
    RateLimited: () => message(m.connect_discord_command_rate_limited()),
  });

export interface ReplyToDiscordInteractionOptions {
  readonly token: Redacted.Redacted<string>;
  readonly reply: ChatCommandReply;
}

export const replyToDiscordInteraction = Effect.fn("connect.discord.replyToInteraction")(
  function* ({ token, reply }: ReplyToDiscordInteractionOptions) {
    const discord = yield* DiscordConnect;

    const { content, components } = discordCommandReply(reply);

    yield* discord
      .editOriginalInteractionResponse({
        token,
        body: { content, components: [...components], allowed_mentions: { parse: [] } },
      })
      .pipe(
        Effect.retry({
          schedule: UNACKNOWLEDGED_RETRY,
          while: (error) => error._tag === "DiscordRequestError" && error.reason === "notFound",
        }),
        ignoreDiscordFailure("Could not answer a Discord interaction"),
      );
  },
);
