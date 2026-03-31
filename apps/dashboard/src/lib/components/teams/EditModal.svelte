<script lang="ts">
  import Pencil from "@lucide/svelte/icons/pencil";
  import { Button, Dialog, mergeProps, Tooltip } from "@reintersect/ui";
  import { parseAsBoolean, parseAsStringLiteral, useQueryState } from "nuqs-svelte";
  import { testIdProps } from "$lib/utils";
  // biome-ignore lint/correctness/noUnusedImports: biome bug
  import EditModalContents, { PAGES } from "./EditModalContents.svelte";

  interface Props {
    name: string;
    slug: string;
    imageUrl?: string;
  }

  const { name, slug, imageUrl }: Props = $props();

  const isOpen = useQueryState("edit", parseAsBoolean.withDefault(false));

  const onSuccess = () => {
    isOpen.current = false;
  };

  const currentPage = useQueryState(
    "editPage",
    parseAsStringLiteral<keyof typeof PAGES>(
      Object.keys(PAGES) as (keyof typeof PAGES)[],
    ).withDefault("general"),
  );

  const popoverOpen = useQueryState("invite", parseAsBoolean.withDefault(false));
</script>

<Dialog.Root
  bind:open={isOpen.current}
  onOpenChange={(open) => {
    if (!open) {
      currentPage.current = "general";
      popoverOpen.current = false;
    }
  }}
>
  <Dialog.Trigger>
    {#snippet child({ props: dialogProps })}
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger {...testIdProps("circleEditSettingsTrigger")}>
          {#snippet child({ props: tooltipProps })}
            <Button {...mergeProps(tooltipProps, dialogProps)} variant="outline">
              <Pencil />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content> <p>{name} Settings</p> </Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content
    class="overflow-hidden p-0 md:max-h-[500px] md:max-w-[700px] lg:max-h-[700px] lg:max-w-[900px] xl:max-w-[1100px] 2xl:max-w-[1300px]"
    trapFocus={false}
  >
    <Dialog.Title class="sr-only">{name} Settings</Dialog.Title>
    <Dialog.Description class="sr-only">Customize {name}'s settings here.</Dialog.Description>
    <EditModalContents {name} {slug} {imageUrl} {onSuccess} />
  </Dialog.Content>
</Dialog.Root>
