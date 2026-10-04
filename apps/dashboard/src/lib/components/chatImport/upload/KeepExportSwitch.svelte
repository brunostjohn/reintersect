<script lang="ts">
  import { cn, Label, Switch } from "@reintersect/ui";
  import { Option } from "effect";
  import { useChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import { KEEP_EXPORT_DETAIL, KEEP_EXPORT_LABEL } from "./exportCopy";

  interface Props {
    importId: string;
    keepExport: boolean;
    compact?: boolean;
  }

  const { importId, keepExport, compact = false }: Props = $props();

  const id = $props.id();
  const actions = useChatImportActions();

  const checked = $derived(Option.getOrElse(actions.keepExportChoice(importId), () => keepExport));
</script>

<div
  class={cn(
    "flex items-center justify-between gap-4",
    !compact && "rounded-xl border border-border/70 px-4 py-3 sm:px-5",
  )}
>
  <div class="flex min-w-0 flex-col gap-0.5">
    <Label for={id} class="text-[13px] font-medium">{KEEP_EXPORT_LABEL}</Label>
    <p class="text-pretty text-xs text-muted-foreground">{KEEP_EXPORT_DETAIL}</p>
  </div>
  <Switch {id} {checked} onCheckedChange={(value) => actions.setKeepExport(importId, value)} />
</div>
