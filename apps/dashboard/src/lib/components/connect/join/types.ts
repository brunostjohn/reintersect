export interface SlackInstallChannel {
  readonly id: string;
  readonly name: string;
  readonly isPrivate: boolean;
  readonly isMember: boolean;
  readonly memberCount?: number | undefined;
}

export interface SlackInstallation {
  readonly slackTeamName: string;
  readonly slackTeamIconUrl: string | null;
}

export interface ChosenChannel {
  readonly channelName: string;
  readonly readOnlyUrl: string;
}

export interface ReintersectViewer {
  readonly workspaceName: string;
}
