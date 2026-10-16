import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { ComponentProps } from "svelte";
import { mount, unmount } from "svelte";
import IntegrationPropsDialog from "$lib/components/editor/integrations/IntegrationPropsDialog.svelte";

type IntegrationPropsDialogProps = Omit<
  ComponentProps<typeof IntegrationPropsDialog>,
  "onResult" | "onClosed"
>;

interface OpenIntegrationPropsDialogOptions {
  readonly contexts: Map<unknown, unknown>;
  readonly props: IntegrationPropsDialogProps;
}

export const openIntegrationPropsDialog = ({
  contexts,
  props,
}: OpenIntegrationPropsDialogOptions) =>
  new Promise<IntegrationBlockAttrs | undefined>((resolve) => {
    const dialog = mount(IntegrationPropsDialog, {
      target: document.body,
      context: contexts,
      props: {
        ...props,
        onResult: resolve,
        onClosed: () => void unmount(dialog),
      },
    });
  });
