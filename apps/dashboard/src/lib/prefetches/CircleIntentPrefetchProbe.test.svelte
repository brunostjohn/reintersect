<script lang="ts">
  interface Props {
    slug: string;
    teamId?: string;
    view?: string;
  }

  const { slug, teamId, view }: Props = $props();
</script>

<span hidden data-circle-intent-prefetch={slug} data-team-id={teamId} data-view={view}></span>
