<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainOfThoughtPlayground from "./ChainOfThoughtPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Chain of thought",
    component: ChainOfThoughtPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Reasoning" args={{ section: "reasoning" }} />

<Story name="Todos" args={{ section: "todos" }} />

<Story name="Tools" args={{ section: "tools" }} />

<Story name="Questions and fan-out" args={{ section: "interactive" }} />

<Story name="Coding and groups" args={{ section: "coding" }} />

<Story name="Full chain" args={{ section: "chain" }} />

<Story name="Full parts, no scope" args={{ section: "fullParts" }} />

<Story name="Claude Code turn" args={{ section: "claudeCode" }} />

<Story name="Claude Code turn with subagents" args={{ section: "claudeSubagents" }} />

<Story name="Codex turn" args={{ section: "codex" }} />
