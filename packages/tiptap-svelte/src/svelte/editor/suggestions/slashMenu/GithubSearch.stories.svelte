<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import GithubSearchStoryHarness from "./GithubSearchStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/GitHub/Search",
    component: GithubSearchStoryHarness,
  });
</script>

<Story name="Results" args={{ mode: "results", typed: "login" }} />
<Story name="Repositories tab" args={{ mode: "results", typed: "repos reintersect" }} />
<Story name="Issues tab" args={{ mode: "results", typed: "issues login" }} />
<Story name="Pull requests tab" args={{ mode: "results", typed: "prs login" }} />
<Story name="Code tab" args={{ mode: "results", typed: "code login" }} />
<Story name="Empty" args={{ mode: "empty", typed: "login" }} />
<Story name="Code unavailable" args={{ mode: "codeUnavailable", typed: "login" }} />
<Story
  name="Code unavailable on the Code tab"
  args={{ mode: "codeUnavailable", typed: "code login" }}
/>
<Story name="Truncated" args={{ mode: "truncated", typed: "login" }} />
<Story name="Rate limit" args={{ mode: "cooldown", typed: "login" }} />

<Story
  name="Constrained viewport"
  asChild
  play={async ({ canvasElement }) => {
    const menu = await within(canvasElement).findByRole("menu", { name: "GitHub results" });
    await waitFor(() => {
      const viewport = menu.querySelector<HTMLElement>("[data-scroll-area-viewport]");
      if (!viewport) throw new Error("Missing suggestion scroll viewport");

      expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
      expect(menu.getBoundingClientRect().height).toBeLessThanOrEqual(140);
      expect(menu.getBoundingClientRect().width).toBeLessThanOrEqual(300);
    });
  }}
>
  <div style="--suggestion-available-height: 140px; --suggestion-available-width: 300px">
    <GithubSearchStoryHarness mode="results" typed="login" />
  </div>
</Story>
