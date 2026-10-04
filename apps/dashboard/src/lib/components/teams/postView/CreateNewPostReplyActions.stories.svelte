<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CreateNewPostReplyActions from "./CreateNewPostReplyActions.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply actions",
    component: CreateNewPostReplyActions,
    parameters: { layout: "centered" },
  });

  const hoverInternalFor =
    (cue: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.hover(within(canvasElement).getByRole("button", { name: "Internal" }));
      await within(document.body).findByText(cue, undefined, { timeout: 3000 });
    };
</script>

<script lang="ts">
  import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import type { ConnectComposerLock } from "$lib/components/connect/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  setIsPhoneContext();
  const noop = () => {};

  const ROCICORP: ConnectPeerIdentity = {
    id: "peer-rocicorp-slack",
    kind: "slack",
    role: "peer",
    status: "active",
    displayName: "Rocicorp",
    avatarUrl: null,
    organizationId: null,
  };
</script>

{#snippet frame(
  options: {
    width: string;
    readyToSend: boolean;
    canResolve?: boolean;
    resolveDisabled?: boolean;
    resolveOnSend?: boolean;
    expanded?: boolean;
    counterpart?: ConnectPeerIdentity;
    internal?: boolean;
    internalLock?: ConnectComposerLock;
    agentAnswered?: boolean;
    clip?: boolean;
  },
)}
  <WorkspaceEmojiPickerPlayground>
    <Tooltip.Provider>
      <div
        class={[
          "@container rounded-3xl border border-border/70 bg-muted/30 p-3",
          options.width,
          options.clip && "overflow-hidden",
        ]}
      >
        <CreateNewPostReplyActions
          onSend={noop}
          onAttachFile={noop}
          onInsertEmoji={noop}
          teamId="team-story-design"
          readyToSend={options.readyToSend}
          sendsOnEnter={false}
          canResolve={options.canResolve}
          resolveDisabled={options.resolveDisabled}
          resolveOnSend={options.resolveOnSend}
          resolveLocked={options.internalLock !== undefined}
          expanded={options.expanded ?? true}
          canMarkInternal={options.counterpart !== undefined}
          internal={options.internal}
          internalLock={options.internalLock}
          agentAnswered={options.agentAnswered}
          counterpart={options.counterpart}
        />
      </div>
    </Tooltip.Provider>
  </WorkspaceEmojiPickerPlayground>
{/snippet}

<Story asChild name="Compact mobile">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    expanded: false,
  })}
</Story>

<Story asChild name="Expanded mobile">
  {@render frame({ width: "w-[320px]", readyToSend: true, canResolve: true, expanded: true })}
</Story>

<Story asChild name="Empty and disabled">
  {@render frame({ width: "w-[390px]", readyToSend: false })}
</Story>

<Story asChild name="Ready to send">
  {@render frame({ width: "w-[390px]", readyToSend: true })}
</Story>

<Story asChild name="Can resolve">
  {@render frame({ width: "w-[390px]", readyToSend: true, canResolve: true })}
</Story>

<Story asChild name="Decision loading">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    resolveDisabled: true,
  })}
</Story>

<Story asChild name="Selected decision loading">
  {@render frame({
    width: "w-[390px]",
    readyToSend: false,
    canResolve: true,
    resolveDisabled: true,
    resolveOnSend: true,
  })}
</Story>

<Story asChild name="Mobile resolve selected">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    resolveOnSend: true,
  })}
</Story>

<Story asChild name="Narrow mobile resolve selected">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    resolveOnSend: true,
  })}
</Story>

<Story asChild name="Desktop resolve selected">
  {@render frame({
    width: "w-[720px]",
    readyToSend: true,
    canResolve: true,
    resolveOnSend: true,
  })}
</Story>

<Story asChild name="Connected circle">
  {@render frame({ width: "w-[390px]", readyToSend: true, canResolve: true, counterpart: ROCICORP })}
</Story>

<Story
  asChild
  name="Connected circle audience tooltip inside a clipping composer"
  play={async ({ canvasElement }) => {
  await userEvent.hover(within(canvasElement).getByRole("button", { name: "Internal" }));
  await within(document.body).findByText("Replies here are shared with Rocicorp.", undefined, {
    timeout: 3000,
  });
}}
>
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    clip: true,
  })}
</Story>

<Story asChild name="Connected circle internal reply">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internal: true,
  })}
</Story>

<Story asChild name="Connected circle resolve selected">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    resolveOnSend: true,
  })}
</Story>

<Story asChild name="Connected circle reply under an internal note">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internalLock: "internal",
  })}
</Story>

<Story asChild name="Connected circle reply under a Reintersect reply">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internalLock: "agent",
  })}
</Story>

<Story
  asChild
  name="Connected circle reply that mentions Reintersect"
  play={hoverInternalFor(m.connect_composer_mention_locked())}
>
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internalLock: "mention",
  })}
</Story>

<Story asChild name="Connected circle narrow mobile reply that mentions Reintersect">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internalLock: "mention",
  })}
</Story>

<Story
  asChild
  name="Connected circle thread the agent answered"
  play={hoverInternalFor(m.connect_composer_agent_thread_internal({ noun: "agent" }))}
>
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internal: true,
    agentAnswered: true,
  })}
</Story>

<Story
  asChild
  name="Connected circle thread the agent answered, switched off"
  play={hoverInternalFor(
    m.connect_composer_agent_thread_shared({ workspace: "Rocicorp", noun: "agent" }),
  )}
>
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    agentAnswered: true,
  })}
</Story>

<Story asChild name="Connected circle conversation that is not shared">
  {@render frame({ width: "w-[390px]", readyToSend: true, canResolve: true })}
</Story>

<Story asChild name="Connected circle narrow mobile shared">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
  })}
</Story>

<Story asChild name="Connected circle narrow mobile internal reply">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internal: true,
  })}
</Story>

<Story asChild name="Connected circle narrow mobile thread the agent answered">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internal: true,
    agentAnswered: true,
  })}
</Story>

<Story asChild name="Connected circle narrow mobile resolve selected">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    resolveOnSend: true,
  })}
</Story>

<Story asChild name="Connected circle narrow mobile reply under an internal note">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internalLock: "internal",
  })}
</Story>

<Story asChild name="Connected circle desktop">
  {@render frame({ width: "w-[720px]", readyToSend: true, canResolve: true, counterpart: ROCICORP })}
</Story>

<Story asChild name="Connected circle desktop internal reply">
  {@render frame({
    width: "w-[720px]",
    readyToSend: true,
    canResolve: true,
    counterpart: ROCICORP,
    internal: true,
  })}
</Story>
