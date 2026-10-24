<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { page } from "$app/state";
  import TablePlayground from "./TablePlayground.svelte";

  const followGoto = (to: string) => {
    const mockedPage: { url: URL } = page;

    mockedPage.url = new URL(to, mockedPage.url);
  };

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Table",
    component: TablePlayground,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: { navigation: { goto: followGoto } },
    },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const MANY = 2000;

  const HIDDEN_LINE_TITLE = "Pricing page copy review";

  const HIDDEN_LINE = "Mira is waiting on Theo to review the pricing page copy.";

  const hidesTheLine = async ({ canvasElement }: PlayContext) => {
    const row = await waitFor(() => {
      const found = Array.from(
        canvasElement.querySelectorAll<HTMLElement>("[data-table-list-row]"),
      ).find((each) => each.textContent?.includes(HIDDEN_LINE_TITLE));
      expect(found).toBeDefined();
      return found;
    });

    await expect(row).not.toHaveTextContent(HIDDEN_LINE);
  };

  const atUrl = (search: string) => ({
    sveltekit_experimental: {
      state: {
        page: { url: new URL(`https://app.reintersect.com/circles/launch/table${search}`) },
      },
    },
  });

  const sortBy =
    (column: string) =>
    async ({ canvasElement }: PlayContext) => {
      const header = await waitFor(() =>
        within(canvasElement).getByRole("button", { name: column }),
      );

      await userEvent.click(header);
    };

  const phaseHeader = (canvasElement: HTMLElement) =>
    within(canvasElement).queryByRole("columnheader", { name: "Phase" });

  const hidesPhase = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(within(canvasElement).getByRole("columnheader", { name: "Status" })).toBeTruthy(),
    );
    await expect(phaseHeader(canvasElement)).toBeNull();
  };

  const showsPhase = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(phaseHeader(canvasElement)).toBeTruthy());
  };

  const leftEdge = (element: Element | null | undefined) => {
    if (!element) throw new Error("The alignment target is missing");

    return element.getBoundingClientRect().left;
  };

  const linesUpWithStatus = async ({ canvasElement }: PlayContext) => {
    const header = await waitFor(() =>
      within(canvasElement).getByRole("columnheader", { name: "Conversation" }),
    );
    const statusLabel = canvasElement.querySelector("[data-conversations-status-filter] span");
    const headerLabel = header.querySelector("button span");
    const firstTitle = canvasElement.querySelector('[data-post-id] [role="cell"] a');

    await expect(Math.abs(leftEdge(headerLabel) - leftEdge(statusLabel))).toBeLessThan(1);
    await expect(Math.abs(leftEdge(firstTitle) - leftEdge(statusLabel))).toBeLessThan(1);
  };

  const openSortMenu = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() =>
      within(canvasElement).getByRole("button", { name: /^Sort by/ }),
    );

    await userEvent.click(trigger);
    await waitFor(() =>
      expect(within(document.body).getByRole("menuitem", { name: "Phase" })).toBeTruthy(),
    );
  };

  const scrollerIn = (canvasElement: HTMLElement, selector: string) =>
    waitFor(() => {
      const scroller = canvasElement.querySelector<HTMLElement>(selector);

      if (!scroller) throw new Error("The table scroller is missing");

      return scroller;
    });

  const pagesOnScroll =
    (selector: string) =>
    async ({ canvasElement }: PlayContext) => {
      const scroller = await scrollerIn(canvasElement, selector);

      await waitFor(() => expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight));

      const firstPage = scroller.scrollHeight;

      scroller.scrollTop = scroller.scrollHeight;

      await waitFor(() => expect(scroller.scrollHeight).toBeGreaterThan(firstPage), {
        timeout: 5000,
      });
    };

  const sortsOnTheServerAndPages = async (context: PlayContext) => {
    await sortBy("Conversation")(context);
    await pagesOnScroll("[data-table-scroller]")(context);
  };

  const fallsBackToTheCap = async (context: PlayContext) => {
    await sortBy("Messages")(context);

    const scroller = await scrollerIn(context.canvasElement, "[data-table-scroller]");

    scroller.scrollTop = scroller.scrollHeight;

    await waitFor(() =>
      expect(within(context.canvasElement).getByText(/500 most recently active/)).toBeTruthy(),
    );
  };

  const openStatusFilter = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() =>
      within(canvasElement).getByRole("button", { name: /^Status/ }),
    );

    await userEvent.click(trigger);
  };
