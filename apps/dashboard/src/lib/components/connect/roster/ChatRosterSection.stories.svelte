<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ChatRosterPlayground from "./ChatRosterPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle members roster",
    component: ChatRosterPlayground,
    parameters: {
      layout: "fullscreen",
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

  const phoneViewport = { viewport: { value: "phone390", isRotated: false } };

  const filterFor =
    (query: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);

      await userEvent.type(await canvas.findByRole("textbox"), query);
      await waitFor(() =>
        expect(canvas.getByText(m.common_feedback_no_matches_for({ query }))).toBeVisible(),
      );
    };
</script>

<Story name="Populated, Discord" args={{ state: "populated", provider: "discord" }} />
<Story name="Populated, Slack" args={{ state: "populated", provider: "slack" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty after the first sync" args={{ state: "empty" }} />
<Story name="Syncing before the first sync" args={{ state: "syncing" }} />
<Story name="Syncing from Slack" args={{ state: "syncing", provider: "slack" }} />
<Story name="Frozen after disconnect" args={{ state: "frozen" }} />
<Story
  name="Frozen Slack roster beside a live Discord one"
  args={{ state: "frozen-beside-live" }}
/>
<Story name="Long names" args={{ state: "long-names" }} />
<Story name="1000 people" exportName="AThousandPeople" args={{ state: "thousand" }} />
<Story name="Filter with no match" args={{ state: "populated" }} play={filterFor("zzzz")} />
<Story name="Phone, populated" args={{ state: "populated" }} globals={phoneViewport} />
<Story name="Phone, long names" args={{ state: "long-names" }} globals={phoneViewport} />
