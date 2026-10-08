import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import { BookmarkEditor } from "@/components/circles/BookmarkEditor";
import { useCircleBookmarkActions } from "@/components/circles/useCircleBookmarkActions";

export interface BookmarkEditorSheetProps {
  teamId: string;
  slug: string;
  mode: BookmarkEditorMode;
  onClose: () => void;
}

export const BookmarkEditorSheet = ({ teamId, slug, mode, onClose }: BookmarkEditorSheetProps) => {
  const actions = useCircleBookmarkActions({ slug, teamId });

  return (
    <BookmarkEditor
      key={mode.kind === "edit" ? mode.row.id : mode.kind}
      mode={mode}
      folders={actions.folders}
      customEmoji={actions.customEmoji}
      onSave={actions.save}
      onClose={onClose}
    />
  );
};
