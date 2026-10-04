import type { ChatImportHistoryRow, ChatImportPersonRow } from "$lib/components/chatImport/types";
import type { JoinLinkView } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import {
  canBeAllowed,
  discordJoinUrl,
} from "$lib/components/chatImport/discord/people/discordPeople";

type JoinLinkRow = Pick<
  ChatImportHistoryRow,
  | "id"
  | "provider"
  | "status"
  | "sourceWorkspaceName"
  | "joinToken"
  | "joinedCount"
  | "joinLinkDisabledAt"
>;

const JOINABLE_STATUSES: ReadonlyArray<JoinLinkRow["status"]> = ["active", "completed"];

const PROTOCOL = /^https?:\/\//;

export const joinLinkView = (
  rows: ReadonlyArray<JoinLinkRow>,
  origin: string,
): JoinLinkView | null =>
  pipe(
    Array.findFirst(
      rows,
      (row) =>
        row.provider === "discord" &&
        row.joinToken !== null &&
        Array.contains(JOINABLE_STATUSES, row.status),
    ),
    Option.flatMap((row) =>
      Option.map(Option.fromNullable(row.joinToken), (token) => {
        const url = discordJoinUrl({ origin, token });

        return {
          importId: row.id,
          serverName: row.sourceWorkspaceName ?? m.settings_imports_server_fallback(),
          url,
          displayUrl: url.replace(PROTOCOL, ""),
          joinedCount: row.joinedCount,
          disabledAt: row.joinLinkDisabledAt,
        };
      }),
    ),
    Option.getOrNull,
  );

export const waitingPeople = (people: ReadonlyArray<ChatImportPersonRow>) =>
  Array.filter(people, (person) => canBeAllowed(person) && person.inviteDecision !== "invite");
