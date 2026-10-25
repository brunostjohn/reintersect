<script module lang="ts">
  import { Array } from "effect";

  type ProfileField = "bio" | "links" | "phone" | "email" | "shareEmail";

  const PROFILE_FIELDS: ReadonlyArray<ProfileField> = [
    "bio",
    "links",
    "phone",
    "email",
    "shareEmail",
  ];

  const fieldsIn = (args: Partial<Record<ProfileField, unknown>>) =>
    Array.filter(PROFILE_FIELDS, (field) => args[field] !== undefined);

  const CARD_FRAME_CLASS =
    "@container/profile-card overflow-clip rounded-xl border border-muted-foreground/20";
  const CARD_GRID_CLASS = "grid @[46rem]/profile-card:grid-cols-[minmax(0,1fr)_auto]";
  const PREVIEW_STAGE_CLASS =
    "flex items-start justify-center border-t border-border/70 bg-muted/30 p-4 @md/profile-card:py-6 @[46rem]/profile-card:border-t-0 @[46rem]/profile-card:border-l @[46rem]/profile-card:p-5";
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { MemberCardPerson } from "$lib/components/identity/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton, SkeletonContext } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { page } from "$app/state";
  import MemberCard from "$lib/components/identity/MemberCard.svelte";
  import { MEMBER_CARD_SURFACE_CLASS } from "$lib/components/identity/memberCard";
  import { PROFILE_CARD_SECTION_ID } from "$lib/components/identity/memberProfile";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import ProfileBannerField from "./ProfileBannerField.svelte";
  import ProfileBioField from "./ProfileBioField.svelte";
  import ProfileContactFields from "./ProfileContactFields.svelte";
  import ProfileLinksField from "./ProfileLinksField.svelte";

  interface Props {
    memberId: string;
    person: MemberCardPerson;
    signInEmail: string;
    workspaceName: string;
  }

  const { memberId, person, signInEmail, workspaceName }: Props = $props();

  const profileQuery = useZeroQuery(() => queries.memberProfile.byMember({ memberId }));

  let failed = $state<ReadonlyArray<ProfileField>>([]);

  const markFields = (args: Partial<Record<ProfileField, unknown>>, value: boolean) => {
    const fields = fieldsIn(args);

    failed = value
      ? Array.union(failed, fields)
      : Array.filter(failed, (field) => !fields.includes(field));
  };

  const updateProfile = useZeroMutation(() => ({
    mutator: mutators.memberProfile.update,
    notifyError: false,
    onMutate: (args) => markFields(args, false),
    onError: (_failure, args) => markFields(args, true),
    onServerFailure: (_failure, args) => markFields(args, true),
  }));
  const updateContact = useZeroMutation(() => ({
    mutator: mutators.memberProfile.updateContact,
    notifyError: false,
    onMutate: (args) => markFields(args, false),
    onError: (_failure, args) => markFields(args, true),
    onServerFailure: (_failure, args) => markFields(args, true),
  }));

  const profile = $derived(profileQuery.current ?? null);
  const known = $derived(profileQuery.current !== undefined || profileQuery.complete);
  const failure = (field: ProfileField) =>
    failed.includes(field) ? m.settings_user_profile_save_failed() : undefined;

  const scrollWhenLinked: Attachment<HTMLElement> = (card) => {
    if (page.url.hash !== `#${PROFILE_CARD_SECTION_ID}`) return;

    card.closest("section")?.scrollIntoView({ block: "start" });
  };
</script>

<section
  id={PROFILE_CARD_SECTION_ID}
  class="mt-10 scroll-mt-6"
  aria-labelledby="profile-card-heading"
  data-profile-card-section=""
>
  <h2 id="profile-card-heading" class="text-[15px] font-medium">
    {m.member_profile_section_title()}
  </h2>
  <p class="mt-1 mb-3 text-pretty text-[13px] text-muted-foreground">
    {m.member_profile_section_description({ workspace: workspaceName })}
  </p>

  {#if profileQuery.error && !known}
    <SettingsListError
      message={m.member_profile_load_failed()}
      onretry={() => profileQuery.refetch()}
    />
  {:else if !known}
    <SkeletonContext group="settings-profile-card" timeToShowMs={300}>
      <div
        class={CARD_FRAME_CLASS}
        role="status"
        aria-label={m.common_status_loading()}
        aria-busy="true"
      >
        <div class={CARD_GRID_CLASS} aria-hidden="true">
          <div class="@container min-w-0">
            <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
              <Skeleton class="hidden h-14 w-[140px] shrink-0 rounded-md @md:block" />
              <div class="min-w-0 flex-1 space-y-2">
                <Skeleton class="h-3.5 w-16" />
                <Skeleton class="h-3 w-64 max-w-full" />
              </div>
              <Skeleton class="h-8 w-20 shrink-0 rounded-md" />
            </div>
            <div class="border-t border-border/70 px-4 pt-4 pb-2 @sm:px-5">
              <Skeleton class="h-3.5 w-10" />
              <Skeleton class="mt-1.5 h-[84px] w-full rounded-md" />
              <div class="flex min-h-6 items-center pt-1">
                <Skeleton class="h-3 w-48 max-w-full" />
              </div>
            </div>
          </div>
          <div class={PREVIEW_STAGE_CLASS}>
            <Skeleton class="h-44 w-[296px] max-w-full rounded-xl" />
          </div>
        </div>
      </div>
    </SkeletonContext>
  {:else}
    <div class={CARD_FRAME_CLASS} {@attach scrollWhenLinked}>
      <div class={CARD_GRID_CLASS}>
        <div class="@container min-w-0 divide-y divide-border/70" data-profile-card-fields="">
          <ProfileBannerField bannerImage={profile?.bannerImage ?? null} />
          <ProfileBioField
            value={profile?.bio ?? null}
            failure={failure("bio")}
            onsave={(bio) => void updateProfile.mutate({ bio })}
          />
          <ProfileLinksField
            links={profile?.links ?? []}
            failure={failure("links")}
            onsave={(links) => void updateProfile.mutate({ links })}
          />
          <div>
            <ProfileContactFields
              phone={profile?.phone ?? null}
              email={profile?.email ?? null}
              shareEmail={profile?.shareEmail ?? false}
              {signInEmail}
              {failed}
              onsave={(change) => void updateContact.mutate(change)}
            />
          </div>
        </div>

        <div class={PREVIEW_STAGE_CLASS} data-profile-card-preview="">
          <div
            class={cn(
              MEMBER_CARD_SURFACE_CLASS,
              "max-w-full shadow-sm @[46rem]/profile-card:sticky @[46rem]/profile-card:top-6",
            )}
            inert
          >
            <MemberCard {memberId} {person} {profile} />
          </div>
        </div>
      </div>
    </div>
  {/if}
</section>
