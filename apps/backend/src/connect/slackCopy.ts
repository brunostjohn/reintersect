import { escapeMrkdwn, mrkdwnLink } from "@reintersect/tiptap/server";

export interface SlackChannelNoticeOptions {
  readonly circleName: string;
  readonly workspaceName: string;
  readonly readOnlyUrl: string;
}

export const slackConnectedNotice = ({
  circleName,
  workspaceName,
  readOnlyUrl,
}: SlackChannelNoticeOptions) =>
  `This channel is now connected to ${escapeMrkdwn(workspaceName)}'s ${escapeMrkdwn(circleName)} circle on Reintersect. Each message here opens a conversation their team can see; reply in threads to keep it together. ${mrkdwnLink(readOnlyUrl, "Follow along on Reintersect")}`;

export const slackDisconnectedNotice = ({
  circleName,
  workspaceName,
}: Omit<SlackChannelNoticeOptions, "readOnlyUrl">) =>
  `This channel is no longer connected to ${escapeMrkdwn(workspaceName)}'s ${escapeMrkdwn(circleName)} circle on Reintersect. Messages here stay in Slack and are no longer shared.`;
