<script lang="ts">
  import type { WorkspaceMemberDetails } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, Drawer } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import EmailCell from "$lib/components/teams/membersTable/EmailCell.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import DeleteMemberDialog from "./deleteMemberDialog.svelte";
  import RoleSelect from "./roleSelect.svelte";

  interface Props {
    member: WorkspaceMemberDetails;
    open?: boolean;
    onremoved?: () => void;
    onrolechange?: (role: string) => void;
  }

  let { member, open = $bindable(false), onremoved, onrolechange }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === member.id);
  const removalBlockedReason = $derived(
    member.role === "owner"
      ? m.settings_workspace_members_remove_blocked_owner()
      : isMe && m.settings_workspace_members_remove_blocked_self(),
  );
  const roleBlockedReason = $derived(
    member.role === "owner"
      ? m.settings_workspace_members_role_blocked_owner()
      : isMe && m.settings_workspace_members_role_blocked_self(),
  );
  const labelId = $props.id();

  let pendingRemoval = $state(false);
  let removeOpen = $state(false);
</script>

<Drawer.Root bind:open>
  <Drawer.Content
    class="max-h-[90dvh] overflow-hidden rounded-t-2xl border-muted-foreground/25 bg-background"
    onClosed={() => {
      if (!pendingRemoval) return;
      pendingRemoval = false;
      removeOpen = true;
    }}
  >
    <Drawer.Header class="shrink-0 px-5 pb-0 pt-6 text-left">
      <div class="flex items-center gap-4 pr-6">
        <AvatarWrapper
          sizes="64px"
          memberId={member.id}
          user={member.user ?? null}
          class="size-16 shrink-0"
          presence
        />
        <div class="min-w-0">
          <Drawer.Title class="text-xl font-semibold [overflow-wrap:anywhere]"
            >{userDisplayName(member.user)}</Drawer.Title
          >
          {#if member.subtitle}
            <Drawer.Description class="mt-0.5 text-sm [overflow-wrap:anywhere]"
              >{member.subtitle}</Drawer.Description
            >
          {/if}
        </div>
      </div>
    </Drawer.Header>
    <div class="space-y-6 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7">
      <section class="space-y-2.5" aria-labelledby={`${labelId}-email`}>
        <p
          id={`${labelId}-email`}
          class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {m.common_forms_email()}
        </p>
        {#if member.user?.email}
          <EmailCell
            email={member.user.email}
            alwaysShowIcon
            class="min-h-11 w-auto max-w-full gap-1.5 text-base text-foreground"
          />
        {/if}
      </section>
      <section class="space-y-2.5" aria-labelledby={`${labelId}-role`}>
        <p
          id={`${labelId}-role`}
          class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {m.common_labels_role()}
        </p>
        <RoleSelect
          value={member.role}
          id={member.id}
          aria-describedby={roleBlockedReason ? `${labelId}-role-reason` : undefined}
          class="h-11 w-full justify-between rounded-lg px-3 text-base"
          onchanged={onrolechange}
        />
        {#if roleBlockedReason}
          <p id={`${labelId}-role-reason`} class="text-xs leading-relaxed text-muted-foreground">
            {roleBlockedReason}
          </p>
        {/if}
      </section>
      <section class="space-y-2">
        <Button
          variant="outline"
          class="min-h-11 w-full border-destructive/80 bg-transparent text-destructive shadow-none hover:border-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={!!removalBlockedReason}
          aria-describedby={removalBlockedReason ? `${labelId}-remove-reason` : undefined}
          onclick={() => {
          pendingRemoval = true;
          open = false;
        }}
          >{m.settings_workspace_members_remove_from_workspace()}</Button
        >
        {#if removalBlockedReason}
          <p
            id={`${labelId}-remove-reason`}
            class="px-1 text-xs leading-relaxed text-muted-foreground"
          >
            {removalBlockedReason}
          </p>
        {/if}
      </section>
    </div>
  </Drawer.Content>
</Drawer.Root>

<DeleteMemberDialog {member} bind:open={removeOpen} onSuccess={onremoved} />
