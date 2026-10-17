import type { ChatEditLifecycle, ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { useSurfaceEdit } from "@/components/chat/model/surfaceHooks";
import { useEditContentSheet } from "@/components/EditContentSheet";

export interface ChatMessageEditSheetOptions {
  readonly surface: ChatSurface;
  readonly webPath: (row: ChatMessageRow) => string;
}

const EDIT_LIFECYCLE: ChatEditLifecycle = { onSaved: () => undefined };

export const useChatMessageEditSheet = ({ surface, webPath }: ChatMessageEditSheetOptions) => {
  const editSheet = useEditContentSheet();
  const edit = useSurfaceEdit(surface, EDIT_LIFECYCLE);

  return (row: ChatMessageRow) =>
    editSheet.present({
      content: row.sourceContent,
      heading: m.dms_edit_message(),
      placeholder: m.common_forms_edit_message_placeholder(),
      webPath: webPath(row),
      onSave: ({ content }) => {
        edit({ messageId: row.messageId, content });

        return Promise.resolve();
      },
    });
};
