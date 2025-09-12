<script lang="ts">
  import { Avatar, Sidebar } from "@reintersect/ui";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { useSession, useHoverPrefetch } from "$lib/hooks";
  import { person, messagesWithPerson } from "@reintersect/backend/zeroSchema";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
    id: string;
  }

  const { firstName, lastName, image, id }: Props = $props();

  const initials = $derived(`${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase());

  const session = useSession();

  const personHoverPrefetch = useHoverPrefetch(() => ({
    queries: person(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.member?.organizationId,
        userId: $session.data?.member?.userId,
      },
      id
    ),
    ttl: "forever",
  }));

  const messagesWithPersonHoverPrefetch = useHoverPrefetch(() => ({
    queries: messagesWithPerson(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.member?.organizationId,
        userId: $session.data?.member?.userId,
      },
      id
    ),
    ttl: "1h",
  }));
</script>

<Sidebar.MenuItem
  {@attach personHoverPrefetch.attachment}
  {@attach messagesWithPersonHoverPrefetch.attachment}
>
  <Sidebar.MenuButton
    isActive={page.url.pathname === `/people/${id}`}
    onclick={() => goto(`/people/${id}`)}
  >
    <Avatar.Root class="size-4">
      <Avatar.Image src={image} alt={`${firstName} ${lastName}`} />
      <Avatar.Fallback class="text-[0.4rem]">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <p>{firstName} {lastName}</p>
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
