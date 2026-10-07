import type { SlackButton, SlackReplyBlock } from "@reintersect/effect/schema";
import type { SlackReply } from "./types";

export const SLACK_DISCONNECT_CONFIRM_ACTION = "connect_disconnect_confirm";

export const SLACK_DISCONNECT_CANCEL_ACTION = "connect_disconnect_cancel";

export const SLACK_FORGET_CONFIRM_ACTION = "connect_forget_confirm";

export const SLACK_FORGET_CANCEL_ACTION = "connect_forget_cancel";

const SLACK_DATE_FALLBACK = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export const slackDate = (date: Date) =>
  `<!date^${Math.floor(date.getTime() / 1000)}^{date}|${SLACK_DATE_FALLBACK.format(date)}>`;

export const sectionBlock = (text: string) =>
  ({ type: "section", text: { type: "mrkdwn", text } }) satisfies SlackReplyBlock;

export const actionsBlock = (buttons: ReadonlyArray<SlackButton>) =>
  ({ type: "actions", elements: buttons }) satisfies SlackReplyBlock;

interface SlackButtonOptions {
  readonly actionId: string;
  readonly label: string;
  readonly value: string;
  readonly danger?: boolean;
}

export const slackButton = ({ actionId, label, value, danger = false }: SlackButtonOptions) =>
  ({
    type: "button",
    action_id: actionId,
    text: { type: "plain_text", text: label },
    value,
    ...(danger ? { style: "danger" as const } : {}),
  }) satisfies SlackButton;

export const slackReply = (summary: string, blocks: ReadonlyArray<SlackReplyBlock>) =>
  ({ text: summary, blocks }) satisfies SlackReply;
