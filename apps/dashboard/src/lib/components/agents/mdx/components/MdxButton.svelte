<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { enumAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import { Button } from "@reintersect/ui";
  import { isAllowedAgentLink } from "$lib/components/agents/mdx/agentHrefPolicy";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const BUTTON_VARIANTS = ["default", "secondary", "outline", "ghost", "link"] as const;

  const href = $derived(stringAttr(attributes.href));
  const label = $derived(stringAttr(attributes.label) ?? href ?? "");
  const variant = $derived(enumAttr(BUTTON_VARIANTS, attributes.variant, "default"));
  const allowed = $derived(href !== undefined && isAllowedAgentLink(href));
</script>

{#if allowed && href !== undefined}
  <div class="my-3">
    <Button {href} {variant} target="_blank" rel="noopener noreferrer" class="notiptap">
      {label}
      <ArrowUpRight />
    </Button>
  </div>
{:else if label.length > 0}
  <p>{label}</p>
{/if}
