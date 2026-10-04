<script lang="ts">
  import type { MemberSuggestion } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import UserRoundX from "@lucide/svelte/icons/user-round-x";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    matched: boolean;
    suggestion: MemberSuggestion | undefined;
    onAccept: () => void;
    onReject: () => void;
  }

  const { matched, suggestion, onAccept, onReject }: Props = $props();
</script>

{#snippet rejectItem()}
  <DropdownContextMenu.Item onSelect={onReject}>
    <UserRoundX class="mr-2" aria-hidden="true" />
    <span>{m.chat_import_people_not_this_person()}</span>
  </DropdownContextMenu.Item>
{/snippet}

{#if matched}
  {@render rejectItem()}
{:else if suggestion}
  <DropdownContextMenu.Group>
    <DropdownContextMenu.GroupHeading>
      {m.chat_import_people_suggestion_looks_like({ name: suggestion.name })}
    </DropdownContextMenu.GroupHeading>
    <DropdownContextMenu.Item onSelect={onAccept}>
      <Check class="mr-2" aria-hidden="true" />
      <span>{m.chat_import_people_suggestion_accept()}</span>
    </DropdownContextMenu.Item>
    {@render rejectItem()}
  </DropdownContextMenu.Group>
{/if}
