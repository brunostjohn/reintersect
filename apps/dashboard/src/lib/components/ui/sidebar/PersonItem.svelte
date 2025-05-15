<script lang="ts">
  import { Avatar, Sidebar } from "@reintersect/ui";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
    id: string;
  }

  const { firstName, lastName, image, id }: Props = $props();

  const initials = $derived(`${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase());
</script>

<Sidebar.MenuItem>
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
