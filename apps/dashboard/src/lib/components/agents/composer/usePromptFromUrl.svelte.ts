import type { TiptapController } from "@reintersect/tiptap-svelte";
import { watch } from "runed";
import { page } from "$app/state";
import { plainTextDoc } from "./plainTextDoc";

interface PromptFromUrlOptions {
  controller: Pick<TiptapController, "isAttached" | "isBlank" | "setContent" | "focus">;
  sessionId: () => string;
  conversationId: () => string | undefined;
}

export const usePromptFromUrl = ({
  controller,
  sessionId,
  conversationId,
}: PromptFromUrlOptions) => {
  let appliedSession = $state<string>();

  watch(
    [sessionId, () => page.url.searchParams.get("prompt"), () => controller.isAttached],
    ([id, prompt, attached]) => {
      if (!(attached && prompt?.trim()) || conversationId() !== undefined || appliedSession === id)
        return;

      appliedSession = id;
      if (!controller.isBlank) return;

      controller.setContent(plainTextDoc(prompt));
      controller.focus("end");
    },
  );
};
