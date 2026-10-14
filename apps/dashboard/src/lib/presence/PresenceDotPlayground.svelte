<script module lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";

  export const PRESENCE_STORY_SIZES = [
    { px: 16, sizeClass: "size-4" },
    { px: 20, sizeClass: "size-5" },
    { px: 24, sizeClass: "size-6" },
    { px: 28, sizeClass: "size-7" },
    { px: 32, sizeClass: "size-8" },
    { px: 36, sizeClass: "size-9" },
    { px: 40, sizeClass: "size-10" },
    { px: 64, sizeClass: "size-16" },
  ];

  export const PRESENCE_STORY_VARIANT_SIZES = [
    { px: 16, sizeClass: "size-4" },
    { px: 32, sizeClass: "size-8" },
  ];

  export const PRESENCE_STORY_SURFACES = [
    { id: "page", surfaceClass: "bg-background" },
    { id: "hover", surfaceClass: "bg-sidebar-accent" },
    { id: "thread", surfaceClass: "bg-muted/50" },
    { id: "selected", surfaceClass: "bg-brand-500/[0.08] dark:bg-brand-400/[0.08]" },
  ];

  export const PRESENCE_STORY_PEOPLE = [
    { memberId: "member-ada", user: { firstName: "Ada", lastName: "Lovelace", image: null } },
    { memberId: "member-radia", user: { firstName: "Radia", lastName: "Perlman", image: null } },
    {
      memberId: "member-grace",
      user: {
        firstName: "Grace",
        lastName: "Hopper",
        image:
          "https://images.unsplash.com/photo-1494790108755-2616b612b786?w=150&h=150&fit=crop&crop=face",
        imageTransformedAt: null,
      },
    },
  ];

  export const PRESENCE_STORY_VARIANTS: ReadonlyArray<MemberPresence> = [
    "online",
    "idle",
    "dnd",
    "offline",
  ];
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import PresenceStoryScope from "./PresenceStoryScope.svelte";

  interface Props {
    presence?: MemberPresence | "all";
    loading?: boolean;
    zoomed?: boolean;
    theme?: StoryTheme;
  }

  const { presence = "online", loading = false, zoomed = false, theme }: Props = $props();
</script>

{#snippet avatars(sizes: typeof PRESENCE_STORY_SIZES)}
  {#each sizes as size (size.px)}
    {#each PRESENCE_STORY_PEOPLE as person (person.memberId)}
      <AvatarWrapper
        sizes="{size.px}px"
        memberId={person.memberId}
        user={loading ? undefined : person.user}
        class={size.sizeClass}
        presence
      />
    {/each}
  {/each}
{/snippet}

<PrimitiveStoryFrame {theme} width="main">
  <AvatarDataStoryProvider>
    <div class="flex flex-col gap-3" style:zoom={zoomed ? 4 : undefined}>
      {#each PRESENCE_STORY_SURFACES as surface (surface.id)}
        <div class="flex flex-wrap items-center gap-4 rounded-lg p-4 {surface.surfaceClass}">
          {#if presence === "all"}
            {#each PRESENCE_STORY_VARIANTS as variant (variant)}
              <div class="flex items-center gap-3" data-presence-variant={variant}>
                <PresenceStoryScope presence={variant}>
                  {@render avatars(PRESENCE_STORY_VARIANT_SIZES)}
                </PresenceStoryScope>
              </div>
            {/each}
          {:else}
            <PresenceStoryScope {presence}>
              {@render avatars(PRESENCE_STORY_SIZES)}
            </PresenceStoryScope>
          {/if}
        </div>
      {/each}
    </div>
  </AvatarDataStoryProvider>
</PrimitiveStoryFrame>
