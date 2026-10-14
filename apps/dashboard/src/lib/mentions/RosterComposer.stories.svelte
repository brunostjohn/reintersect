<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import RosterComposerStoryHost from "./RosterComposerStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Mentions/Roster people in the post composer",
    component: RosterComposerStoryHost,
  });

  const SUGGESTIONS = '[data-testid="mention-suggestion-list"]';

  const suggestionText = () => document.querySelector(SUGGESTIONS)?.textContent ?? "";

  const typeMention = async (canvasElement: HTMLElement, text: string) => {
    const editor = await within(canvasElement).findByRole("textbox");

    await userEvent.click(editor);
    await userEvent.type(editor, text);
  };

  const showsDiscordRoster = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await typeMention(canvasElement, "@ad");
    await waitFor(() => {
      expect(suggestionText()).toContain("Ada Lovelace");
      expect(suggestionText()).toContain("#general on Discord");
      expect(suggestionText()).toContain("Maya Adams");
    });
  };

  const swapsRosterWithCircle = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await showsDiscordRoster({ canvasElement });
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Rocicorp launch" }));
    await typeMention(canvasElement, " @ad");
    await waitFor(() => {
      expect(suggestionText()).toContain("Adaeze Nwosu");
      expect(suggestionText()).toContain("#launch on Slack");
      expect(suggestionText()).not.toContain("Ada Lovelace");
    });
  };

  const showsMembersOnly = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await typeMention(canvasElement, "@a");
    await waitFor(() => {
      expect(suggestionText()).toContain("Maya Adams");
      expect(suggestionText()).not.toContain(" on Discord");
      expect(suggestionText()).not.toContain(" on Slack");
    });
  };
</script>

<Story
  name="Discord circle offers its roster"
  args={{ circle: "team-acme-discord" }}
  play={showsDiscordRoster}
/>
<Story
  name="Picking another circle swaps the roster"
  args={{ circle: "team-acme-discord" }}
  play={swapsRosterWithCircle}
/>
<Story
  name="Circle without a connection offers members only"
  args={{ circle: "team-product" }}
  play={showsMembersOnly}
/>
<Story name="No circle picked yet" args={{ circle: null }} play={showsMembersOnly} />

<Story
  name="REI circle offers the partner workspace's people"
  args={{ circle: "team-partner-rei" }}
  play={async ({ canvasElement }) => {
    await typeMention(canvasElement, "@ada");
    await waitFor(() => {
      expect(suggestionText()).toContain("Ada Partner");
      expect(suggestionText()).toContain("Partner workspace");
    });
  }}
/>
