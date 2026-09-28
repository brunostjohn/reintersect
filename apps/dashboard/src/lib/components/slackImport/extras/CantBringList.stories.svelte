<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CantBringList from "./CantBringList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Cant bring list",
    component: CantBringList,
  });
</script>

<Story asChild name="Populated">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <CantBringList />
  </div>
</Story>

<Story asChild name="With export counts">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <CantBringList huddleTranscriptCount={12} groupDmCount={4} />
  </div>
</Story>

<Story asChild name="One of each">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <CantBringList huddleTranscriptCount={1} groupDmCount={1} />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px] bg-background p-4 text-foreground">
    <CantBringList />
  </div>
</Story>

<Story asChild name="Phone width with export counts">
  <div class="w-[343px] bg-background p-4 text-foreground">
    <CantBringList huddleTranscriptCount={12} groupDmCount={4} />
  </div>
</Story>
