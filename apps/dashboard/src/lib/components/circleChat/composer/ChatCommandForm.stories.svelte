<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import ChatCommandFormStoryHost from "./ChatCommandFormStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Composer/App command",
    component: ChatCommandFormStoryHost,
    args: { theme: "dark" },
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const focusNotify = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(within(canvasElement).getByText("notify", { selector: "label" }));
  };

  const searchWeb = async () => {
    await userEvent.keyboard("web");
  };
</script>

<Story name="New command" args={{ scenario: "empty" }} />
<Story
  name="New command, light"
  exportName="NewCommandLight"
  args={{ scenario: "empty", theme: "light" }}
/>

<Story name="Choosing a value" args={{ scenario: "choosing" }} />
<Story
  name="Choosing a value, light"
  exportName="ChoosingAValueLight"
  args={{ scenario: "choosing", theme: "light" }}
/>

<Story name="Filled in" args={{ scenario: "filled" }} />
<Story
  name="Filled in, light"
  exportName="FilledInLight"
  args={{ scenario: "filled", theme: "light" }}
/>

<Story name="Optional option added" args={{ scenario: "optional" }} play={focusNotify} />
<Story
  name="Optional option added, light"
  exportName="OptionalOptionAddedLight"
  args={{ scenario: "optional", theme: "light" }}
  play={focusNotify}
/>

<Story name="Rejected" args={{ scenario: "rejected" }} />
<Story
  name="Rejected, light"
  exportName="RejectedLight"
  args={{ scenario: "rejected", theme: "light" }}
/>

<Story name="Searching app objects" args={{ scenario: "searching" }} play={searchWeb} />
<Story
  name="Searching app objects, light"
  exportName="SearchingAppObjectsLight"
  args={{ scenario: "searching", theme: "light" }}
  play={searchWeb}
/>

<Story name="Phone" args={{ scenario: "filled" }} globals={PHONE} />
<Story
  name="Phone, choosing a value"
  exportName="PhoneChoosingAValue"
  args={{ scenario: "choosing" }}
  globals={PHONE}
/>
<Story
  name="Phone, light"
  exportName="PhoneLight"
  args={{ scenario: "choosing", theme: "light" }}
  globals={PHONE}
/>
