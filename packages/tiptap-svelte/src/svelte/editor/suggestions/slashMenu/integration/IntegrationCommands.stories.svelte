<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import IntegrationCommandsStoryHarness from "./IntegrationCommandsStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Integrations/App commands",
    component: IntegrationCommandsStoryHarness,
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const checked = (canvasElement: HTMLElement, name: string) =>
    expect(within(canvasElement).getByRole("menuitemradio", { name })).toHaveAttribute(
      "aria-checked",
      "true",
    );

  const switchSegments = async ({ canvasElement }: PlayContext) => {
    await checked(canvasElement, "All");
    await userEvent.keyboard("{Tab}");
    await checked(canvasElement, "Commands");
    await userEvent.keyboard("{Tab}{Tab}");
    await checked(canvasElement, "Format");
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await checked(canvasElement, "Blocks");
  };
</script>

<Story name="Slash menu with commands" args={{ menu: "oneApp" }} />
<Story
  name="Slash menu with commands, light"
  exportName="SlashMenuWithCommandsLight"
  args={{ menu: "oneApp" }}
  parameters={LIGHT}
/>
<Story name="Tab switches segments" args={{ menu: "oneApp" }} play={switchSegments} />
<Story
  name="Tab switches segments, light"
  exportName="TabSwitchesSegmentsLight"
  args={{ menu: "oneApp" }}
  parameters={LIGHT}
  play={switchSegments}
/>
<Story name="Only format and blocks" args={{ menu: "formatBlocks" }} />
<Story
  name="Only format and blocks, light"
  exportName="OnlyFormatAndBlocksLight"
  args={{ menu: "formatBlocks" }}
  parameters={LIGHT}
/>
<Story name="Slash menu with several apps" args={{ menu: "apps" }} />
<Story
  name="Slash menu with several apps, light"
  exportName="SlashMenuWithSeveralAppsLight"
  args={{ menu: "apps" }}
  parameters={LIGHT}
/>
<Story name="Long descriptions show in the strip" args={{ menu: "long" }} />
<Story
  name="Long descriptions show in the strip, light"
  exportName="LongDescriptionsShowInTheStripLight"
  args={{ menu: "long" }}
  parameters={LIGHT}
/>
<Story name="Slash menu in a narrow chat composer" args={{ menu: "narrow" }} />
<Story
  name="Slash menu in a narrow chat composer, light"
  exportName="SlashMenuInANarrowChatComposerLight"
  args={{ menu: "narrow" }}
  parameters={LIGHT}
/>
<Story name="Slash menu in a wide post composer" args={{ menu: "wide" }} />
<Story
  name="Slash menu in a wide post composer, light"
  exportName="SlashMenuInAWidePostComposerLight"
  args={{ menu: "wide" }}
  parameters={LIGHT}
/>

<Story name="Choice values" args={{ picker: "choices" }} />
<Story
  name="Choice values, light"
  exportName="ChoiceValuesLight"
  args={{ picker: "choices" }}
  parameters={LIGHT}
/>
<Story name="Choice value picked" args={{ picker: "picked" }} />
<Story
  name="Choice value picked, light"
  exportName="ChoiceValuePickedLight"
  args={{ picker: "picked" }}
  parameters={LIGHT}
/>
<Story name="Member values" args={{ picker: "members" }} />
<Story
  name="Member values, light"
  exportName="MemberValuesLight"
  args={{ picker: "members" }}
  parameters={LIGHT}
/>
<Story name="App object results" args={{ picker: "objects" }} />
<Story
  name="App object results, light"
  exportName="AppObjectResultsLight"
  args={{ picker: "objects" }}
  parameters={LIGHT}
/>
<Story name="App object searching" args={{ picker: "loading" }} />
<Story
  name="App object searching, light"
  exportName="AppObjectSearchingLight"
  args={{ picker: "loading" }}
  parameters={LIGHT}
/>
<Story name="App object search failed" args={{ picker: "failed" }} />
<Story
  name="App object search failed, light"
  exportName="AppObjectSearchFailedLight"
  args={{ picker: "failed" }}
  parameters={LIGHT}
/>
<Story name="No matching values" args={{ picker: "empty" }} />
<Story
  name="No matching values, light"
  exportName="NoMatchingValuesLight"
  args={{ picker: "empty" }}
  parameters={LIGHT}
/>
<Story name="Text option with optional options" args={{ picker: "text" }} />
<Story
  name="Text option with optional options, light"
  exportName="TextOptionWithOptionalOptionsLight"
  args={{ picker: "text" }}
  parameters={LIGHT}
/>
<Story name="Command without required options" args={{ picker: "command" }} />
<Story
  name="Command without required options, light"
  exportName="CommandWithoutRequiredOptionsLight"
  args={{ picker: "command" }}
  parameters={LIGHT}
/>
