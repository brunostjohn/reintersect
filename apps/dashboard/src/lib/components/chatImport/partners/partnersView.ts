import type { ChatImportRow } from "$lib/components/chatImport/types";
import { circlesCreationFailed } from "$lib/components/chatImport/wizardSteps";

export type PartnersView =
  | "loading"
  | "creationFailed"
  | "passThrough"
  | "empty"
  | "choosing"
  | "reviewing";

export interface PartnersViewOptions {
  readonly row: Pick<ChatImportRow, "status" | "failedStage"> | null | undefined;
  readonly connect: boolean | undefined;
  readonly reviewing: boolean;
  readonly entries: number;
}

export const partnersView = ({
  row,
  connect,
  reviewing,
  entries,
}: PartnersViewOptions): PartnersView => {
  if (!row) return "loading";
  if (circlesCreationFailed(row)) return "creationFailed";
  if (!(reviewing || connect === true)) return "passThrough";
  if (entries === 0) return "empty";

  return reviewing ? "reviewing" : "choosing";
};
