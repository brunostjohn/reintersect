import type { ChatImportMethod, ChatImportPersonRow } from "$lib/components/chatImport/types";
import type { PosterChannel } from "./types";
import { Array, HashSet, Option } from "effect";
import { isAlreadyHere } from "$lib/components/chatImport/people/personStatus";

type DecisionFacts = Pick<
  ChatImportPersonRow,
  "matchedMemberId" | "inviteStatus" | "inviteDecision"
>;

type FailureFacts = Pick<ChatImportPersonRow, "id" | "inviteStatus">;

const EMAIL_ADDRESS = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

export const PERSON_ROW_HEIGHT = 48;

export const recentPosterIds = (channels: readonly PosterChannel[], source: ChatImportMethod) =>
  HashSet.fromIterable(
    Array.flatMap(channels, ({ isPrivate, memberSourceIds }) =>
      isPrivate && source === "oauth" ? [] : memberSourceIds,
    ),
  );

export const canBeAllowed = (person: DecisionFacts) =>
  !isAlreadyHere(person) && person.inviteDecision !== "excluded";

export const reviewStatus = (person: DecisionFacts) => {
  if (isAlreadyHere(person)) return "alreadyHere";
  if (person.inviteStatus === "failed") return "failed";
  if (person.inviteStatus === "invited") return "emailed";
  if (person.inviteDecision === "invite") return "canJoin";

  return "notComing";
};

export const matchedMemberName = ({ matchedMember }: Pick<ChatImportPersonRow, "matchedMember">) =>
  matchedMember?.user?.name ?? "";

export const failedPersonIds = (people: readonly FailureFacts[]) =>
  Array.filterMap(people, ({ id, inviteStatus }) =>
    Option.liftPredicate(id, () => inviteStatus === "failed"),
  );

export const isEmailAddress = (value: string) => EMAIL_ADDRESS.test(value.trim());

export interface PersonSearchOptions {
  readonly person: Pick<ChatImportPersonRow, "displayName" | "realName" | "username">;
  readonly email: string;
  readonly needle: string;
}

export const matchesPersonSearch = ({ person, email, needle }: PersonSearchOptions) =>
  needle.length === 0 ||
  Array.some([person.displayName, person.realName, person.username ?? "", email], (field) =>
    field.toLowerCase().includes(needle),
  );

export interface DiscordJoinUrlOptions {
  readonly origin: string;
  readonly token: string;
}

export const discordJoinUrl = ({ origin, token }: DiscordJoinUrlOptions) =>
  new URL(`/auth/join/${encodeURIComponent(token)}`, origin).toString();
