import { Option } from "effect";
import { toast } from "svelte-sonner";
import { useIntegrationMessageActionRunner } from "$lib/components/editor/adapters/integrationMessageActionContext";
import { messageActionErrorToastOf } from "$lib/components/editor/adapters/integrationMessageActionToast";
import { useChatInteraction } from "./chatInteraction.svelte";

export interface ChatAppActionRun {
  readonly installId: string;
  readonly actionId: string;
  readonly appName: string;
  readonly messageId: string;
}

export const useChatAppActions = () => {
  const runAction = useIntegrationMessageActionRunner();
  const interaction = useChatInteraction();

  return ({ installId, actionId, appName, messageId }: ChatAppActionRun) =>
    void runAction?.({
      installId,
      actionId,
      target: {
        kind: interaction.surface.kind === "circle" ? "comment" : "message",
        id: messageId,
      },
    }).then((result) => {
      const error = messageActionErrorToastOf(result, appName);

      if (Option.isSome(error)) toast.error(error.value);
    });
};
