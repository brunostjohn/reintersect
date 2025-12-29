<script lang="ts">
  import { Avatar, Sidebar } from "@reintersect/ui";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { usePrefetch } from "$lib/hooks";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
    id: string;
  }

  const { firstName, lastName, image, id }: Props = $props();

  const initials = $derived(`${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase());

  const auth = useAuthContext();

  const _personPrefetch = usePrefetch(() => ({
    queries: queries.people.person({ memberId: id, orgId: auth.orgId }),
    ttl: "10m",
  }));

  const _messagesWithPersonPrefetch = usePrefetch(() => ({
    queries: queries.people.messagesWithPerson({ memberId: auth.memberId, personId: id }),
    ttl: "10m",
  }));
</script>

<Sidebar.MenuItem>
  <Sidebar.MenuButton
    isActive={page.url.pathname === `/people/${id}`}
    onclick={() => goto(resolve(`/people/${id}`))}
    {...testIdProps("personButton")}
  >
    <Avatar.Root class="size-4">
      <Avatar.Image src={image} alt={`${firstName} ${lastName}`} />
      <Avatar.Fallback class="text-[0.4rem]">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <p>{firstName} {lastName}</p>
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
