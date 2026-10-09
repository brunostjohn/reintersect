<script lang="ts">
  import Badge from "@reintersect/ui/components/Badge";
  import { enumAttr, stringAttr } from "#attrs.ts";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const BADGE_VARIANTS = ["secondary", "default", "outline", "destructive"] as const;

  const label = $derived(stringAttr(attributes.label) ?? "");
  const variant = $derived(enumAttr(BADGE_VARIANTS, attributes.variant, "secondary"));
</script>

{#if label.length > 0}
  <Badge {variant} class="align-middle">{label}</Badge>
{/if}
