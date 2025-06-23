<script lang="ts">
  import { Dropdown } from "@reintersect/ui";
  import DeletePostModal from "./DeletePostModal.svelte";
  import PostActionsTrigger from "./PostActionsTrigger.svelte";

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();
</script>

<Dropdown.Root>
  <PostActionsTrigger />
  <Dropdown.Content>
    <DeletePostModal {postId} {teamSlug} />
    <!-- <Dropdown.Item>
    <Pencil class="mr-2 size-4" />
    <span>Edit</span>
  </Dropdown.Item> -->
  </Dropdown.Content>
</Dropdown.Root>
