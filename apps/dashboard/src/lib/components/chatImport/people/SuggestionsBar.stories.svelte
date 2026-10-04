<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SuggestionsBar from "./SuggestionsBar.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Suggestions bar",
    component: SuggestionsBar,
  });

  const noop = () => undefined;
</script>

<Story asChild name="Several people">
  <div class="w-[560px]">
    <SuggestionsBar count={5} reviewing={false} onReview={noop} onAcceptAll={noop} />
  </div>
</Story>

<Story asChild name="One person">
  <div class="w-[560px]">
    <SuggestionsBar count={1} reviewing={false} onReview={noop} onAcceptAll={noop} />
  </div>
</Story>

<Story asChild name="Reviewing">
  <div class="w-[560px]">
    <SuggestionsBar count={3} reviewing onReview={noop} onAcceptAll={noop} />
  </div>
</Story>

<Story asChild name="Many people">
  <div class="w-[560px]">
    <SuggestionsBar count={1204} reviewing={false} onReview={noop} onAcceptAll={noop} />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <SuggestionsBar count={5} reviewing={false} onReview={noop} onAcceptAll={noop} />
  </div>
</Story>
