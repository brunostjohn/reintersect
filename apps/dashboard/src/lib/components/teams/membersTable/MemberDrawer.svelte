<script lang="ts">
  import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";
  import type { MemberDrawerDetails } from "$lib/components/teams/membersTable/types";
  import { m } from "@reintersect/copy/messages";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { Button, Drawer } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DeleteMemberDialog from "$lib/components/teams/membersTable/DeleteMemberDialog.svelte";
  import EmailCell from "$lib/components/teams/membersTable/EmailCell.svelte";
  import { getMemberRemovalBlockedReason } from "$lib/components/teams/membersTable/memberRemoval";
  import RoleSelect from "$lib/components/teams/membersTable/RoleSelect.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { memberRoleLabel } from "$lib/components/ui/settings/parts/members/roles";

  interface Props {
    member: MemberDrawerDetails;
    myRole: TeamRole;
    open?: boolean;
    slug: string;
    visibility: TeamVisibility;
    onremoved?: () => void;
    onrolechange?: (role: TeamRole) => void;
  }

  let {
    member,
    myRole,
    open = $bindable(false),
    slug,
    visibility,
    onremoved,
    onrolechange,
  }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === member.memberId);
  const canManage = $derived(myRole === "owner" || myRole === "admin");
  const removalBlockedReason = $derived(
    getMemberRemovalBlockedReason({ isMe, memberRole: member.memberRole, visibility }),
  );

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
          memberId={member.memberId}
          user={member.user}
          class="size-16 shrink-0"
          presence
        />
        <div class="min-w-0">
          <Drawer.Title class="truncate text-xl font-semibold">
            {profileName(member)}
          </Drawer.Title>
          {#if member.subtitle}
            <Drawer.Description class="mt-0.5 truncate text-sm">
              {member.subtitle}
            </Drawer.Description>
          {/if}
        </div>
      </div>
    </Drawer.Header>

    <div class="space-y-6 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7">
      <section class="space-y-2.5" aria-labelledby="circle-member-email-label">
        <p
          id="circle-member-email-label"
          class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {m.common_forms_email()}
        </p>
        <EmailCell
          email={member.email}
          alwaysShowIcon
          class="w-auto max-w-full gap-1.5 text-base text-foreground"
        />
      </section>

      <section class="space-y-2.5" aria-labelledby="circle-member-role-label">
        <p
          id="circle-member-role-label"
          class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground"
        >
          {m.common_labels_role()}
        </p>
        {#if canManage}
          <RoleSelect
            value={member.memberRole}
            id={member.memberId}
            {slug}
            {myRole}
            class="h-11 w-full justify-between rounded-lg px-3 text-base"
            onchanged={onrolechange}
          />
        {:else}
          <p class="text-base">{memberRoleLabel(member.memberRole)}</p>
        {/if}
      </section>

      {#if canManage}
        <section class="space-y-2">
          <Button
            variant="outline"
            disabled={!!removalBlockedReason}
            class="h-11 w-full border-destructive/80 bg-transparent text-destructive shadow-none hover:border-destructive hover:bg-destructive/10 hover:text-destructive"
            onclick={() => {
              pendingRemoval = true;
              open = false;
            }}
          >
            {m.circles_members_remove_from_circle()}
          </Button>
          {#if removalBlockedReason}
            <p class="px-1 text-xs leading-relaxed text-muted-foreground">
              {removalBlockedReason}
            </p>
          {/if}
        </section>
      {/if}
    </div>
  </Drawer.Content>
</Drawer.Root>

<DeleteMemberDialog
  id={member.memberId}
  name={profileName(member)}
  {slug}
  bind:open={removeOpen}
  onSuccess={onremoved}
/>
