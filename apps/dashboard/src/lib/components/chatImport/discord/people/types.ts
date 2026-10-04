import type { ConfirmDiscordPeopleSuccess } from "@reintersect/backend/client";
import type { Option } from "effect";
import type { ConfirmDiscordPeopleOptions } from "$lib/components/chatImport/discord/types";
import type { ChatImportChannelRow, ChatImportPersonRow } from "$lib/components/chatImport/types";

export type ConfirmDiscordPeopleResult = typeof ConfirmDiscordPeopleSuccess.Type;

export interface DiscordPeopleActions {
  readonly confirmDiscordPeople: (options: ConfirmDiscordPeopleOptions) => void;
  readonly discordPeopleResult: Option.Option<ConfirmDiscordPeopleResult>;
  readonly isPending: (name: "confirmDiscordPeople") => boolean;
}

export type DiscordPeopleFilter = "recent" | "others" | "suggested";

export type DiscordPersonStatus =
  | "alreadyHere"
  | "canJoin"
  | "waitingForLink"
  | "emailed"
  | "notComing"
  | "failed";

export type PosterChannel = Pick<ChatImportChannelRow, "isPrivate" | "memberSourceIds">;

export interface DiscordPersonEntry {
  readonly person: ChatImportPersonRow;
  readonly recent: boolean;
  readonly here: boolean;
  readonly selectable: boolean;
}

export interface DiscordReviewEntry {
  readonly person: ChatImportPersonRow;
  readonly status: DiscordPersonStatus;
  readonly email: string;
  readonly memberName: string;
}

export interface PickableMember {
  readonly id: string;
  readonly user?:
    | {
        readonly name: string;
        readonly email: string;
        readonly image?: string | null;
      }
    | undefined;
}

export interface MemberPickerOption {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly imageUrl: string | null;
}

export interface MemberPickerTarget {
  readonly name: string;
}
