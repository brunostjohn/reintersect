<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import * as DropdownContextMenu from "./";

  const { Story } = defineMeta({
    title: "DropdownContextMenu",
    component: DropdownContextMenu.Root,
    tags: ["autodocs"],
  });
</script>

<Story name="Default" asChild>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area
      class="flex h-[150px] w-[300px] items-center justify-center rounded-md border border-dashed text-sm"
    >
      Haii
      <DropdownContextMenu.Button />
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content>
      <DropdownContextMenu.Item>Item 1</DropdownContextMenu.Item>
      <DropdownContextMenu.Item>Item 2</DropdownContextMenu.Item>
      <DropdownContextMenu.Item>Item 3</DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</Story>

<Story name="Button only" asChild>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Button />

    <DropdownContextMenu.Content>
      <DropdownContextMenu.Item>Item 1</DropdownContextMenu.Item>
      <DropdownContextMenu.Item>Item 2</DropdownContextMenu.Item>
      <DropdownContextMenu.Item>Item 3</DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</Story>

<Story name="Context only" asChild>
  <DropdownContextMenu.ContextRoot>
    <DropdownContextMenu.Area
      class="flex h-[150px] w-[300px] items-center justify-center rounded-md border border-dashed text-sm"
      shouldOpen={(event) => !(event.target instanceof HTMLImageElement)}
    >
      Right-click me
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content>
      <DropdownContextMenu.Item>Copy text</DropdownContextMenu.Item>
      <DropdownContextMenu.Item destructive>Delete message</DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.ContextRoot>
</Story>
