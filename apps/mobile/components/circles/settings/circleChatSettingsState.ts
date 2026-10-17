import type { TeamKind } from "@reintersect/effect/schema";
import { TeamKindSchema } from "@reintersect/effect/schema";
import { Array } from "effect";

export interface CircleChatSettingsTeam {
  readonly kind: TeamKind;
  readonly chatCapable: boolean;
}

interface CircleChatSettingsStateOptions {
  readonly flag: boolean | undefined;
  readonly team: CircleChatSettingsTeam | undefined;
  readonly settled: boolean;
}

export const circleChatSettingsState = ({
  flag,
  team,
  settled,
}: CircleChatSettingsStateOptions) => {
  if (flag === undefined) return "pending";
  if (flag !== true) return "unavailable";
  if (team === undefined) return settled ? "unavailable" : "pending";
  if (!team.chatCapable) return "unavailable";

  return team.kind === "chat" ? "chat" : "posts";
};

export type CircleChatSettingsState = ReturnType<typeof circleChatSettingsState>;

interface KindEditableOptions {
  readonly state: CircleChatSettingsState;
  readonly kindLock: TeamKind | undefined;
}

export const circleKindEditable = ({ state, kindLock }: KindEditableOptions) =>
  state === "chat" || state === "posts" || kindLock !== undefined;

interface CircleKindOptionsOptions {
  readonly kind: TeamKind;
  readonly lockedKind: TeamKind | undefined;
}

export const circleKindOptions = ({ kind, lockedKind }: CircleKindOptionsOptions) =>
  Array.map(TeamKindSchema.literals, (option) => {
    const blocked = lockedKind !== undefined && option !== lockedKind;

    return {
      kind: option,
      selected: option === kind,
      blocked,
      lockedKind: blocked ? lockedKind : undefined,
    };
  });
