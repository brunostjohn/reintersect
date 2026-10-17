<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { SkeletonContext } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { memberPresence } from "@reintersect/zero/helpers";
  import AutosaveField from "$lib/components/ui/settings/parts/fields/AutosaveField.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import { HiddenJoinOfferNotice } from "$lib/components/ui/settings/parts/organisation/domain";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import ProfileCardSection from "./ProfileCardSection.svelte";
  import ProfilePhotoRow from "./ProfilePhotoRow.svelte";
  import ProfileSkeleton from "./ProfileSkeleton.svelte";

  type ProfileField = "firstName" | "lastName" | "subtitle";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const workspaceQuery = useZeroQuery(() => queries.orgs.current());

  let failed = $state<Record<ProfileField, boolean>>({
    firstName: false,
    lastName: false,
    subtitle: false,
  });

  const markFields = (args: Partial<Record<ProfileField, string>>, value: boolean) => {
    failed = {
      firstName: args.firstName === undefined ? failed.firstName : value,
      lastName: args.lastName === undefined ? failed.lastName : value,
      subtitle: args.subtitle === undefined ? failed.subtitle : value,
    };
  };

  const updateProfile = useZeroMutation(() => ({
    mutator: mutators.member.updateProfile,
    errorMessage: m.settings_user_profile_update_failed(),
    onMutate: (args) => markFields(args, false),
    onError: (_failure, args) => markFields(args, true),
    onServerFailure: (_failure, args) => markFields(args, true),
  }));

  const me = $derived(meMemberQuery.current);
  const workspaceName = $derived(workspaceQuery.current?.name ?? m.common_labels_workspace());
  const saveFailure = (field: ProfileField) =>
    failed[field] ? m.settings_user_profile_save_failed() : undefined;
  const requireName = (message: string) => (value: string) =>
    value.length === 0 ? message : undefined;
</script>

<SettingsPageShell
  title={m.common_labels_profile()}
  description={m.settings_user_profile_description()}
>
  {#if meMemberQuery.error && !me}
    <SettingsListError
      message={m.common_feedback_settings_load_failed()}
      onretry={() => meMemberQuery.refetch()}
    />
  {:else if !(me || meMemberQuery.notFound)}
    <SkeletonContext group="settings-profile" timeToShowMs={300}>
      <ProfileSkeleton />
    </SkeletonContext>
  {:else if !me}
    <p class="text-[13px] text-muted-foreground" role="status">
      {m.common_feedback_settings_unavailable()}
    </p>
  {:else}
    <section class="mb-10" aria-labelledby="profile-you-heading">
      <h2 id="profile-you-heading" class="mb-3 text-[15px] font-medium">
        {m.settings_user_profile_you_heading()}
      </h2>
      <div class="@container overflow-hidden rounded-xl border border-muted-foreground/20">
        <ProfilePhotoRow memberId={me.id} user={me.user ?? {}} />
        <fieldset class="@container/name-row border-t border-border/70 px-4 py-3 @sm:px-5">
          <legend class="sr-only">{m.settings_user_profile_name_title()}</legend>
          <div class="grid gap-x-3 @[28rem]/name-row:grid-cols-2">
            <AutosaveField
              id="profile-first-name"
              label={m.settings_user_profile_first_name()}
              value={me.user?.firstName ?? ""}
              autocomplete="given-name"
              sharedLine
              failure={saveFailure("firstName")}
              validate={requireName(m.settings_user_profile_first_name_required())}
              onsave={(firstName) => void updateProfile.mutate({ firstName })}
            />
            <AutosaveField
              id="profile-last-name"
              label={m.settings_user_profile_last_name()}
              value={me.user?.lastName ?? ""}
              autocomplete="family-name"
              sharedLine
              failure={saveFailure("lastName")}
              validate={requireName(m.settings_user_profile_last_name_required())}
              onsave={(lastName) => void updateProfile.mutate({ lastName })}
            />
          </div>
          <p class="min-h-6 pt-1 text-pretty text-[13px] leading-5 text-muted-foreground">
            {m.settings_user_profile_name_hint()}
          </p>
        </fieldset>
      </div>
    </section>

    <section aria-labelledby="profile-workspace-heading">
      <h2 id="profile-workspace-heading" class="mb-3 text-[15px] font-medium">
        {m.settings_user_profile_workspace_heading({ workspace: workspaceName })}
      </h2>
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20 px-4 py-3 @sm:px-5">
        <AutosaveField
          id="profile-title"
          label={m.settings_user_profile_title_label()}
          value={me.subtitle ?? ""}
          hint={m.settings_user_profile_title_hint({ workspace: workspaceName })}
          placeholder={m.settings_user_profile_title_placeholder()}
          autocomplete="organization-title"
          failure={saveFailure("subtitle")}
          onsave={(subtitle) => void updateProfile.mutate({ subtitle })}
        />
      </div>
    </section>

    <ProfileCardSection
      memberId={me.id}
      person={{ ...me, ...memberPresence(me) }}
      signInEmail={me.user?.email ?? ""}
      {workspaceName}
    />
  {/if}

  <HiddenJoinOfferNotice />
</SettingsPageShell>
