<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GithubJobSteps from "./GithubJobSteps.svelte";
  import { GITHUB_STORY_JOB } from "./GithubStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/GitHub/Job steps",
    component: GithubJobSteps,
  });
</script>

<Story name="Failed stage" args={{ details: GITHUB_STORY_JOB }} />
<Story
  name="Successful stages"
  args={{ details: { ...GITHUB_STORY_JOB, steps: GITHUB_STORY_JOB.steps.map((step) => ({ ...step, conclusion: "success" })) } }}
/>
<Story
  name="Running stage"
  args={{ details: { ...GITHUB_STORY_JOB, steps: GITHUB_STORY_JOB.steps.map((step) => step.number === 3 ? { ...step, status: "in_progress", conclusion: null, durationMs: null } : step) } }}
/>
<Story name="No stages yet" args={{ details: { ...GITHUB_STORY_JOB, steps: [] } }} />
<Story name="Unavailable" args={{ details: { ...GITHUB_STORY_JOB, steps: null } }} />
