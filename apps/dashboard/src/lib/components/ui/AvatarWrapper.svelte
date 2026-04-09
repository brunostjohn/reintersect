<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { Facehash } from "@reintersect/facehash";
  import { Avatar, cn } from "@reintersect/ui";
  import { getContext } from "svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    memberId?: string;
  }

  const { placeholderClass, imageClass, class: className, memberId = "" }: Props = $props();

  const personQuery = useZeroQuery((ctx) => queries.people.person({ memberId, orgId: ctx.orgId }));
  const initials = $derived(
    `${personQuery.current?.user?.firstName?.[0] ?? ""}${personQuery.current?.user?.lastName?.[0] ?? ""}`,
  );
</script>

<Avatar.Root class={cn(className, "ring-1 ring-black/10 dark:ring-white/15")}>
  <Avatar.Image src={wrapApollo(personQuery.current?.user?.image)} class={imageClass} />
  <Avatar.Fallback class={cn(placeholderClass, "bg-muted-foreground/20")}>
    <Facehash id={memberId} {initials} intensity3d={"medium"} size="100%" />
  </Avatar.Fallback>
</Avatar.Root>
