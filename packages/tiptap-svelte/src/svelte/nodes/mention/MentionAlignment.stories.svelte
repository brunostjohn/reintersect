<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StaticExternalReference from "#svelte/nodes/externalReference/StaticExternalReference.svelte";
  import StaticMention from "./StaticMention.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Mentions/Inline alignment" });
</script>

<script lang="ts">
  import { setMentionDataAdapter } from "./dataAdapter";
  import { mentionDataStub } from "./mentionDataFixtures";

  setMentionDataAdapter(mentionDataStub({ selfMemberId: "ada" }));
</script>

{#snippet prose()}
  <p>
    Ask <StaticMention id="ada" text="Ada Lovelace" itemType="person" /> about
    <StaticExternalReference
      provider="linear"
      identifier="ENG-42"
      url="https://linear.app/example/issue/ENG-42"
      title="Fix mention alignment"
    />
    before reviewing
    <StaticExternalReference
      provider="github"
      identifier="reintersect/reintersect#42"
      url="https://github.com/reintersect/reintersect/pull/42"
      title="Polish inline references"
    />
    together. The labels should sit level with the surrounding sentence.
  </p>
{/snippet}

<Story name="Body text">
  <div class="max-w-xl p-6 text-base leading-relaxed text-foreground">{@render prose()}</div>
</Story>

<Story name="Compact text">
  <div class="max-w-sm p-6 text-sm leading-normal text-foreground">{@render prose()}</div>
</Story>

<Story name="Large text">
  <div class="max-w-2xl p-6 text-xl leading-relaxed text-foreground">{@render prose()}</div>
</Story>
