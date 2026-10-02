<script module lang="ts">
  import type { CommandOutput } from "./codingActivity";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CommandTerminal from "./CommandTerminal.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Command terminal",
    parameters: { layout: "fullscreen" },
  });

  const STARTED_AT = "2026-08-29T18:00:00.000Z";

  const RUNNING: CommandOutput = {
    commandId: "story-command",
    command: "pnpm --filter @reintersect/dashboard test",
    cwd: "/reintersect/sandbox/repositories/reintersect",
    status: "running",
    startedAt: STARTED_AT,
  };

  const completed = (fields: Partial<CommandOutput>): CommandOutput => ({
    ...RUNNING,
    status: "completed",
    finishedAt: "2026-08-29T18:00:18.000Z",
    exitCode: 0,
    ...fields,
  });

  const CHUNKS: CommandOutput["outputChunks"] = [
    { cursor: 21, stream: "Stdout", content: "\u001b[1m RUN \u001b[0m dashboard\n" },
    { cursor: 48, stream: "Stderr", content: "\u001b[33mwarning\u001b[0m slow test\n" },
    { cursor: 85, stream: "Stdout", content: "12 tests passed\n" },
  ];

  const noop = () => undefined;
</script>

{#snippet frame(
  title: string,
  note: string,
  output: CommandOutput,
  elapsedMs: number | undefined,
)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{title}</h2>
    <p class="text-muted-foreground mt-1 mb-2 text-xs leading-5">{note}</p>
    <CommandTerminal
      {output}
      chunks={output.outputChunks ?? []}
      {elapsedMs}
      onStop={noop}
      onSendInput={noop}
    />
  </section>
{/snippet}

<Story name="States">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-6 text-base font-medium">Command terminal</h1>
      {@render frame(
        "Running, no output yet",
        "The command started but has not printed anything, so the card waits with its controls.",
        RUNNING,
        42_000,
      )}
      {@render frame(
        "Completed with output",
        "Recorded output chunks replay into the terminal with their colours.",
        completed({ outputChunks: CHUNKS }),
        18_000,
      )}
      {@render frame(
        "Completed with a head and tail",
        "A long run keeps its first and last lines, with the omitted middle marked.",
        completed({ head: "RUN dashboard\n", tail: "12 tests passed\n" }),
        18_000,
      )}
      {@render frame(
        "Completed without output",
        "The command printed nothing, so the card says so.",
        completed({}),
        18_000,
      )}
      {@render frame(
        "Failed",
        "A non-zero exit reads as a failure, and the model saw truncated output.",
        completed({
          status: "failed",
          exitCode: 1,
          output: "1 test failed\n",
          modelOutputTruncated: true,
        }),
        18_000,
      )}
      {@render frame(
        "Detached, still running",
        "Claude Code or Codex runs this in its own session, so the card shows saved output without Send input or Stop.",
        { ...RUNNING, output: "Waiting for file changes...\n", detached: true },
        42_000,
      )}
      {@render frame(
        "Never timed",
        "The command has no recorded start, so the header leaves the duration out.",
        completed({ output: "12 tests passed\n" }),
        undefined,
      )}
    </div>
  </main>
</Story>
