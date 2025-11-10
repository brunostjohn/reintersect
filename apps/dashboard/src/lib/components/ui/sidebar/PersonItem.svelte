<script lang="ts">
  import { Avatar, Sidebar } from "@reintersect/ui";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { useHoverPrefetch } from "$lib/hooks";
  import { person, messagesWithPerson } from "@reintersect/backend/zeroSchema";
  import { resolve } from "$app/paths";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
    id: string;
  }

  const { firstName, lastName, image, id }: Props = $props();

  const initials = $derived(`${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase());

  const personHoverPrefetch = useHoverPrefetch((auth) => ({
    queries: person(auth, { memberId: id, orgId: auth.orgId }),
    ttl: "10m",
  }));

  const messagesWithPersonHoverPrefetch = useHoverPrefetch((auth) => ({
    queries: messagesWithPerson(auth, { memberId: auth.memberId, personId: id }),
    ttl: "10m",
  }));
</script>

<Sidebar.MenuItem
  {@attach personHoverPrefetch.attachment}
  {@attach messagesWithPersonHoverPrefetch.attachment}
>
  <Sidebar.MenuButton
    isActive={page.url.pathname === `/people/${id}`}
    onclick={() => goto(resolve(`/people/${id}`))}
  >
    <Avatar.Root class="size-4">
      <Avatar.Image src={image} alt={`${firstName} ${lastName}`} />
      <Avatar.Fallback class="text-[0.4rem]">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <p>{firstName} {lastName}</p>
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
