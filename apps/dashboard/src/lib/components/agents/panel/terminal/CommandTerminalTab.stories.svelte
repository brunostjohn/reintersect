<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CommandTerminalTabPlayground from "./CommandTerminalTabPlayground.svelte";
  import { CREATE_APP_OUTPUT } from "./fakeCommandTerminalTransport";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Command Terminal Tab",
    component: CommandTerminalTabPlayground,
    parameters: {
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });
</script>

<Story name="Running with output" />
<Story
  name="Finished with exit code"
  args={{
    command: "Completed",
    commandText: "pnpm create vite widget",
    exitCode: 0,
    outcome: { kind: "output", output: CREATE_APP_OUTPUT },
  }}
/>
<Story
  name="Failed"
  args={{
    command: "Failed",
    exitCode: 1,
    outcome: {
      kind: "output",
      output: "Traceback (most recent call last):\r\n  File \"<stdin>\", line 1\r\nNameError: name 'results' is not defined\r\n",
    },
  }}
/>
<Story name="Read-only viewer" args={{ canWrite: false }} />
<Story name="Output unavailable" args={{ outcome: { kind: "outputFailed", output: "" } }} />
<Story name="Missing command" args={{ command: "missing" }} />
<Story name="Loading" args={{ command: "loading" }} />
<Story
  name="Phone"
  args={{ phone: true }}
  globals={{ viewport: { value: "phone390", isRotated: false } }}
/>
