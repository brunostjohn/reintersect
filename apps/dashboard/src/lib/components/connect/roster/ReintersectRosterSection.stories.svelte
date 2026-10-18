<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { CONNECT_ROSTER_PAGE_SIZE } from "@reintersect/zero";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ReintersectRosterPlayground from "./ReintersectRosterPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Reintersect circle roster",
    component: ReintersectRosterPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" args={{ state: "populated" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Cached, awaiting server" args={{ state: "cached" }} />
<Story name="All connected circles" args={{ state: "multiple-peers" }} />
<Story name="Finding connected circles" args={{ state: "peers-loading" }} />
<Story name="Connection query error" args={{ state: "peers-error" }} />
<Story name="Disconnected" args={{ state: "disconnected" }} />
<Story name="Long names" args={{ state: "long-names" }} />
<Story
  name="Filter with no match"
  args={{ state: "populated" }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const query = "zzzz";

    await userEvent.type(await canvas.findByRole("textbox"), query);
    await waitFor(() =>
      expect(canvas.getByText(m.common_feedback_no_matches_for({ query }))).toBeVisible(),
    );
  }}
/>
<Story
  name="3,000 people, paginated"
  exportName="ThreeThousandPeople"
  args={{ state: "many" }}
  play={async ({ canvasElement }) => {
    const list = await within(canvasElement).findByRole("list", {
      name: m.connect_roster_list_label_reintersect({ name: "Acme" }),
    });

    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((row) => Number(row.getAttribute("aria-posinset"))),
      ).toContain(1),
    );
    list.scrollTo({ top: list.scrollHeight });

    await waitFor(() =>
      expect(
        Math.max(
          ...within(list)
            .getAllByRole("listitem")
            .map((row) => Number(row.getAttribute("aria-posinset"))),
        ),
      ).toBeGreaterThan(CONNECT_ROSTER_PAGE_SIZE),
    );
  }}
/>
<Story
  name="Phone"
  args={{ state: "long-names" }}
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>
