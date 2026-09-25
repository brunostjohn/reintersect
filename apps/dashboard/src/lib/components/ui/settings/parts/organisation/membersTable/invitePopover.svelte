<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { parseAsBoolean, parseAsString, useQueryState } from "nuqs-svelte";
  import InviteMemberForm from "$lib/components/ui/settings/parts/organisation/membersTable/inviteMemberForm.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const INVITE_DESCRIPTION = m.settings_workspace_invite_description();
  const INVITE_LANDING_LINE = m.settings_workspace_invite_landing_line();

  interface Props {
    disabled?: boolean;
    buttonClass?: string;
  }

  const { disabled = false, buttonClass = "" }: Props = $props();

  const open = useQueryState("invite", parseAsBoolean.withDefault(false));
  const landing = useQueryState("landing", parseAsString);
  const circle = useQueryState("circle", parseAsString);
  const isPhone = new IsPhone();

  const landingPath = $derived(landing.current ?? undefined);
  const circleId = $derived(circle.current ?? undefined);
  const circleQuery = useZeroQuery(() =>
    circleId ? queries.circles.byId({ circleId }) : undefined,
  );
  const targetCircle = $derived(circleQuery.current ?? undefined);

  const closeInvite = () => {
    open.current = false;
  };
</script>

{#if isPhone.current}
  <Drawer.Root bind:open={open.current} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh] overflow-hidden border-0">
      <Drawer.Header class="shrink-0 text-left">
        <Drawer.Title>{m.settings_workspace_invite_title()}</Drawer.Title>
        <Drawer.Description>{INVITE_DESCRIPTION}</Drawer.Description>
        {#if landingPath}
          <p class="text-xs text-muted-foreground">{INVITE_LANDING_LINE}</p>
        {/if}
        {#if targetCircle}
          <p class="text-xs text-muted-foreground">
            {m.settings_workspace_invite_target_circle({
              circleEmoji: targetCircle.emoji,
              circleName: targetCircle.name,
            })}
          </p>
        {/if}
      </Drawer.Header>
      <div class="min-h-0 overflow-y-auto px-4 pb-6 pt-1">
        {@render inviteForm()}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open={open.current}>
    <Dialog.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content class="max-w-xl">
      <Dialog.Header>
        <Dialog.Title>{m.settings_workspace_invite_title()}</Dialog.Title>
        <Dialog.Description>{INVITE_DESCRIPTION}</Dialog.Description>
        {#if landingPath}
          <p class="text-xs text-muted-foreground">{INVITE_LANDING_LINE}</p>
        {/if}
        {#if targetCircle}
          <p class="text-xs text-muted-foreground">
            {m.settings_workspace_invite_target_circle({
              circleEmoji: targetCircle.emoji,
              circleName: targetCircle.name,
            })}
          </p>
        {/if}
      </Dialog.Header>
      <div class="pt-1">
        {@render inviteForm()}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Button
    aria-label={m.settings_workspace_invite_trigger_label()}
    {...props}
    class={["ml-auto", buttonClass]}
    variant="secondary"
    {disabled}
    >{m.common_actions_invite()}</Button
  >
{/snippet}

{#snippet inviteForm()}
  {#if circleId && !targetCircle}
    <p role="status" class="text-sm text-muted-foreground">
      {circleQuery.details?.type === "complete"
        ? m.settings_workspace_invite_circle_unavailable()
        : m.settings_workspace_invite_circle_loading()}
    </p>
  {:else}
    <InviteMemberForm {landingPath} {circleId} {targetCircle} onInvited={closeInvite} />
  {/if}
{/snippet}
