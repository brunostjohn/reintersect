<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { toProviderRow } from "./providerRow";
  import ShareAccountPicker from "./ShareAccountPicker.svelte";
  import { storyPoolAccounts } from "./storyPool";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Share a subscription picker",
    parameters: { layout: "fullscreen" },
  });

  type PickerProps = Omit<ComponentProps<typeof ShareAccountPicker>, "onPick" | "onRetry">;

  const ACCOUNTS = storyPoolAccounts(Date.now());
  const MAX = toProviderRow(ACCOUNTS.myMax);
  const ROWS = [MAX, toProviderRow(ACCOUNTS.myCodex)];
  const BASE: PickerProps = {
    accounts: ROWS,
    loading: false,
    failed: false,
    locked: false,
    picked: null,
  };
</script>

{#snippet picker(props: PickerProps)}
  <main class="min-h-screen bg-background p-6 text-foreground sm:p-10">
    <div class="mx-auto w-full max-w-md">
      <ShareAccountPicker {...props} onPick={() => undefined} onRetry={() => undefined} />
    </div>
  </main>
{/snippet}

<Story name="Loading">{@render picker({ ...BASE, accounts: [], loading: true })}</Story>

<Story name="Error">{@render picker({ ...BASE, accounts: [], failed: true })}</Story>

<Story name="Empty">{@render picker({ ...BASE, accounts: [] })}</Story>

<Story name="Populated">{@render picker(BASE)}</Story>

<Story name="Picked">{@render picker({ ...BASE, picked: MAX.id })}</Story>

<Story name="Chosen from the account row">
  {@render picker({ ...BASE, accounts: [MAX], locked: true, picked: MAX.id })}
</Story>
