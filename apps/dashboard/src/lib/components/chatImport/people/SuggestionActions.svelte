<script lang="ts">
  import type { PersonRowSuggestion } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    suggestion: PersonRowSuggestion;
    name: string;
  }

  const { suggestion, name }: Props = $props();

  const member = $derived(suggestion.member.name);
</script>

<span class="flex items-center gap-1">
  <Button
    size="sm"
    class="h-7 bg-brand-600 px-2.5 text-[13px] text-white hover:bg-brand-700"
    aria-label={m.chat_import_people_suggestion_accept_label({ name, member })}
    data-suggestion-accept=""
    onclick={(event) => suggestion.onAccept(event.currentTarget)}
  >
    {m.chat_import_people_suggestion_accept()}
  </Button>
  <Button
    variant="ghost"
    size="sm"
    class="h-7 px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
    aria-label={m.chat_import_people_suggestion_reject_label({ name, member })}
    onclick={(event) => suggestion.onReject(event.currentTarget)}
  >
    {m.chat_import_people_not_this_person()}
  </Button>
</span>
