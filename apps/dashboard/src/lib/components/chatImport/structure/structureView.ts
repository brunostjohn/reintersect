import type { ChatImportRow } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";

export type StructureRow = Pick<
  ChatImportRow,
  | "historyMode"
  | "structureStatus"
  | "structureMessagesTotal"
  | "structureMessagesDone"
  | "structureConversations"
>;

export type StructureViewKind = "running" | "done";

export interface StructureView {
  readonly kind: StructureViewKind;
  readonly text: string;
}

const progress = ({ structureMessagesDone, structureMessagesTotal }: StructureRow) => ({
  done: Math.min(structureMessagesDone, structureMessagesTotal),
  total: structureMessagesTotal,
});

export const structureView = (row: StructureRow): Option.Option<StructureView> => {
  if (row.historyMode !== "chat" || row.structureMessagesTotal === 0) return Option.none();

  if (row.structureStatus === "completed") {
    return Option.some({
      kind: "done",
      text: m.chat_import_structure_done({
        messages: row.structureMessagesTotal,
        conversations: row.structureConversations,
      }),
    });
  }
  if (row.structureStatus !== "queued" && row.structureStatus !== "running") {
    return Option.none();
  }

  return Option.some({ kind: "running", text: m.chat_import_structure_running(progress(row)) });
};
