<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import Plus from "@lucide/svelte/icons/plus";
  import { Button, Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import CreateApiKeyForm from "$lib/components/ui/settings/parts/developer/CreateApiKeyForm.svelte";

  const isPhone = new IsPhone();
  let open = $state(false);
  let formVersion = $state(0);
  let secret = $state<string | null>(null);
  let copied = $state(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (open && !nextOpen) {
      formVersion += 1;
      secret = null;
      copied = false;
    }
    open = nextOpen;
  };

  const handleCreated = (key: string) => {
    secret = key;
    toast.success("API key created");
  };

  const copySecret = async () => {
    if (!secret) return;

    try {
      await navigator.clipboard.writeText(secret);
      copied = true;
      toast.success("API key copied");
    } catch {
      toast.error("Couldn't copy the API key");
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
    <Drawer.Content class="max-h-[90dvh] overflow-hidden border-0">
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title>{secret ? "Save your API key" : "Create API key"}</Drawer.Title>
        <Drawer.Description>
          {secret
            ? "This secret is shown once. Store it somewhere safe before closing."
            : "Configure a key for accessing the Reintersect API."}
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
        <Dialog.Title>{secret ? "Save your API key" : "Create API key"}</Dialog.Title>
        <Dialog.Description>
          {secret
            ? "This secret is shown once. Store it somewhere safe before closing."
            : "Configure a key for accessing the Reintersect API."}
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
        Reintersect cannot show this secret again. If you lose it, revoke the key and create a new
        one.
      </p>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onclick={() => handleOpenChange(false)}>Done</Button>
        <Button class="bg-brand-600 text-white hover:bg-brand-700" onclick={copySecret}>
          {#if copied}
            <Check class="size-4" />
            Copied
          {:else}
            <Copy class="size-4" />
            Copy API key
          {/if}
        </Button>
      </div>
    </div>
  {:else}
    {#key formVersion}
      <CreateApiKeyForm onCancel={() => handleOpenChange(false)} onCreated={handleCreated} />
    {/key}
  {/if}
{/snippet}

{#snippet trigger(_props: Record<string, unknown>)}
  <Button
    {..._props}
    class="w-full bg-brand-600 text-white shadow-sm hover:bg-brand-700 sm:w-auto"
    aria-label="Create API key"
  >
    <Plus />
    Create API key
  </Button>
{/snippet}
