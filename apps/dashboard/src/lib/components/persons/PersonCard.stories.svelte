<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import PersonCardPlayground from "./PersonCardPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/People/Person card",
    component: PersonCardPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const body = (context: PlayContext) => within(context.canvasElement.ownerDocument.body);

  const openSheet = async (context: PlayContext) => {
    await userEvent.click(await within(context.canvasElement).findByText(/show all/i));
    await waitFor(() => expect(body(context).getByText(/meetings and memos with/i)).toBeVisible());
  };

  const confirmForget = async (context: PlayContext) => {
    await userEvent.click(await within(context.canvasElement).findByText("Forget voice"));
    await waitFor(() => expect(body(context).getByRole("alertdialog")).toBeVisible());
  };

  const rename = async (context: PlayContext) => {
    await userEvent.click(await within(context.canvasElement).findByLabelText(/rename sam lee/i));
    await waitFor(() => expect(within(context.canvasElement).getByRole("textbox")).toHaveFocus());
  };

  const nameTrigger = (context: PlayContext) =>
    within(context.canvasElement).findByRole("button", { name: "Sam Lee" });

  const expectUnderName = (trigger: HTMLElement, card: HTMLElement) => {
    const name = trigger.getBoundingClientRect();
    const surface = card.getBoundingClientRect();

    expect(surface.top).toBeGreaterThanOrEqual(name.bottom);
    expect(surface.top - name.bottom).toBeLessThan(16);
    expect(Math.abs(surface.left - name.left)).toBeLessThan(16);
  };

  const openCard = async (context: PlayContext) => {
    const trigger = await nameTrigger(context);

    await userEvent.click(trigger);
    await waitFor(() => {
      const card = body(context).getByRole("dialog", { name: /about sam lee/i });

      expect(card).toBeVisible();
      expectUnderName(trigger, card);
    });
  };

  const openDrawer = async (context: PlayContext) => {
    await userEvent.click(await nameTrigger(context));
    await waitFor(() =>
      expect(body(context).getByRole("dialog", { name: /about sam lee/i })).toBeVisible(),
    );
  };

  const hoverCard = async (context: PlayContext) => {
    const trigger = await nameTrigger(context);

    await userEvent.hover(trigger);
    await waitFor(
      () => {
        const card = body(context).getByRole("dialog", { name: /about sam lee/i });

        expect(card).toBeVisible();
        expectUnderName(trigger, card);
      },
      { timeout: 3000 },
    );
  };

  const openWithKeyboard = async (context: PlayContext) => {
    const trigger = await nameTrigger(context);

    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => {
      const card = body(context).getByRole("dialog", { name: /about sam lee/i });

      expect(card).toBeVisible();
      expectUnderName(trigger, card);
      expect(card.contains(context.canvasElement.ownerDocument.activeElement)).toBe(true);
    });

    const card = body(context).getByRole("dialog", { name: /about sam lee/i });
    const merge = within(card).getByRole("button", { name: /merge with/i });
    const forget = within(card).getByRole("button", { name: /forget voice/i });

    for (const action of [merge, forget]) {
      await waitFor(async () => {
        if (context.canvasElement.ownerDocument.activeElement !== action) await userEvent.tab();

        expect(action).toHaveFocus();
      });
    }
  };

  const showsProbable = async (context: PlayContext) => {
    const canvas = within(context.canvasElement);

    await waitFor(() =>
      expect(canvas.getByText("Probably waiting on them in Acme renewal")).toBeVisible(),
    );
    expect(canvas.getAllByText("Probably Sam Lee")).toHaveLength(2);
  };

  const mergeWith = async (context: PlayContext) => {
    await userEvent.click(await within(context.canvasElement).findByText(/merge with/i));
    await waitFor(() => expect(body(context).getByText(/merge sam lee with/i)).toBeVisible());
  };
</script>

<Story name="External with meetings and open items, dark" args={{ theme: "dark" }} />

<Story name="External with meetings and open items, light" args={{ theme: "light" }} />

<Story
  name="Probably theirs, open items, dark"
  args={{ theme: "dark", scenario: "probable" }}
  play={showsProbable}
/>

<Story name="Probably theirs, open items, light" args={{ theme: "light", scenario: "probable" }} />

<Story name="Merge suggestion, dark" args={{ theme: "dark", scenario: "merge" }} />

<Story name="Merge suggestion, light" args={{ theme: "light", scenario: "merge" }} />

<Story name="Few meetings, no open items, dark" args={{ theme: "dark", scenario: "fewMeetings" }} />

<Story name="Forgotten voice, dark" args={{ theme: "dark", scenario: "forgotten" }} />

<Story
  name="Forget voice confirm, dark"
  args={{ theme: "dark", scenario: "fewMeetings" }}
  play={confirmForget}
/>

<Story name="Renaming, dark" args={{ theme: "dark", scenario: "fewMeetings" }} play={rename} />

<Story
  name="Merge with picker, dark"
  args={{ theme: "dark", scenario: "fewMeetings" }}
  play={mergeWith}
/>

<Story name="Show all meetings and memos, dark" args={{ theme: "dark" }} play={openSheet} />

<Story name="Workspace member, dark" args={{ theme: "dark", scenario: "member" }} />

<Story name="Loading, dark" args={{ theme: "dark", scenario: "loading" }} />

<Story name="Couldn't load, dark" args={{ theme: "dark", scenario: "failed" }} />

<Story name="Not here anymore, dark" args={{ theme: "dark", scenario: "missing" }} />

<Story
  name="Hover card from a name, dark"
  args={{ theme: "dark", scenario: "connected" }}
  play={openCard}
/>

<Story
  name="Hover opens the card under the name, dark"
  args={{ theme: "dark", scenario: "connected" }}
  play={hoverCard}
/>

<Story
  name="Keyboard opens the card with focus inside, dark"
  args={{ theme: "dark", scenario: "connected" }}
  play={openWithKeyboard}
/>

<Story
  name="Hover card still loading, dark"
  args={{ theme: "dark", scenario: "connected", load: "loading" }}
  play={openCard}
/>

<Story
  name="Hover card couldn't load, dark"
  args={{ theme: "dark", scenario: "connected", load: "failed" }}
  play={openCard}
/>

<Story
  name="Phone drawer, dark"
  args={{ theme: "dark", scenario: "connected" }}
  globals={PHONE}
  play={openDrawer}
/>
