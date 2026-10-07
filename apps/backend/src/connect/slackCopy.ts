import { m } from "@reintersect/copy/messages";
import { escapeMrkdwn, mrkdwnLink } from "@reintersect/tiptap/server";

export interface SlackChannelNoticeOptions {
  readonly circleName: string;
  readonly workspaceName: string;
  readonly readOnlyUrl: string;
}

type SlackNoticeNames = Omit<SlackChannelNoticeOptions, "readOnlyUrl">;

const escapedNames = ({ circleName, workspaceName }: SlackNoticeNames) => ({
  workspace: escapeMrkdwn(workspaceName),
  circle: escapeMrkdwn(circleName),
});

export const slackConnectedNotice = ({ readOnlyUrl, ...names }: SlackChannelNoticeOptions) =>
  `${m.connect_slack_notice_connected(escapedNames(names))} ${mrkdwnLink(readOnlyUrl, m.connect_slack_notice_follow_along())}`;

export const slackDisconnectedNotice = (names: SlackNoticeNames) =>
  m.connect_slack_notice_disconnected(escapedNames(names));
