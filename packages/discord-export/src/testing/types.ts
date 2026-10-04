import type { ZipFixtureEntry } from "@reintersect/chat-import/testing";

export interface DceFixtureGuild {
  readonly id: string;
  readonly name: string;
  readonly iconUrl?: string | null;
}

export interface DceFixtureChannel {
  readonly id: string;
  readonly name: string;
  readonly type?: string;
  readonly categoryId?: string | null;
  readonly category?: string | null;
  readonly topic?: string | null;
}

export interface DceFixtureChannelHeader {
  readonly id: string;
  readonly type: string;
  readonly categoryId: string | null;
  readonly category: string | null;
  readonly name: string;
  readonly topic: string | null;
}

export interface DceFixtureThread {
  readonly id: string;
  readonly name: string;
  readonly parentId: string;
  readonly type?: "GuildPublicThread" | "GuildPrivateThread" | "GuildNewsThread";
}

export interface DceFixtureRole {
  readonly id: string;
  readonly name: string;
}

export interface DceFixtureAuthor {
  readonly id: string;
  readonly name: string;
  readonly nickname?: string;
  readonly isBot?: boolean;
  readonly avatarUrl?: string;
  readonly roles?: ReadonlyArray<DceFixtureRole>;
}

export interface DceFixtureMessage {
  readonly channelId: string;
  readonly id: string;
  readonly author: DceFixtureAuthor;
  readonly content?: string;
  readonly type?: string;
  readonly timestamp?: string;
  readonly fields?: Readonly<Record<string, unknown>>;
}

export interface DceExportContents {
  readonly guild: DceFixtureGuild;
  readonly channels: ReadonlyArray<DceFixtureChannel>;
  readonly threads?: ReadonlyArray<DceFixtureThread>;
  readonly messages: ReadonlyArray<DceFixtureMessage>;
  readonly root?: string;
  readonly extraEntries?: ReadonlyArray<ZipFixtureEntry>;
}
