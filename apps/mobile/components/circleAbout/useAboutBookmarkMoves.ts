import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Clipboard } from "@/components/posts/PostHeader";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

export const useAboutBookmarkMoves = (rows: ReadonlyArray<BookmarkRow>) => {
  const z = useZero();

  const moveToFolder = (row: BookmarkRow, folderId: string | null) => {
    if (row.parentId === folderId) return;

    const siblings = rows.filter((item) => item.parentId === folderId && item.id !== row.id);

    runMutation(
      z.mutate(
        mutators.teamBookmark.move({
          id: row.id,
          parentId: folderId,
          position: "",
          beforeId: siblings.at(-1)?.id ?? null,
          afterId: null,
          method: "menu",
        }),
      ),
    );
  };

  const copyLink = (href: string) => {
    if (!Clipboard) return;

    void Clipboard.setStringAsync(href)
      .then(haptics.success)
      .catch((error: unknown) => {
        captureException(error);
        showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() });
      });
  };

  return { canCopy: Boolean(Clipboard), copyLink, moveToFolder };
};
