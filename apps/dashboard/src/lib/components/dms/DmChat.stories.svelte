<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import DmChatPlayground from "./DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Chat",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const rowOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-message="${id}"]`);

  const showsThread = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "dm-hold")).not.toBeNull(), SETTLE);
    expect(
      rowOf(canvasElement, "dm-signed")?.querySelector("[data-chat-reply-line]"),
    ).not.toBeNull();
    expect(canvasElement.querySelector("[data-chat-edited]")).not.toBeNull();
  };

  const jumpsToTheOriginal = async ({ canvasElement }: PlayContext) => {
    const jump = await waitFor(() => {
      const button = rowOf(canvasElement, "dm-signed")?.querySelector<HTMLElement>(
        "[data-chat-reply-jump]",
      );
      if (button === null || button === undefined) throw new Error("No reply line yet");

      return button;
    }, SETTLE);

    await userEvent.click(jump);
    await waitFor(
      () =>
        expect(
          rowOf(canvasElement, "dm-contract")?.closest("[data-navigation-target]"),
        ).not.toBeNull(),
      SETTLE,
    );
  };

  const showsCalls = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector('[data-chat-call="call-live"]')).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelectorAll("[data-chat-call]")).toHaveLength(6);
  };

  const showsAppAnswers = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "dm-app-orphan")).not.toBeNull(), SETTLE);

    const deploy = rowOf(canvasElement, "dm-app-deploy");
    const issue = rowOf(canvasElement, "dm-app-issue");

    const deployLine = deploy?.querySelector("[data-app-invoked-line]")?.textContent;
    const issueLine = issue?.querySelector("[data-app-invoked-line]");

    expect(deployLine).toContain(m.common_labels_you());
    expect(deployLine).toContain(m.app_invocations_used_command({ command: "/deploy" }));
    expect(deploy?.textContent).toContain("Acme Deploys");
    expect(deploy?.hasAttribute("data-chat-own")).toBe(false);
    expect(issueLine?.textContent).toContain("Alex");
    expect(issueLine?.textContent).toContain(
      m.app_invocations_used_command({ command: "Create issue" }),
    );
    expect(issueLine?.querySelector("[data-app-invoked-jump='dm-form-timeout']")).not.toBeNull();
    expect(issue?.querySelector("[data-chat-reply-line]")).toBeNull();
    expect(
      rowOf(canvasElement, "dm-app-orphan")?.querySelector("[data-app-invoked-line]"),
    ).toBeNull();
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector("[data-app-invocation-message='dm-run-partner']"),
        ).not.toBeNull(),
      SETTLE,
    );
    expect(
      canvasElement.querySelector("[data-app-invocation-message='dm-run-thinking']"),
    ).not.toBeNull();
  };

  const showsPartnerThinking = async ({ canvasElement }: PlayContext) => {
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        "[data-app-invocation-message='dm-run-partner']",
      );
      if (found === null) throw new Error("No thinking row yet");

      return found;
    }, SETTLE);

    expect(row.querySelector("[data-app-invoked-line]")?.textContent).toContain("Alex");
    expect(row.querySelectorAll("button")).toHaveLength(0);
    expect(
      canvasElement.querySelector("[data-app-invocation-message='dm-run-thinking']"),
    ).toBeNull();
  };

  const keepsLegacyImagesInline = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "dm-legacy-photo")).not.toBeNull(), SETTLE);

    const legacy = rowOf(canvasElement, "dm-legacy-photo");

    expect(legacy?.querySelector("[data-chat-body] .tiptap-image")).not.toBeNull();
    expect(legacy?.querySelector("[data-chat-tray]")).toBeNull();
    expect(rowOf(canvasElement, "dm-photo")?.querySelector("[data-chat-tray]")).not.toBeNull();
  };

  const hoverActions = async (row: HTMLElement) => {
    await waitFor(async () => {
      await userEvent.unhover(row);
      await userEvent.hover(row);
      const actions = row.querySelector("[data-chat-actions]");
      await expect(actions).toHaveStyle({ pointerEvents: "auto" });
    }, SETTLE);
  };

  const messageActions = async ({ canvasElement }: PlayContext) => {
    const own = await waitFor(() => {
      const row = rowOf(canvasElement, "dm-signed");
      if (row?.querySelector("[data-chat-actions]") == null)
        throw new Error("Own message actions are not ready");

      return row;
    }, SETTLE);
    const other = await waitFor(() => {
      const row = rowOf(canvasElement, "dm-hold");
      if (row?.querySelector("[data-chat-actions]") == null)
        throw new Error("Partner message actions are not ready");

      return row;
    }, SETTLE);

    await hoverActions(own);
    await userEvent.click(within(own).getByRole("button", { name: m.common_actions_edit() }));
    await waitFor(() => expect(own.querySelector('[contenteditable="true"]')).not.toBeNull());
    await userEvent.click(
      within(own).getByRole("button", { name: m.circle_chat_stream_edit_cancel() }),
    );

    await hoverActions(other);
    await userEvent.click(within(other).getByRole("button", { name: m.common_actions_reply() }));
    await waitFor(() => expect(other.hasAttribute("data-reply-target")).toBe(true));

    await hoverActions(own);
    await userEvent.click(within(own).getByRole("button", { name: m.common_a11y_more_options() }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.common_actions_reply(),
      }),
    );
    await waitFor(() => expect(own.hasAttribute("data-reply-target")).toBe(true));
  };
</script>

<Story name="Loading" args={{ state: "loading" }} />

<Story name="Error" args={{ state: "error" }} />

<Story name="Empty" args={{ state: "empty" }} />

<Story name="Populated, dark" args={{ theme: "dark" }} play={showsThread} />

<Story name="Message actions" args={{ theme: "dark" }} play={messageActions} />

<Story name="Message actions, light" args={{ theme: "light" }} play={messageActions} />

<Story name="Populated, light" args={{ theme: "light" }} />

<Story
  name="Inline reply jumps to the original"
  args={{ theme: "dark" }}
  play={jumpsToTheOriginal}
/>

<Story name="Opens at the unread divider" args={{ theme: "dark", rows: "long", unreadCount: 3 }} />

<Story
  name="Attachments of each kind"
  args={{ theme: "dark", rows: "attachments" }}
  play={keepsLegacyImagesInline}
/>

<Story name="Call rows, dark" args={{ theme: "dark", rows: "calls" }} play={showsCalls} />

<Story name="Call rows, light" args={{ theme: "light", rows: "calls" }} />

<Story name="App answers, dark" args={{ theme: "dark", rows: "apps" }} play={showsAppAnswers} />

<Story name="App answers, light" args={{ theme: "light", rows: "apps" }} />

<Story name="App answers, loading" args={{ theme: "dark", rows: "apps", state: "loading" }} />

<Story name="App answers, error" args={{ theme: "dark", rows: "apps", state: "error" }} />

<Story name="App answers, empty" args={{ theme: "dark", rows: "apps", state: "empty" }} />

<Story name="App answers, phone" args={{ theme: "dark", rows: "apps" }} globals={PHONE} />

<Story
  name="App answers, another member's command is thinking, dark"
  exportName="AppAnswersAnotherMembersCommandIsThinkingDark"
  args={{ theme: "dark", rows: "apps", appRuns: "partner" }}
  play={showsPartnerThinking}
/>

<Story
  name="App answers, another member's command is thinking, light"
  exportName="AppAnswersAnotherMembersCommandIsThinkingLight"
  args={{ theme: "light", rows: "apps", appRuns: "partner" }}
/>

<Story name="Long history" args={{ theme: "dark", rows: "long" }} />

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, long history" args={{ theme: "dark", rows: "long" }} globals={PHONE} />

<Story name="Phone, call rows" args={{ theme: "dark", rows: "calls" }} globals={PHONE} />
