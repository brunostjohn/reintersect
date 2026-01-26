<script lang="ts">
  import { Avatar, cn } from "@reintersect/ui";
  import { getContext } from "svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
  }

  const { placeholderClass, imageClass, class: className }: Props = $props();

  const avatarColor = getContext("avatarColor");
  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));
  const initials = $derived(
    meMemberQuery.current?.user?.firstName && meMemberQuery.current?.user?.lastName
      ? `${meMemberQuery.current?.user?.firstName[0]}${meMemberQuery.current?.user?.lastName[0]}`
      : ""
  );
</script>

<Avatar.Root class={className}>
  <Avatar.Image src={wrapApollo(meMemberQuery.current?.user?.image)} class={imageClass} />
  <Avatar.Fallback class={cn(placeholderClass, avatarColor ?? "")}>{initials}</Avatar.Fallback>
</Avatar.Root>
