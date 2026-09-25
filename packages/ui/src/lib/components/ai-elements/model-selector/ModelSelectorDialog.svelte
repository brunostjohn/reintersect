<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import * as Command from "#lib/components/ui/command/index.js";
  import type { Command as CommandPrimitive, Dialog as DialogPrimitive } from "bits-ui";
  import type { WithoutChildrenOrChild } from "#lib/utils.js";
  import type { Snippet } from "svelte";

  let {
    open = $bindable(false),
    ref = $bindable(null),
    value = $bindable(""),
    title = m.ui_model_selector_title(),
    description = m.ui_model_selector_description(),
    portalProps,
    children,
    ...restProps
  }: WithoutChildrenOrChild<DialogPrimitive.RootProps> &
    WithoutChildrenOrChild<CommandPrimitive.RootProps> & {
      portalProps?: DialogPrimitive.PortalProps;
      children: Snippet;
      title?: string;
      description?: string;
    } = $props();
</script>

<Command.Dialog bind:open bind:ref bind:value {title} {portalProps} {...restProps}>
  {@render children()}
</Command.Dialog>
