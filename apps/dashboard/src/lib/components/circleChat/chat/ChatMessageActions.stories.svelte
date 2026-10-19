<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ChatMessageActions from "./ChatMessageActions.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";

  const { Story } = defineMeta({ title: "Dashboard/Circle chat/Chat/Copy link feedback" });
  const copied = () => Promise.resolve();
  const copying = () => new Promise<void>(() => undefined);
  const failed = () => Promise.reject(new Error("Clipboard blocked"));
  const press = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: m.common_actions_copy_link() }),
    );
  };
</script>

{#snippet toolbar(copy: () => Promise<void>, open = true)}
  <ChatStoryProvider>
    <Tooltip.Provider>
      <DropdownContextMenu.Root>
        <div class="relative h-20 w-80">
          <ChatMessageActions {open} pinned top={12} onReact={() => undefined} onCopyLink={copy} />
        </div>
      </DropdownContextMenu.Root>
    </Tooltip.Provider>
  </ChatStoryProvider>
{/snippet}

<Story name="Idle" asChild>{@render toolbar(copied)}</Story>
<Story name="Inactive" asChild>{@render toolbar(copied, false)}</Story>
<Story name="Copying" asChild play={press}>{@render toolbar(copying)}</Story>
<Story
  name="Copied"
  asChild
  play={async (context) => {
  await press(context);
  await expect(await within(context.canvasElement).findByText(m.common_status_copied())).toBeInTheDocument();
}}
  >{@render toolbar(copied)}</Story
>
<Story
  name="Failed"
  asChild
  play={async (context) => {
  await press(context);
  await expect(await within(context.canvasElement).findByText(m.common_feedback_copy_failed_try_again())).toBeInTheDocument();
}}
  >{@render toolbar(failed)}</Story
>
