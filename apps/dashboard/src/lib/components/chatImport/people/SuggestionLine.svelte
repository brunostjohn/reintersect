<script lang="ts">
  import type { MemberSuggestion } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { FacehashAvatar } from "@reintersect/ui";

  interface Props {
    member: MemberSuggestion;
  }

  const { member }: Props = $props();
</script>

<span class="flex min-w-0 items-center gap-1.5">
  <FacehashAvatar
    id={member.memberId}
    name={member.name}
    imageUrl={member.imageUrl}
    class="size-4 shrink-0 rounded-full"
  />
  <span class="min-w-0 truncate text-foreground">
    {m.chat_import_people_suggestion_looks_like({ name: member.name })}
  </span>
  <span class="hidden min-w-0 shrink-[64] truncate text-muted-foreground @md/people:block">
    {member.email}
  </span>
</span>
