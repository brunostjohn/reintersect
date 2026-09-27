<script lang="ts">
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "#lib/components/ui/button/index.js";

  interface Props {
    href: string;
    label?: string;
  }

  const { href, label = m.common_actions_open_in_new_tab() }: Props = $props();
</script>

<Button
  variant="ghost"
  size="icon"
  class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
  {href}
  target="_blank"
  rel="noopener noreferrer"
  aria-label={label}
  title={label}
  ><ExternalLink aria-hidden="true" /></Button
>
