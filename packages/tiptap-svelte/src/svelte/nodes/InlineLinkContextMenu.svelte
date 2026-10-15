<script lang="ts">
  import type { Snippet } from "svelte";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Link from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import * as Menu from "@reintersect/ui/components/DropdownContextMenu";
  import { toast } from "svelte-sonner";

  interface Props {
    href?: string;
    disabled?: boolean;
    onOpenChange?: (open: boolean) => void;
    children: Snippet<[Record<string, unknown>, Snippet]>;
  }

  const { href, disabled = false, onOpenChange, children }: Props = $props();

  const copyLink = async () => {
    if (!href) return;

    try {
      await copyTextToClipboard(new URL(href, document.baseURI).href);
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

{#snippet menu()}
  <Menu.Content>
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
      {@render children(disabled || !href ? {} : menuProps, menu)}
    {/snippet}
  </Menu.Area>
</Menu.ContextRoot>
