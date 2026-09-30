<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CreateNewPostReplyActions from "./CreateNewPostReplyActions.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply actions",
    component: CreateNewPostReplyActions,
    parameters: { layout: "centered" },
  });
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  setIsPhoneContext();
  const noop = () => {};
</script>

{#snippet frame(
  options: {
    width: string;
    readyToSend: boolean;
    canResolve?: boolean;
    resolveDisabled?: boolean;
    resolveOnSend?: boolean;
    expanded?: boolean;
  },
)}
  <WorkspaceEmojiPickerPlayground>
    <div class="@container {options.width} rounded-3xl border border-border/70 bg-muted/30 p-3">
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
        expanded={options.expanded ?? true}
      />
    </div>
  </WorkspaceEmojiPickerPlayground>
{/snippet}

<Story name="Compact mobile">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    expanded: false,
  })}
</Story>

<Story name="Expanded mobile">
  {@render frame({ width: "w-[320px]", readyToSend: true, canResolve: true, expanded: true })}
</Story>

<Story name="Empty and disabled">
  {@render frame({ width: "w-[390px]", readyToSend: false })}
</Story>

<Story name="Ready to send"> {@render frame({ width: "w-[390px]", readyToSend: true })} </Story>

<Story name="Can resolve">
  {@render frame({ width: "w-[390px]", readyToSend: true, canResolve: true })}
</Story>

<Story name="Decision loading">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    resolveDisabled: true,
  })}
</Story>

<Story name="Selected decision loading">
  {@render frame({
    width: "w-[390px]",
    readyToSend: false,
    canResolve: true,
    resolveDisabled: true,
    resolveOnSend: true,
  })}
</Story>

<Story name="Mobile resolve selected">
  {@render frame({
    width: "w-[390px]",
    readyToSend: true,
    canResolve: true,
    resolveOnSend: true,
  })}
</Story>

<Story name="Narrow mobile resolve selected">
  {@render frame({
    width: "w-[320px]",
    readyToSend: true,
    canResolve: true,
    resolveOnSend: true,
  })}
</Story>

<Story name="Desktop resolve selected">
  {@render frame({
    width: "w-[720px]",
    readyToSend: true,
    canResolve: true,
    resolveOnSend: true,
  })}
</Story>
