<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import * as Tooltip from "./";

  const { Story } = defineMeta({
    title: "UI/Tooltip",
    component: Tooltip.Content,
    tags: ["autodocs"],
  });
</script>

<Story name="Execute with agent" asChild>
  <div
    class="flex min-h-80 items-center justify-center bg-white p-8 text-slate-950 dark:bg-slate-950 dark:text-white"
  >
    <div
      class="relative isolate flex min-h-56 w-full max-w-xl items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-fuchsia-500 via-cyan-400 to-amber-300 p-16 shadow-sm"
    >
      <div
        class="absolute -left-12 -top-20 h-48 w-48 rounded-full bg-fuchsia-300/70 blur-3xl"
      ></div>
      <div
        class="absolute -bottom-20 -right-12 h-52 w-52 rounded-full bg-cyan-200/80 blur-3xl"
      ></div>
      <div
        class="absolute inset-0 bg-[linear-gradient(120deg,transparent_0%,rgba(255,255,255,0.42)_48%,transparent_50%)]"
      ></div>

      <Tooltip.Provider>
        <Tooltip.Root open={true}>
          <Tooltip.Trigger
            class="relative z-10 rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-transform hover:-translate-y-0.5 dark:bg-white dark:text-slate-950"
          >
            Run with agent
          </Tooltip.Trigger>
          <Tooltip.Content side="top" forceMount>
            <div class="flex items-center gap-3">
              <span class="font-medium">Execute with agent</span>
              <span class="text-xs text-white/60">⌘↵</span>
            </div>
          </Tooltip.Content>
        </Tooltip.Root>
      </Tooltip.Provider>
    </div>
  </div>
</Story>

<Story name="Long content" asChild>
  <div
    class="flex min-h-80 items-center justify-center bg-white p-8 text-slate-950 dark:bg-slate-950 dark:text-white"
  >
    <Tooltip.Provider>
      <Tooltip.Root open={true}>
        <Tooltip.Trigger
          class="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-950 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          Hover for details
        </Tooltip.Trigger>
        <Tooltip.Content side="top" forceMount class="max-w-64 whitespace-normal leading-relaxed">
          Use this action to send the selected context to the agent and execute the next step
          without leaving the current conversation.
        </Tooltip.Content>
      </Tooltip.Root>
    </Tooltip.Provider>
  </div>
</Story>
