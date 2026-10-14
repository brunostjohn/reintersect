<script lang="ts">
  import FilesView from "./FilesView.svelte";
  import { useCircleFiles } from "./filesFeed.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
  }

  const { teamId, teamSlug }: Props = $props();

  const files = useCircleFiles(() => ({ teamId, teamSlug }));
</script>

<FilesView {files} {teamSlug} />
