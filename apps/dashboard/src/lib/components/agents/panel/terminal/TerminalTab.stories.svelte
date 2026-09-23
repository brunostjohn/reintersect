<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TerminalTabPlayground from "./TerminalTabPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Terminal Tab",
    component: TerminalTabPlayground,
  });
</script>

<Story name="Sandbox loading" args={{ sandbox: "loading" }} />
<Story name="No sandbox" args={{ sandbox: "none" }} />
<Story name="Stopped" args={{ sandbox: "Stopped" }} />
<Story name="Waking" args={{ sandbox: "Stopped", waking: true }} />
<Story name="Wake failed" args={{ sandbox: "Stopped", wakeFailed: true }} />
<Story name="Provisioning" args={{ sandbox: "Provisioning" }} />
<Story name="Stopping" args={{ sandbox: "Stopping" }} />
<Story name="Expired" args={{ sandbox: "Expired" }} />
<Story
  name="Connecting"
  args={{ outcome: { kind: "connecting" } }}
  parameters={{
    docs: {
      description: {
        story: "A bare terminal with no status line and no spinner in the tab.",
      },
    },
  }}
/>
<Story name="Connected" args={{ outcome: { kind: "echo" } }} />
<Story
  name="Retrying"
  args={{ outcome: { kind: "retrying" } }}
  parameters={{
    docs: {
      description: {
        story:
          "The shell stays visible with no status line while it reconnects. The tab in the strip shows a spinner instead.",
      },
    },
  }}
/>
<Story name="Disconnected" args={{ outcome: { kind: "exhausted" } }} />
<Story name="Exited" args={{ outcome: { kind: "exit", code: 1 } }} />
<Story name="Session changed" args={{ outcome: { kind: "closed", reason: "session_changed" } }} />
<Story name="Tab closed elsewhere" args={{ outcome: { kind: "closed", reason: "tab_closed" } }} />
<Story name="Going to sleep" args={{ outcome: { kind: "closed", reason: "lease_lost" } }} />
<Story name="Too many terminals" args={{ outcome: { kind: "closed", reason: "capacity" } }} />
