<script lang="ts">
  import { Avatar, cn } from "@reintersect/ui";
  import { getContext } from "svelte";
  import { useSession } from "$lib/hooks";
  import { useZeroQuery } from "$lib/components/zero";
  import { meMember } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
  }

  const { placeholderClass, imageClass, class: className }: Props = $props();

  const avatarColor = getContext("avatarColor");
  const session = useSession();
  const meMemberQuery = useZeroQuery(() =>
    meMember({
      memberId: $session.data?.member?.id,
      orgId: $session.data?.session?.activeOrganizationId,
      userId: $session.data?.user?.id,
    })
  );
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
