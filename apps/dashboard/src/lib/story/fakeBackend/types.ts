import type {
  SlackImportChannelRow,
  SlackImportGroupRow,
  SlackImportRow,
} from "$lib/components/slackImport/types";

export type FlowSpeed = "instant" | "realistic";

export type SlackSkipReason = NonNullable<SlackImportChannelRow["skipReason"]>;

export type SlackImportFields = Omit<
  SlackImportRow,
  "groups" | "channels" | "exportParts" | "sharedTeams"
>;

export type SlackGroupFields = Omit<SlackImportGroupRow, "channels">;

export interface WorkspaceChannelSeed {
  readonly name: string;
  readonly group: string | null;
  readonly messages: number;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number;
  readonly isPrivate: boolean;
  readonly isGeneral: boolean;
  readonly isArchived: boolean;
  readonly skipReason: Exclude<SlackSkipReason, "user" | "private"> | null;
  readonly sharedWith: ReadonlyArray<string>;
}

export interface SharedTeamSeed {
  readonly teamId: string;
  readonly name: string | null;
  readonly iconUrl: string | null;
}

export interface WorkspaceGroupSeed {
  readonly key: string;
  readonly name: string;
  readonly emoji: string;
  readonly reason: string | null;
  readonly isGeneral: boolean;
}

export interface WorkspacePersonSeed {
  readonly key: string;
  readonly displayName: string;
  readonly realName: string;
  readonly title: string;
  readonly email: string | null;
  readonly isAdmin: boolean;
  readonly isGuest: boolean;
  readonly isBot: boolean;
  readonly matchedMember: boolean;
  readonly matchedUser: boolean;
  readonly tz: string;
}

export interface DetectedIntegrationSeed {
  readonly slug: string;
  readonly name: string;
  readonly source: "bot" | "log";
}

export interface SlackWorkspaceSeed {
  readonly teamId: string;
  readonly teamName: string;
  readonly teamDomain: string;
  readonly emailDomain: string;
  readonly iconUrl: string;
  readonly channels: ReadonlyArray<WorkspaceChannelSeed>;
  readonly sharedTeams: ReadonlyArray<SharedTeamSeed>;
  readonly groups: ReadonlyArray<WorkspaceGroupSeed>;
  readonly people: ReadonlyArray<WorkspacePersonSeed>;
  readonly customEmojiCount: number;
  readonly customEmojiSkipped: number;
  readonly bookmarks: number;
  readonly threadsTotal: number;
  readonly repliesTotal: number;
  readonly conversationsPromoted: number;
  readonly filesTotal: number;
  readonly detectedIntegrations: ReadonlyArray<DetectedIntegrationSeed>;
  readonly snapshotMs: number;
  readonly proposalMs: number;
}

export interface SlackFailurePlan {
  readonly proposalFailures: number;
  readonly circlesFailures: number;
  readonly expireFirstHandoff: boolean;
  readonly rejectExportName: RegExp | null;
}

export interface StoryCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
}

export type SlackStage =
  | "connect"
  | "circles"
  | "partners"
  | "people"
  | "announce"
  | "extras"
  | "export"
  | "importing"
  | "done";
