<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MemberCardPerson, MemberProfileView } from "./types";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { buildMemberBannerPictureSources } from "$lib/attachments/imageSources";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { memberBannerUrl, profileTintStyle, sharedEmail } from "./memberProfile";
  import ProfileContactRows from "./ProfileContactRows.svelte";
  import ProfileLinkChips from "./ProfileLinkChips.svelte";
  import StatusBubble from "./StatusBubble.svelte";

  interface Props {
    memberId: string;
    person: MemberCardPerson;
    profile: MemberProfileView | null;
    bannerSizes?: string;
    children?: Snippet;
  }

  const { memberId, person, profile, bannerSizes = "296px", children }: Props = $props();

  let failedBanner = $state<string | null>(null);
  let failedVariant = $state<string | null>(null);
  let bannerWidth = $state(0);

  const name = $derived(userDisplayName(person.user, ""));
  const subtitle = $derived(person.subtitle?.trim() || null);
  const bannerImage = $derived(profile?.bannerImage ?? null);
  const bannerSrc = $derived(
    bannerImage && failedBanner !== bannerImage ? memberBannerUrl(bannerImage) : undefined,
  );
  const picture = $derived(
    bannerSrc && failedVariant !== bannerImage
      ? buildMemberBannerPictureSources({ image: bannerImage })
      : undefined,
  );
  const resolvedBannerSizes = $derived(bannerWidth > 0 ? `${bannerWidth}px` : bannerSizes);
  const tintStyle = $derived(
    bannerSrc ? profileTintStyle(profile?.bannerAccent ?? null) : undefined,
  );
  const bio = $derived(profile?.bio?.trim() || null);
  const links = $derived(profile?.links ?? []);
  const email = $derived(sharedEmail(profile));
  const phone = $derived(profile?.phone ?? null);
</script>

{#snippet identity()}
  <div class="min-w-0">
    <p class="line-clamp-2 break-words text-[15px] font-semibold leading-5 text-foreground">
      {name}
    </p>
    {#if subtitle}
      <p class="mt-0.5 line-clamp-2 break-words text-xs leading-4 text-muted-foreground">
        {subtitle}
      </p>
    {/if}
  </div>
{/snippet}

{#snippet about()}
  {#if bio}
    <p
      class="whitespace-pre-line break-words text-[13px] leading-5 text-foreground/90"
      data-member-bio=""
    >
      {bio}
    </p>
  {/if}
  <ProfileLinkChips {links} />
  <ProfileContactRows {email} {phone} />
{/snippet}

{#if bannerSrc && bannerImage}
  <div
    class="@container/profile relative isolate flex flex-col"
    style={tintStyle}
    data-member-profile="banner"
  >
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_bottom,var(--profile-tint)_40cqw,transparent)] [--profile-tint:var(--profile-tint-light)] dark:[--profile-tint:var(--profile-tint-dark)]"
    ></div>
    <div
      class="aspect-[5/2] w-full overflow-hidden bg-[var(--profile-accent)] [mask-image:radial-gradient(circle_36px_at_44px_100%,transparent_35.5px,#000_36px)]"
      data-member-banner=""
      bind:clientWidth={bannerWidth}
    >
      <picture class="contents">
        {#each picture?.sources ?? [] as { type, srcset } (type)}
          <source {type} {srcset} sizes={resolvedBannerSizes}>
        {/each}
        <img
          src={picture?.src ?? bannerSrc}
          srcset={picture?.srcset}
          sizes={picture ? resolvedBannerSizes : undefined}
          alt=""
          class="size-full select-none object-cover"
          draggable="false"
          onerror={() => {
            if (picture) {
              failedVariant = bannerImage;
              return;
            }

            failedBanner = bannerImage;
          }}
        >
      </picture>
    </div>
    <div class="relative flex flex-col gap-3 px-3 pb-3 pt-10">
      <div class="absolute inset-x-3 -top-8 flex h-16 items-center gap-3">
        <RowAvatar
          sizes="64px"
          {memberId}
          user={person.user ?? null}
          class="size-16 shrink-0"
          presence
        />
        <StatusBubble status={person} tail="left" />
      </div>
      {@render identity()}
      {@render about()}
      {@render children?.()}
    </div>
  </div>
{:else}
  <div class="flex flex-col gap-3 p-3" data-member-profile="compact">
    <div class="flex min-w-0 items-center gap-3">
      <RowAvatar
        sizes="48px"
        {memberId}
        user={person.user ?? null}
        class="size-12 shrink-0"
        presence
      />
      <div class="min-w-0 flex-1">{@render identity()}</div>
    </div>
    <StatusBubble status={person} tail="top" class="self-start" />
    {@render about()}
    {@render children?.()}
  </div>
{/if}
