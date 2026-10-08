import type { MutatorResult } from "@reintersect/database/zero";
import type { BookmarkValues } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { TEAM_BOOKMARK_LIMIT, TeamBookmarkHrefSchema } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Option, Schema } from "effect";
import { Linking } from "react-native";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

export type BookmarkMoveDirection = "earlier" | "later";

const mutationSucceeded = async (result: MutatorResult) => {
  try {
    const client = await result.client;
    if (client.type === "error") return false;
    const server = await result.server;
    return server.type !== "error";
  } catch (error) {
    captureException(error);
    return false;
  }
};

interface CircleBookmarkActionsOptions {
  teamId: string;
  slug: string;
}

export const useCircleBookmarkActions = ({ teamId, slug }: CircleBookmarkActionsOptions) => {
  const z = useZero();
  const [rows, details] = useQuery(queries.teamBookmarks.forCircle({ teamId }));
  const [customEmoji] = useQuery(queries.customEmoji.workspace({}));
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const canManage = membership?.role === "owner" || membership?.role === "admin";
  const folders = rows.filter((row) => row.parentId === null && row.kind === "folder");
  const atLimit = rows.length >= TEAM_BOOKMARK_LIMIT;

  const siblingsOf = (row: BookmarkRow) => rows.filter((item) => item.parentId === row.parentId);
  const childrenOf = (row: BookmarkRow) => rows.filter((item) => item.parentId === row.id);

  const openLink = (row: BookmarkRow) => {
    const href = Schema.decodeUnknownOption(TeamBookmarkHrefSchema)(row.href);
    if (Option.isNone(href)) {
      showToast({ kind: "error", title: m.circles_bookmarks_issue_link() });
      return;
    }
    void Linking.openURL(href.value).catch((error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.common_feedback_please_try_again() });
    });
  };

  const canMove = (row: BookmarkRow, direction: BookmarkMoveDirection) => {
    const siblings = siblingsOf(row);
    const index = siblings.findIndex((item) => item.id === row.id);
    return direction === "earlier" ? index > 0 : index >= 0 && index < siblings.length - 1;
  };

  const move = (row: BookmarkRow, direction: BookmarkMoveDirection) => {
    const siblings = siblingsOf(row);
    const index = siblings.findIndex((item) => item.id === row.id);
    const neighbour = siblings[direction === "earlier" ? index - 1 : index + 1];
    if (index < 0 || !neighbour) return;
    const remaining = siblings.filter((item) => item.id !== row.id);
    const neighbourIndex = remaining.findIndex((item) => item.id === neighbour.id);
    const insertIndex = direction === "earlier" ? neighbourIndex : neighbourIndex + 1;
    runMutation(
      z.mutate(
        mutators.teamBookmark.move({
          id: row.id,
          parentId: row.parentId,
          position: "",
          beforeId: remaining[insertIndex - 1]?.id ?? null,
          afterId: remaining[insertIndex]?.id ?? null,
          method: "menu",
        }),
      ),
    );
  };

  const remove = (row: BookmarkRow) => {
    if (row.kind === "link") {
      runMutation(z.mutate(mutators.teamBookmark.remove({ id: row.id })));
      return;
    }
    const count = childrenOf(row).length;
    confirmDestructive({
      title: m.circles_bookmarks_delete_folder_title(),
      message:
        count > 0
          ? m.circles_bookmarks_delete_folder_with_children({ name: row.name, count })
          : m.circles_bookmarks_delete_folder_description({ name: row.name }),
      confirmLabel: m.circles_bookmarks_delete_folder(),
      onConfirm: () => runMutation(z.mutate(mutators.teamBookmark.remove({ id: row.id }))),
    });
  };

  const save = async (values: BookmarkValues) => {
    if (values.editId) {
      const row = rows.find((item) => item.id === values.editId);
      if (!row) return false;
      const updated = await mutationSucceeded(
        z.mutate(
          mutators.teamBookmark.update({
            id: values.editId,
            name: values.name,
            href: values.href,
            emoji: values.emoji,
          }),
        ),
      );
      if (!updated) return false;
      if (values.kind === "folder" || row.parentId === values.parentId) return true;
      const siblings = rows.filter(
        (item) => item.parentId === values.parentId && item.id !== row.id,
      );
      return mutationSucceeded(
        z.mutate(
          mutators.teamBookmark.move({
            id: row.id,
            parentId: values.parentId,
            position: "",
            beforeId: siblings.at(-1)?.id ?? null,
            afterId: null,
            method: "menu",
          }),
        ),
      );
    }
    if (atLimit) return false;
    return mutationSucceeded(
      z.mutate(
        mutators.teamBookmark.add({
          id: createId(),
          teamId,
          parentId: values.parentId,
          kind: values.kind,
          name: values.name,
          href: values.href,
          emoji: values.emoji,
          position: "",
        }),
      ),
    );
  };

  return {
    atLimit,
    canManage,
    canMove,
    childrenOf,
    customEmoji,
    details,
    folders,
    move,
    openLink,
    remove,
    rows,
    save,
  };
};

export type BookmarkActions = ReturnType<typeof useCircleBookmarkActions>;
