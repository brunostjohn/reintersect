<script lang="ts">
  import type { InviteMemberSuggestion } from "./useInviteMemberSuggestions.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Facehash } from "@reintersect/facehash";
  import { Command } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    suggestions: readonly InviteMemberSuggestion[];
  }

  const { suggestions }: Props = $props();
</script>

<Command.Root shouldFilter={false}>
  <Command.List>
    <Command.Group heading={m.settings_workspace_invite_suggestions_heading()}>
      {#each suggestions as suggestion (`${suggestion.kind}-${suggestion.id}`)}
        <Command.Item value={`${suggestion.kind}-${suggestion.id}`} disabled class="opacity-70">
          {#if suggestion.kind === "member"}
            <AvatarWrapper sizes="24px" memberId={suggestion.id} class="size-6" />
          {:else}
            <div
              class="size-6 overflow-hidden rounded-full ring-1 ring-black/10 dark:ring-white/15"
            >
              <Facehash id={suggestion.id} initials="PI" intensity3d="medium" size="100%" />
            </div>
          {/if}
          <div class="flex flex-col">
            <span>{suggestion.title}</span>
            <span class="text-xs text-muted-foreground">
              {suggestion.subtitle}
              {suggestion.kind === "member" && suggestion.isCurrentUser
                ? m.settings_workspace_invite_suggestion_you_suffix()
                : ""}
            </span>
          </div>
        </Command.Item>
      {/each}
    </Command.Group>
  </Command.List>
</Command.Root>
