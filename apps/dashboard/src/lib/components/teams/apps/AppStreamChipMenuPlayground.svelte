<script lang="ts">
  import type { AppStream } from "./types";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { UNKNOWN } from "$lib/components/agents/storyZero";
  import AppStreamChipMenu from "./AppStreamChipMenu.svelte";
  import { setAppStreamsStoryZero } from "./appStreamsStoryFixtures";

  interface Props {
    stream: AppStream;
  }

  const { stream }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();

  let dropdownOpen = $state(true);

  setAppStreamsStoryZero(() => ({ current: undefined, details: UNKNOWN }));
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background p-6 text-foreground">
    <DropdownContextMenu.Root bind:dropdownOpen exclusive>
      <DropdownContextMenu.Area>
        <DropdownContextMenu.Button class="h-8 rounded-full px-3 text-[13px]">
          {stream.name}
        </DropdownContextMenu.Button>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content mobileAccessibleLabel={stream.name}>
        <AppStreamChipMenu {stream} teamSlug="product" />
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  </main>
</QueryClientProvider>
