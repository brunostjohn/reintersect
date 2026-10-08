import type { ImagePickerAsset } from "expo-image-picker";
import type { AppStream } from "@/components/circles/types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

export type CircleAppDelivery = "digest" | "instant";

export const CIRCLE_APP_NAME_MAX_LENGTH = 48;

export interface CircleAppStreamReveal {
  url: string;
  name: string;
  isNew: boolean;
}

const createStream = Effect.fnUntraced(function* (options: {
  slug: string;
  name: string;
  delivery: CircleAppDelivery;
}) {
  const client = yield* APIClient;
  return yield* client.AppStreams.createAppStream({
    path: { slug: options.slug },
    payload: { name: options.name, delivery: options.delivery },
  });
});

const uploadStreamAvatar = Effect.fnUntraced(function* (options: {
  slug: string;
  id: string;
  asset: ImagePickerAsset;
}) {
  const client = yield* APIClient;
  const payload = new FormData();
  payload.append("avatar", {
    uri: options.asset.uri,
    type: options.asset.mimeType,
    name: options.asset.fileName || "avatar.png",
  } as unknown as Blob);
  return yield* client.AppStreams.uploadAppStreamAvatar({
    path: { slug: options.slug, id: options.id },
    payload,
  });
});

export const useCircleAppStreamEditor = (slug: string) => {
  const z = useZero();
  const [name, setName] = useState("");
  const [delivery, setDelivery] = useState<CircleAppDelivery>("digest");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reveal, setReveal] = useState<CircleAppStreamReveal | null>(null);
  const [avatarAsset, setAvatarAsset] = useState<ImagePickerAsset | null>(null);
  const [pending, setPending] = useState(false);

  const createMutation = useMutation(
    eq.mutationOptions({
      mutationFn: (fields: { name: string; delivery: CircleAppDelivery }) =>
        createStream({ slug, ...fields }),
      mutationKey: ["createCircleAppStream", slug],
    }),
  );
  const avatarMutation = useMutation(
    eq.mutationOptions({
      mutationFn: (input: { id: string; asset: ImagePickerAsset }) =>
        uploadStreamAvatar({ slug, ...input }),
      mutationKey: ["uploadCircleAppStreamAvatar", slug],
    }),
  );

  const pickAvatar = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        aspect: [1, 1],
        mediaTypes: ["images"],
        quality: 1,
      });
      if (result.canceled) return;
      const [asset] = result.assets;
      if (asset) setAvatarAsset(asset);
    } catch {
      showToast({ kind: "error", title: m.common_feedback_please_try_again() });
    } finally {
      setPending(false);
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await Clipboard.setStringAsync(url);
      showToast({ kind: "success", title: m.settings_circle_apps_url_copied() });
    } catch {
      showToast({ kind: "error", title: m.settings_circle_apps_copy_url_failed() });
    }
  };

  const saveEdits = async (id: string, trimmedName: string) => {
    if (avatarAsset) await avatarMutation.mutateAsync({ id, asset: avatarAsset });
    const result = z.mutate(mutators.appStream.update({ id, name: trimmedName }));
    runMutation(result);
    const committed = await result.server;
    if (committed.type === "error") return false;
    const deliveryResult = z.mutate(mutators.appStream.setDelivery({ id, delivery }));
    runMutation(deliveryResult);
    const deliveryCommitted = await deliveryResult.server;
    if (deliveryCommitted.type === "error") return false;
    setEditingId(null);
    return true;
  };

  const create = async (trimmedName: string) => {
    const created = await createMutation.mutateAsync({ name: trimmedName, delivery });
    if (avatarAsset) {
      try {
        await avatarMutation.mutateAsync({ id: created.id, asset: avatarAsset });
      } catch {
        showToast({ kind: "error", title: m.settings_circle_apps_create_avatar_upload_failed() });
      }
    }
    setReveal({ isNew: true, name: trimmedName, url: created.url });
  };

  const save = async () => {
    const trimmedName = name.trim();
    if (trimmedName.length === 0 || trimmedName.length > CIRCLE_APP_NAME_MAX_LENGTH || pending)
      return false;
    setPending(true);
    try {
      if (editingId) {
        const saved = await saveEdits(editingId, trimmedName);
        if (!saved) return false;
      } else {
        await create(trimmedName);
      }
      setName("");
      setDelivery("digest");
      setAvatarAsset(null);
      return true;
    } catch {
      showToast({
        kind: "error",
        title: editingId
          ? m.settings_circle_apps_edit_save_failed()
          : m.settings_circle_apps_create_failed(),
      });
      return false;
    } finally {
      setPending(false);
    }
  };

  return {
    avatarAsset,
    cancelEdit: () => {
      setEditingId(null);
      setName("");
      setAvatarAsset(null);
    },
    copyUrl,
    delivery,
    dismissReveal: () => setReveal(null),
    editing: editingId !== null,
    name,
    pending,
    pickAvatar,
    reveal,
    revealUrl: (url: string, streamName: string) =>
      setReveal({ isNew: false, name: streamName, url }),
    save,
    setDelivery,
    setName,
    startEdit: (stream: AppStream) => {
      setEditingId(stream.id);
      setName(stream.name);
      setDelivery(stream.delivery);
      setAvatarAsset(null);
    },
  };
};

export type CircleAppStreamEditor = ReturnType<typeof useCircleAppStreamEditor>;
