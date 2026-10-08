import type { ImagePickerAsset } from "expo-image-picker";
import { m } from "@reintersect/copy/messages";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

export interface CreateCustomEmojiInput {
  asset: ImagePickerAsset;
  name: string;
  meaning: string;
}

interface CreateEmojiOptions extends CreateCustomEmojiInput {
  teamId: string | null;
}

const createEmoji = Effect.fnUntraced(function* ({
  asset,
  name,
  meaning,
  teamId,
}: CreateEmojiOptions) {
  const client = yield* APIClient;
  const payload = new FormData();
  payload.append("name", name);
  if (teamId !== null) payload.append("teamId", teamId);
  if (meaning.trim()) payload.append("meaning", meaning.trim());
  payload.append("file", {
    name: asset.fileName || `${name}.png`,
    type: asset.mimeType,
    uri: asset.uri,
  } as unknown as Blob);
  return yield* client.CustomEmoji.create({ payload });
});

export const useCreateCustomEmoji = (teamId: string | null) => {
  const mutation = useMutation(
    eq.mutationOptions({ mutationFn: createEmoji, mutationKey: ["createCustomEmoji", teamId] }),
  );

  const submit = async (input: CreateCustomEmojiInput) => {
    try {
      await mutation.mutateAsync({ ...input, teamId });
      haptics.success();
      return true;
    } catch {
      showToast({ kind: "error", title: m.settings_workspace_emoji_upload_failed() });
      return false;
    }
  };

  return { isPending: mutation.isPending, submit };
};
