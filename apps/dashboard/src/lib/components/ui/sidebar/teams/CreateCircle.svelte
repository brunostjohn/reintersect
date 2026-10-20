<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, IsPhone, Sidebar } from "@reintersect/ui";
  import { useDiscordConnectFlag } from "$lib/components/connect/useDiscordConnectFlag.svelte";
  import TeamsForm from "$lib/components/ui/sidebar/teams/TeamsForm.svelte";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";

  interface Props {
    open?: boolean;
    /** When true, shows the sidebar “Create new circle” menu control that opens the dialog. */
    showMenuTrigger?: boolean;
    external?: boolean;
    headerTrigger?: boolean;
  }

  let {
    open = $bindable(false),
    showMenuTrigger = false,
    external = false,
    headerTrigger = false,
  }: Props = $props();

  const isPhone = new IsPhone();

  const title = $derived(
    external ? m.connect_sidebar_create_external_title() : m.sidebar_circles_create_title(),
  );
  const discordConnect = useDiscordConnectFlag();
  const circleChat = useCircleChatFlag();

  const externalDescription = $derived(
    discordConnect.flagValue === true
      ? m.connect_sidebar_create_external_description_discord()
      : m.connect_sidebar_create_external_description(),
  );
  const description = $derived(
    external ? externalDescription : m.sidebar_circles_create_description(),
  );
  const kindChoice = $derived(!external && circleChat.flagValue === true);
</script>

{#if isPhone.current}
  <Drawer.Root bind:open>
    {#if showMenuTrigger}
      <Drawer.Trigger>
        {#snippet child({ props: drawerProps })}
          {@render trigger(drawerProps)}
        {/snippet}
      </Drawer.Trigger>
    {/if}
    <Drawer.Content class="max-h-[90dvh]">
      <Drawer.Header class="text-left">
        <Drawer.Title>{title}</Drawer.Title>
        <Drawer.Description>{description}</Drawer.Description>
      </Drawer.Header>
      <div class="overflow-y-auto px-4 pb-6">
        <TeamsForm
          connectionDescription={external ? connectionDescription : undefined}
          {external}
          {kindChoice}
          hideCancel
          onCancel={() => (open = false)}
        />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open>
    {#if showMenuTrigger}
      <Dialog.Trigger>
        {#snippet child({ props: dialogProps })}
          {@render trigger(dialogProps)}
        {/snippet}
      </Dialog.Trigger>
    {/if}
    <Dialog.Content
      class="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain"
      onCloseAutoFocus={(e) => e.preventDefault()}
    >
      <Dialog.Header>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
      </Dialog.Header>
      <TeamsForm
        connectionDescription={external ? connectionDescription : undefined}
        {external}
        {kindChoice}
        onCancel={() => (open = false)}
      />
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  {#if headerTrigger}
    <Sidebar.GroupAction
      {...props}
      class="static size-7 shrink-0 text-muted-foreground transition-colors hover:bg-sidebar-foreground/15 hover:text-sidebar-foreground focus-visible:bg-sidebar-foreground/15 focus-visible:text-sidebar-foreground"
      aria-label={title}
      {title}
    >
      <Plus />
    </Sidebar.GroupAction>
  {:else}
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        {...props}
        class="text-muted-foreground hover:text-primary desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
      >
        <Plus />
        <span>{title}</span>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  {/if}
{/snippet}

{#snippet connectionDescription()}
  <p class="text-sm text-muted-foreground">
    {m.connect_sidebar_create_external_next_step()}
  </p>
{/snippet}
