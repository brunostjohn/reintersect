import { m } from "@reintersect/copy/messages";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { DASHBOARD_URL } from "@/lib/constants";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { showToast } from "@/lib/toast";
import { MediaActionError, shareMessage, shareRemoteFile } from "./shareRemoteFile";

const createShareLink = (id: string) =>
  Effect.flatMap(APIClient, (client) => client.Files.createDownloadLink({ path: { id } })).pipe(
    Effect.map(
      ({ shareId, fileName }) =>
        `${DASHBOARD_URL}/download/${shareId}/${encodeURIComponent(fileName)}`,
    ),
    Effect.withSpan("files.createShareLink"),
  );

export interface FileActionsOptions {
  id: string;
  url: string | undefined;
  fileName: string | undefined;
}

export const useFileActions = ({ id, url, fileName }: FileActionsOptions) => {
  const share = useMutation({
    mutationKey: ["shareFile", id],
    mutationFn: () =>
      ReintersectClientRuntime.runPromise(
        Platform.OS === "ios" && url !== undefined
          ? shareRemoteFile({ url, fileName })
          : Effect.asVoid(Effect.flatMap(createShareLink(id), shareMessage)),
      ),
    onError: () => showToast({ kind: "error", title: m.mobile_file_share_failed() }),
  });

  const copyLink = useMutation({
    mutationKey: ["copyFileLink", id],
    mutationFn: () =>
      ReintersectClientRuntime.runPromise(
        Effect.flatMap(createShareLink(id), (link) =>
          Effect.tryPromise({
            try: () => Clipboard.setStringAsync(link),
            catch: () => new MediaActionError({ action: "copy" }),
          }),
        ),
      ),
    onSuccess: () => showToast({ kind: "success", title: m.common_status_link_copied() }),
    onError: () => showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() }),
  });

  return {
    share: () => {
      if (!share.isPending) share.mutate();
    },
    sharing: share.isPending,
    copyLink: () => {
      if (!copyLink.isPending) copyLink.mutate();
    },
    openInBrowser: () => {
      if (url === undefined) return;
      void WebBrowser.openBrowserAsync(url).catch(() =>
        showToast({ kind: "error", title: m.mobile_file_original_open_failed() }),
      );
    },
  };
};
