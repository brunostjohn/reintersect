import type { ConversationMergeRequest } from "./ConversationMergeSheet";
import type { ConversationRenameRequest } from "./ConversationRenameSheet";
import type { ConversationStatusRequest } from "./ConversationStatusSheet";
import { ConversationMergeSheet } from "./ConversationMergeSheet";
import { ConversationRenameSheet } from "./ConversationRenameSheet";
import { ConversationStatusSheet } from "./ConversationStatusSheet";

export interface ConversationCorrectionSheetsProps {
  readonly teamId: string;
  readonly rename: ConversationRenameRequest | null;
  readonly merge: ConversationMergeRequest | null;
  readonly status: ConversationStatusRequest | null;
  readonly onRenameDismiss: () => void;
  readonly onMergeDismiss: () => void;
  readonly onStatusDismiss: () => void;
}

export const ConversationCorrectionSheets = ({
  teamId,
  rename,
  merge,
  status,
  onRenameDismiss,
  onMergeDismiss,
  onStatusDismiss,
}: ConversationCorrectionSheetsProps) => (
  <>
    <ConversationRenameSheet request={rename} onDismiss={onRenameDismiss} />
    <ConversationMergeSheet teamId={teamId} request={merge} onDismiss={onMergeDismiss} />
    <ConversationStatusSheet teamId={teamId} request={status} onDismiss={onStatusDismiss} />
  </>
);
