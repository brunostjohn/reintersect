<script lang="ts">
  import type { Snippet } from "svelte";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Link from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import * as Menu from "@reintersect/ui/components/DropdownContextMenu";
  import { mergeProps } from "@reintersect/ui/utils";
  import { IsUsingKeyboard } from "bits-ui";
  import { toast } from "svelte-sonner";

  interface Props {
    href?: string;
    disabled?: boolean;
    onOpenChange?: (open: boolean) => void;
    children: Snippet<[Record<string, unknown>, Snippet]>;
  }

  const { href, disabled = false, onOpenChange, children }: Props = $props();

  const isUsingKeyboard = new IsUsingKeyboard();

  const preservePreviewFocus = (event: MouseEvent) => {
    if (event.button === 2 || (event.button === 0 && event.ctrlKey)) event.preventDefault();
  };

  const copyLink = async () => {
    if (!href) return;

    try {
      await copyTextToClipboard(new URL(href, document.baseURI).href);
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

{#snippet menu()}
  <Menu.Content
    onCloseAutoFocus={(event) => {
      if (!isUsingKeyboard.current) event.preventDefault();
    }}
  >
    <Menu.Item onSelect={copyLink}>
      <Link class="mr-2 size-4" />
      {m.common_actions_copy_link()}
    </Menu.Item>
    <Menu.Item onSelect={() => window.open(href, "_blank", "noopener,noreferrer")}>
      <ExternalLink class="mr-2 size-4" />
      {m.common_actions_open_in_new_tab()}
    </Menu.Item>
  </Menu.Content>
{/snippet}

<Menu.ContextRoot {onOpenChange}>
  <Menu.Area disabled={disabled || !href}>
    {#snippet child({ props })}
      {@const { tabindex: _tabindex, ...menuProps } = props}
      {@render children(disabled || !href ? {} : mergeProps(menuProps, { onmousedown: preservePreviewFocus }), menu)}
    {/snippet}
  </Menu.Area>
</Menu.ContextRoot>
