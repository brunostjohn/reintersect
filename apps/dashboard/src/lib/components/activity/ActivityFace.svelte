<script lang="ts">
  import type { ActivityPersonView } from "./types";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    person: ActivityPersonView;
    class?: string;
  }

  const { person, class: className }: Props = $props();
</script>

<FacehashAvatar
  id={person.id}
  name={person.name}
  imageUrl={wrapApollo(person.image)}
  class={cn("size-4", className)}
/>
