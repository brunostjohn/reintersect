<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import PaneAppAnswersPlayground from "./PaneAppAnswersPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane/App answers",
    component: PaneAppAnswersPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const paneOf = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-circle-pane]");

  const streamOf = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-testid='circle-chat-scroll']");

  const appRowIn = (root: HTMLElement | null | undefined, id: string) =>
    root?.querySelector(`[data-app-invocation-message='${id}']`) ?? null;

  const headsTheAnswer = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () =>
        expect(
          paneOf(canvasElement)?.querySelector(
            "[data-circle-pane-message='app-answer-deploy'] [data-app-invoked-line]",
          )?.textContent,
        ).toContain(m.app_invocations_used_command({ command: "/deploy" })),
      SETTLE,
    );
  };

  const keepsPaneCommandsInThePane = async (context: PlayContext) => {
    const { canvasElement } = context;

    await headsTheAnswer(context);
    await waitFor(() => {
      expect(appRowIn(paneOf(canvasElement), "pane-deploy")).not.toBeNull();
      expect(appRowIn(paneOf(canvasElement), "pane-status")).not.toBeNull();
      expect(appRowIn(paneOf(canvasElement), "pane-shared-deploy")).not.toBeNull();
      expect(appRowIn(streamOf(canvasElement), "stream-deploy")).not.toBeNull();
    }, SETTLE);
    expect(appRowIn(streamOf(canvasElement), "pane-deploy")).toBeNull();
    expect(appRowIn(paneOf(canvasElement), "stream-deploy")).toBeNull();
  };

  const showsOthersThinking = async (context: PlayContext) => {
    await headsTheAnswer(context);
    await waitFor(
      () => expect(appRowIn(paneOf(context.canvasElement), "pane-shared-deploy")).not.toBeNull(),
      SETTLE,
    );
    expect(
      appRowIn(paneOf(context.canvasElement), "pane-shared-deploy")?.querySelectorAll("button"),
    ).toHaveLength(0);
  };

  const showsNothingOpen = async (context: PlayContext) => {
    await headsTheAnswer(context);
    expect(
      paneOf(context.canvasElement)?.querySelector("[data-app-invocation-message]"),
    ).toBeNull();
  };
</script>

<Story
  name="Populated, dark"
  exportName="PopulatedDark"
  args={{ theme: "dark" }}
  play={keepsPaneCommandsInThePane}
/>

<Story name="Populated, light" exportName="PopulatedLight" args={{ theme: "light" }} />

<Story
  name="Another member's command is thinking, dark"
  exportName="AnotherMembersCommandIsThinkingDark"
  args={{ theme: "dark", scene: "others" }}
  play={showsOthersThinking}
/>

<Story
  name="Another member's command is thinking, light"
  exportName="AnotherMembersCommandIsThinkingLight"
  args={{ theme: "light", scene: "others" }}
/>

<Story
  name="Loading, dark"
  exportName="LoadingDark"
  args={{ theme: "dark", state: "loading" }}
  play={showsNothingOpen}
/>

<Story
  name="Error, dark"
  exportName="ErrorDark"
  args={{ theme: "dark", state: "error" }}
  play={showsNothingOpen}
/>

<Story
  name="Empty, dark"
  exportName="EmptyDark"
  args={{ theme: "dark", state: "empty" }}
  play={showsNothingOpen}
/>

<Story name="Phone, dark" exportName="PhoneDark" args={{ theme: "dark" }} globals={PHONE} />
