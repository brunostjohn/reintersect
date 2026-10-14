<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { profileLinkViews } from "./memberProfile";
  import ProfileLinkGlyph from "./ProfileLinkGlyph.svelte";

  interface Props {
    links: ReadonlyArray<string>;
  }

  const { links }: Props = $props();

  const views = $derived(profileLinkViews(links));
</script>

{#if views.length > 0}
  <ul class="flex min-w-0 flex-wrap gap-1.5" aria-label={m.member_profile_links_label()}>
    {#each views as link (link.url)}
      <li class="flex min-w-0 max-w-full">
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          class="flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-foreground/10 bg-foreground/[0.06] px-2.5 text-xs font-medium text-foreground/85 no-underline transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-profile-link={link.kind}
        >
          <ProfileLinkGlyph kind={link.kind} class="shrink-0" />
          <span class="min-w-0 truncate">{link.label}</span>
          <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
        </a>
      </li>
    {/each}
  </ul>
{/if}
