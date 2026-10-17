import type { PhotoDrawerAttachments } from "@/components/dms/PhotoDrawer";
import type { KlipyGif } from "@/lib/gifs/types";
import type { ChatAttachments } from "./useChatAttachments";
import type { MentionShareGate } from "./useMentionShareGate";
import { PhotoDrawer } from "@/components/dms/PhotoDrawer";
import { GifPickerSheet } from "@/components/gifs/GifPickerSheet";
import { pickedPhotoSource, pickLibraryImages } from "./attachmentSources";
import { MAX_CHAT_ATTACHMENTS } from "./chatAttachmentQueue";
import { MentionShareGateSheet } from "./MentionShareGateSheet";

export type ChatComposerSheet = "photos" | "gifs" | null;

export interface ChatComposerSheetsProps {
  readonly open: ChatComposerSheet;
  readonly attachments: ChatAttachments;
  readonly gate: MentionShareGate;
  readonly onClose: () => void;
  readonly onPickGif: (gif: KlipyGif) => void;
}

export const ChatComposerSheets = ({
  open,
  attachments,
  gate,
  onClose,
  onPickGif,
}: ChatComposerSheetsProps) => {
  const photoTarget = {
    attachments: attachments.items,
    limit: MAX_CHAT_ATTACHMENTS,
    addAssets: async (assets) => attachments.add(assets.map(pickedPhotoSource)),
    pickImages: async () =>
      attachments.add(
        await pickLibraryImages(Math.max(1, MAX_CHAT_ATTACHMENTS - attachments.items.length)),
      ),
  } satisfies PhotoDrawerAttachments;

  return (
    <>
      <PhotoDrawer open={open === "photos"} attachments={photoTarget} onClose={onClose} />
      <GifPickerSheet open={open === "gifs"} onClose={onClose} onPick={onPickGif} />
      <MentionShareGateSheet gate={gate} />
    </>
  );
};
