<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import RosterMentionStoryHost from "./RosterMentionStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Mentions/Roster people",
    component: RosterMentionStoryHost,
  });

  const pickAda = async () => {
    const item = await within(document.body).findByText("Ada Lovelace", undefined, {
      timeout: 3000,
    });

    await userEvent.click(item);
  };

  const pickAdaHeld = async () => {
    await pickAda();
    await waitFor(() =>
      expect(
        document.querySelector('[data-mention-id^="roster:"][aria-busy="true"]'),
      ).not.toBeNull(),
    );
  };
</script>

<Story name="Roster beside members, Discord" args={{ mode: "populated", provider: "discord" }} />
<Story name="Roster beside members, Slack" args={{ mode: "populated", provider: "slack" }} />
<Story
  name="Apps and user groups, Slack"
  args={{ mode: "populated", provider: "slack", query: "al" }}
/>
<Story name="Roster arrives after members" args={{ mode: "slow" }} />
<Story name="Long roster names" args={{ mode: "long-names", query: "o" }} />
<Story name="No match anywhere" args={{ mode: "populated", query: "zzzz" }} />
<Story name="Pick held while the actor is linked" args={{ mode: "held" }} play={pickAdaHeld} />
<Story name="Pick links, then inserts the mention" args={{ mode: "resolves" }} play={pickAda} />
<Story name="Pick fails with a toast" args={{ mode: "fails" }} play={pickAda} />
