<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CreateNewPostReplyStoryHost from "./CreateNewPostReplyStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply composer in a connected circle",
    component: CreateNewPostReplyStoryHost,
    args: { state: "populated", connectedThread: "agentAnswered" },
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const STARTS_INTERNAL = m.connect_composer_agent_thread_internal({ noun: "agent" });
  const SHARED_WITHOUT_AGENT = m.connect_composer_agent_thread_shared({
    workspace: "Rocicorp",
    noun: "agent",
  });
  const MENTION_LOCKED = m.connect_composer_mention_locked();
  const MENTION_DRAFT = { connectedThread: "peopleOnly", draft: "reintersectMention" } as const;

  const internalToggle = (canvasElement: HTMLElement) =>
    within(canvasElement).getByRole("button", { name: m.connect_composer_internal_toggle() });

  const expectInternal = async (canvasElement: HTMLElement, pressed: "true" | "false") => {
    await waitFor(async () => {
      await expect(internalToggle(canvasElement)).toHaveAttribute("aria-pressed", pressed);
    });
  };

  const startsInternal = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectInternal(canvasElement, "true");
    await userEvent.hover(internalToggle(canvasElement));
    await within(document.body).findByText(STARTS_INTERNAL, undefined, { timeout: 3000 });
  };

  const switchedOff = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectInternal(canvasElement, "true");
    await userEvent.click(internalToggle(canvasElement));
    await expectInternal(canvasElement, "false");
    await userEvent.hover(internalToggle(canvasElement));
    await within(document.body).findByText(SHARED_WITHOUT_AGENT, undefined, { timeout: 3000 });
  };

  const startsShared = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectInternal(canvasElement, "false");
  };

  const mentionLocksInternal = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectInternal(canvasElement, "true");
    await expect(internalToggle(canvasElement)).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(internalToggle(canvasElement));
    await within(document.body).findByText(MENTION_LOCKED, undefined, { timeout: 3000 });
  };
</script>

<Story name="Thread the agent answered starts internal" play={startsInternal} />
<Story name="Thread the agent answered, switched off" play={switchedOff} />
<Story
  name="Thread the agent answered (phone)"
  globals={PHONE}
  play={({ canvasElement }) => expectInternal(canvasElement, "true")}
/>
<Story
  name="Thread only people answered stays shared"
  args={{ connectedThread: "peopleOnly" }}
  play={startsShared}
/>
<Story
  name="Thread loading stays shared"
  args={{ connectedThread: "loading" }}
  play={startsShared}
/>
<Story
  name="Thread failed to load stays shared"
  args={{ connectedThread: "error" }}
  play={startsShared}
/>
<Story
  name="Reply that mentions Reintersect stays internal"
  args={MENTION_DRAFT}
  play={mentionLocksInternal}
/>
<Story
  name="Reply that mentions Reintersect stays internal (phone)"
  args={MENTION_DRAFT}
  globals={PHONE}
  play={({ canvasElement }) => expectInternal(canvasElement, "true")}
/>
