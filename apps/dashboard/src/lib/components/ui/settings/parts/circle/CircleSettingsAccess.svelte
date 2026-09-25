<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import VisibilitySelect from "$lib/components/teams/VisibilitySelect.svelte";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();
</script>

<CircleSettingsPage
  {slug}
  title={m.common_labels_access()}
  description={m.settings_circle_access_description()}
>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{m.circles_visibility_label()}</p>
        <p class="mt-px text-[13px] text-muted-foreground">
          {m.settings_circle_access_visibility_description()}
        </p>
      </div>
      <VisibilitySelect {slug} />
    </div>
  </div>
</CircleSettingsPage>
