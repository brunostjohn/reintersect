<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import CreateApiKeyForm from "$lib/components/ui/settings/parts/developer/CreateApiKeyForm.svelte";

  const isPhone = new IsPhone();
  let open = $state(false);
  let secret = $state<string | null>(null);
  let copied = $state(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      secret = null;
      copied = false;
    }
    open = nextOpen;
  };

  const handleCreated = (key: string) => {
    secret = key;
    toast.success(m.settings_user_api_keys_created_toast());
  };

  const copySecret = async () => {
    if (!secret) return;

    try {
      await navigator.clipboard.writeText(secret);
      copied = true;
      toast.success(m.settings_user_api_keys_copied_toast());
    } catch {
      toast.error(m.settings_user_api_keys_copy_failed_toast());
    }
  };
</script>

{#if isPhone.current}
  <Drawer.Root {open} onOpenChange={handleOpenChange} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props: _props })}
        {@render trigger(_props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh] overflow-clip border-0">
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title
          >{secret
          ? m.settings_user_api_keys_save_title()
          : m.settings_user_api_keys_create_title()}</Drawer.Title
        >
        <Drawer.Description>
          {secret
            ? m.settings_user_api_keys_save_description()
            : m.settings_user_api_keys_create_description()}
        </Drawer.Description>
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6 pt-1">
        {@render content()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root {open} onOpenChange={handleOpenChange}>
    <Dialog.Trigger>
      {#snippet child({ props: _props })}
        {@render trigger(_props)}
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content class="max-w-lg">
      <Dialog.Header>
        <Dialog.Title
          >{secret
          ? m.settings_user_api_keys_save_title()
          : m.settings_user_api_keys_create_title()}</Dialog.Title
        >
        <Dialog.Description>
          {secret
            ? m.settings_user_api_keys_save_description()
            : m.settings_user_api_keys_create_description()}
        </Dialog.Description>
      </Dialog.Header>
      {@render content()}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet content()}
  {#if secret}
    <div class="space-y-4">
      <div class="rounded-md border bg-muted/40 p-3">
        <code class="block break-all text-sm" data-testid="created-api-key">{secret}</code>
      </div>
      <p class="text-sm text-muted-foreground">
        {m.settings_user_api_keys_secret_warning()}
      </p>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onclick={() => handleOpenChange(false)}
          >{m.common_actions_done()}</Button
        >
        <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={copySecret}>
          {#if copied}
            <Check class="size-4" />
            {m.common_status_copied()}
          {:else}
            <Copy class="size-4" />
            {m.settings_user_api_keys_copy_key()}
          {/if}
        </Button>
      </div>
    </div>
  {:else}
    <CreateApiKeyForm onCancel={() => handleOpenChange(false)} onCreated={handleCreated} />
  {/if}
{/snippet}

{#snippet trigger(_props: Record<string, unknown>)}
  <Button
    {..._props}
    class="w-full bg-brand-600 text-white shadow-sm hover:bg-brand-700 @sm/settings:w-auto"
    aria-label={m.settings_user_api_keys_create_title()}
  >
    <Plus />
    {m.settings_user_api_keys_create_title()}
  </Button>
{/snippet}
