<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import ChatAppActionsPlayground from "./ChatAppActionsPlayground.svelte";
  import { APP_ACTION_ANSWER_ID, APP_ACTION_ANSWERING_ID } from "./chatAppActionStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/App actions",
    component: ChatAppActionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const SETTLE = { timeout: 10_000 };

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const appRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll<HTMLElement>("[data-app-invocation-message]");

  const appRowOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-app-invocation-message="${id}"]`);

  const showsAppRows = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(appRows(canvasElement).length).toBeGreaterThan(0), SETTLE);
    await expect(canvasElement.querySelector("[data-app-invocation-line]")).toBeNull();
    await expect(canvasElement.querySelector("[data-app-private-answer]")).toBeNull();
  };

  const showsNothing = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-chat-message]")).not.toBeNull(),
      SETTLE,
    );
    await expect(appRows(canvasElement)).toHaveLength(0);
  };

  const showsOthersThinking = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(appRows(canvasElement)).toHaveLength(1), SETTLE);

    const [row] = appRows(canvasElement);

    await expect(row?.querySelector("[data-app-thinking]")).not.toBeNull();
    await expect(row?.querySelector("[data-app-invoked-line]")?.textContent).not.toContain(
      m.common_labels_you(),
    );
    await expect(row?.querySelectorAll("button")).toHaveLength(0);
  };

  const lineTop = (row: Element | null | undefined) =>
    row?.querySelector("[data-app-invoked-line]")?.getBoundingClientRect().top;

  const swapsInPlace = async ({ canvasElement }: PlayContext) => {
    const thinking = await waitFor(() => {
      const row = appRowOf(canvasElement, APP_ACTION_ANSWERING_ID);
      if (row === null) throw new Error("No thinking row yet");

      return row;
    }, SETTLE);
    const before = lineTop(thinking) ?? 0;

    await userEvent.click(within(canvasElement).getByRole("button", { name: "Answer now" }));

    const answer = await waitFor(() => {
      const row = canvasElement.querySelector(`[data-chat-message="${APP_ACTION_ANSWER_ID}"]`);
      if (row === null) throw new Error("No answer yet");

      return row;
    }, SETTLE);

    await expect(appRowOf(canvasElement, APP_ACTION_ANSWERING_ID)).toBeNull();
    await expect(Math.abs((lineTop(answer) ?? 0) - before)).toBeLessThanOrEqual(1);
  };

  const offersAppActions = async ({ canvasElement }: PlayContext) => {
    const message = await waitFor(() => {
      const rows = canvasElement.querySelectorAll<HTMLElement>("[data-chat-message]");
      const last = rows[rows.length - 1];
      if (last === undefined) throw new Error("No message yet");

      return last;
    }, SETTLE);
    const { left, top } = message.getBoundingClientRect();

    await fireEvent.contextMenu(message, { clientX: left + 80, clientY: top + 12 });

    const body = within(document.body);

    await expect(await body.findByText("Create issue", {}, SETTLE)).toBeTruthy();
    await expect(body.queryByText("Sends this thread")).toBeNull();
  };
</script>

<Story
  name="Circle, populated"
  exportName="CirclePopulated"
  args={{ surface: "circle", theme: "dark" }}
  play={showsAppRows}
/>

<Story
  name="Circle, populated, light"
  exportName="CirclePopulatedLight"
  args={{ surface: "circle", theme: "light" }}
/>

<Story
  name="Circle, loading"
  exportName="CircleLoading"
  args={{ surface: "circle", state: "loading" }}
  play={showsNothing}
/>

<Story
  name="Circle, error"
  exportName="CircleError"
  args={{ surface: "circle", state: "error" }}
  play={showsNothing}
/>

<Story
  name="Circle, empty"
  exportName="CircleEmpty"
  args={{ surface: "circle", state: "empty" }}
  play={showsNothing}
/>

<Story
  name="Circle, another member's command is thinking"
  exportName="CircleAnotherMembersCommandIsThinking"
  args={{ surface: "circle", scene: "others", theme: "dark" }}
  play={showsOthersThinking}
/>

<Story
  name="Circle, thinking then the answer"
  exportName="CircleThinkingThenTheAnswer"
  args={{ surface: "circle", scene: "answering" }}
  play={swapsInPlace}
/>

<Story
  name="Circle, message menu"
  exportName="CircleMessageMenu"
  args={{ surface: "circle", state: "empty" }}
  play={offersAppActions}
/>

<Story
  name="Circle, phone"
  exportName="CirclePhone"
  args={{ surface: "circle", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="DM, populated"
  exportName="DmPopulated"
  args={{ surface: "dm", theme: "dark" }}
  play={showsAppRows}
/>

<Story
  name="DM, populated, light"
  exportName="DmPopulatedLight"
  args={{ surface: "dm", theme: "light" }}
/>

<Story
  name="DM, loading"
  exportName="DmLoading"
  args={{ surface: "dm", state: "loading" }}
  play={showsNothing}
/>

<Story
  name="DM, error"
  exportName="DmError"
  args={{ surface: "dm", state: "error" }}
  play={showsNothing}
/>

<Story
  name="DM, empty"
  exportName="DmEmpty"
  args={{ surface: "dm", state: "empty" }}
  play={showsNothing}
/>

<Story
  name="DM, another member's command is thinking"
  exportName="DmAnotherMembersCommandIsThinking"
  args={{ surface: "dm", scene: "others", theme: "dark" }}
  play={showsOthersThinking}
/>

<Story
  name="DM, thinking then the answer"
  exportName="DmThinkingThenTheAnswer"
  args={{ surface: "dm", scene: "answering" }}
  play={swapsInPlace}
/>

<Story
  name="DM, message menu"
  exportName="DmMessageMenu"
  args={{ surface: "dm", state: "empty" }}
  play={offersAppActions}
/>

<Story
  name="DM, phone"
  exportName="DmPhone"
  args={{ surface: "dm", theme: "dark" }}
  globals={PHONE}
/>