</script>

<Story name="Launch week, dark" args={{ theme: "dark" }} />

<Story name="Launch week, light" args={{ theme: "light" }} />

<Story
  name="Lines up with the Status filter"
  args={{ theme: "dark", statuses: true }}
  play={linesUpWithStatus}
/>

<Story name="With circle statuses" args={{ theme: "dark", statuses: true }} />

<Story name="Not engaged yet, no status, dark" args={{ theme: "dark", notEngaged: true }} />

<Story
  name="Not engaged yet, no status, Phase column, light"
  args={{ theme: "light", statuses: true, notEngaged: true }}
/>

<Story
  name="Not engaged yet, no status, phone"
  args={{ theme: "dark", notEngaged: true }}
  globals={PHONE}
/>

<Story name="Line not worth showing, dark" args={{ theme: "dark", lineHidden: true }} />

<Story
  name="Line not worth showing, phone"
  args={{ theme: "dark", lineHidden: true }}
  globals={PHONE}
  play={hidesTheLine}
/>

<Story name="Default statuses, no Phase column" args={{ theme: "dark" }} play={hidesPhase} />

<Story
  name="Custom statuses, Phase column"
  args={{ theme: "light", statuses: true }}
  play={showsPhase}
/>

<Story name="Decisions before their titles sync" args={{ theme: "dark", decisionTitles: false }} />

<Story name="Sorted by messages" args={{ theme: "dark" }} play={sortBy("Messages")} />

<Story name="Sorted by title" args={{ theme: "light" }} play={sortBy("Conversation")} />

<Story name="Filtered to Waiting" args={{ theme: "dark" }} parameters={atUrl("?status=waiting")} />

<Story
  name="Filtered to a circle status"
  args={{ theme: "dark", statuses: true }}
  parameters={atUrl("?status=status-review")}
/>

<Story
  name="Filtered to a person"
  args={{ theme: "dark" }}
  parameters={atUrl("?person=member-kai")}
/>

<Story name="Status filter open" args={{ theme: "dark", statuses: true }} play={openStatusFilter} />

<Story name="Search with no matches" args={{ theme: "dark" }} parameters={atUrl("?q=zebra")} />

<Story name="Empty circle" args={{ theme: "dark", fixture: "empty" }} />

<Story name="Loading" args={{ theme: "dark", fixture: "loading" }} />

<Story
  name="Loading, custom statuses"
  args={{ theme: "dark", fixture: "loading", statuses: true }}
/>

<Story name="Error" args={{ theme: "dark", fixture: "error" }} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, light" args={{ theme: "light" }} globals={PHONE} />

<Story name="Phone, loading" args={{ theme: "dark", fixture: "loading" }} globals={PHONE} />

<Story
  name="Phone, sort menu keeps Phase"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={openSortMenu}
/>

<Story
  name="2,000 conversations, pages as you scroll"
  exportName="TwoThousandConversationsPaging"
  args={{ theme: "dark", count: MANY }}
  play={pagesOnScroll("[data-table-scroller]")}
/>

<Story
  name="2,000 conversations, sorted by title on the server"
  exportName="TwoThousandSortedByTitle"
  args={{ theme: "light", count: MANY }}
  play={sortsOnTheServerAndPages}
/>

<Story
  name="2,000 conversations, sorted by messages in the browser"
  exportName="TwoThousandSortedByMessages"
  args={{ theme: "light", count: MANY }}
  play={fallsBackToTheCap}
/>

<Story
  name="2,000 conversations, phone"
  exportName="TwoThousandConversationsPhone"
  args={{ theme: "dark", count: MANY }}
  globals={PHONE}
  play={pagesOnScroll("[data-table-list]")}
/>
