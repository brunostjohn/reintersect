<script lang="ts">
  import VisibilitySelect from "$lib/components/teams/VisibilitySelect.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();
</script>

<CircleSettingsPage
  {slug}
  title="Access"
  description="Control who can access and participate in this circle."
>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">Circle visibility</p>
        <p class="mt-px text-[13px] text-muted-foreground">
          Who can access this circle and read its board
        </p>
      </div>
      <VisibilitySelect {slug} />
    </div>
  </div>
</CircleSettingsPage>
