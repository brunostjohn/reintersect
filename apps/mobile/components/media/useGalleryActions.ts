import type { NativeMenuItem } from "@/components/native/types";
import type { GalleryImage } from "./types";
import { m } from "@reintersect/copy/messages";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";
import { MediaActionError, saveRemoteImage, shareRemoteFile } from "./shareRemoteFile";
import { createShareLink } from "./useFileActions";

const remoteOptions = (image: GalleryImage) => ({
  url: image.uri,
  headers: image.headers,
  displayName: image.alt ?? undefined,
});

export const useGalleryActions = (image: GalleryImage | undefined) => {
  const [abort] = useState(() => new AbortController());
  const share = useMutation({
    mutationKey: ["shareGalleryImage"],
    mutationFn: (target: GalleryImage) =>
      Effect.runPromise(shareRemoteFile(remoteOptions(target)), { signal: abort.signal }),
    onError: () => {
      if (!abort.signal.aborted) showToast({ kind: "error", title: m.mobile_file_share_failed() });
    },
  });
  const save = useMutation({
    mutationKey: ["saveGalleryImage"],
    mutationFn: (target: GalleryImage) =>
      Effect.runPromise(saveRemoteImage(remoteOptions(target)), { signal: abort.signal }),
    onSuccess: haptics.success,
    onError: () => {
      if (!abort.signal.aborted)
        showToast({ kind: "error", title: m.mobile_chat_media_save_failed() });
    },
  });
  const copyLink = useMutation({
    mutationKey: ["copyGalleryImageLink"],
    mutationFn: (id: string) =>
      ReintersectClientRuntime.runPromise(
        Effect.flatMap(createShareLink(id), (link) =>
          Effect.tryPromise({
            try: () => Clipboard.setStringAsync(link),
            catch: () => new MediaActionError({ action: "copy" }),
          }),
        ),
      ),
    onSuccess: haptics.success,
    onError: () => showToast({ kind: "error", title: m.common_feedback_couldnt_copy_link() }),
  });

  useEffect(() => () => abort.abort(), [abort]);

  const fileId = image?.fileId;
  const savable = image !== undefined && Platform.OS === "ios";
  const menu: ReadonlyArray<NativeMenuItem> = [
    ...(savable
      ? [
          {
            label: m.common_actions_save_image(),
            icon: "arrow-down-to-line",
            disabled: save.isPending,
            onPress: () => save.mutate(image),
          } satisfies NativeMenuItem,
        ]
      : []),
    ...(fileId === undefined
      ? []
      : [
          {
            label: m.editor_file_copy_share_link(),
            icon: "link-2",
            disabled: copyLink.isPending,
            onPress: () => copyLink.mutate(fileId),
          } satisfies NativeMenuItem,
        ]),
  ];

  return {
    abort: () => abort.abort(),
    busy: share.isPending || save.isPending,
    menu,
    share: savable ? () => share.mutate(image) : undefined,
    sharing: share.isPending,
  };
};
