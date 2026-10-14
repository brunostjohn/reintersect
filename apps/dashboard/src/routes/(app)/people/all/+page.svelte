<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import PeopleAllView from "$lib/components/peopleAll/PeopleAllView.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.people_all_page_title();
  });
</script>

<PeopleAllView />
