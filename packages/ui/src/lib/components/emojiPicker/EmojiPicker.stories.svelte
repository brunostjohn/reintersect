<script lang="ts" module>
  import type {
    CustomEmojiPickerItem,
    CustomEmojiPickerProps,
    CustomEmojiPickerSection,
    CustomEmojiPickerSectionIcon,
    CustomEmojiPickerSectionSource,
  } from "#lib/components/emojiPicker/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { toast } from "svelte-sonner";
  import EmojiPicker from "#lib/components/emojiPicker/EmojiPicker.svelte";
  import { Button, Popover, Toaster, Tooltip } from "#lib/components/ui/index.js";

  const { Story } = defineMeta({
    title: "EmojiPicker",
    component: EmojiPicker,
    tags: ["autodocs"],
  });

  interface SwatchOptions {
    readonly name: string;
    readonly shape: "circle" | "square";
    readonly fill: string;
    readonly aliases?: ReadonlyArray<string>;
  }

  const swatch = (shape: SwatchOptions["shape"], fill: string) =>
    `data:image/svg+xml,${encodeURIComponent(
      shape === "circle"
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="${fill}"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="6" fill="${fill}"/></svg>`,
    )}`;

  const item = ({ name, shape, fill, aliases = [] }: SwatchOptions): CustomEmojiPickerItem => ({
    id: `emoji_${name}`,
    name,
    aliases,
    src: swatch(shape, fill),
    animated: false,
  });

  const WORKSPACE_ICON: CustomEmojiPickerSectionIcon = {
    kind: "avatar",
    id: "org_reintersect",
    name: "Reintersect",
  };

  const WORKSPACE_LOGO_ICON: CustomEmojiPickerSectionIcon = {
    ...WORKSPACE_ICON,
    src: swatch("square", "#18181b"),
  };

  const describeSource = (source: CustomEmojiPickerSectionSource) =>
    source.kind === "workspace" ? "Add a workspace emoji" : `Add an emoji to ${source.teamId}`;

  const customSections: CustomEmojiPickerSection[] = [
    {
      id: "circle_design",
      label: "Design",
      icon: { kind: "emoji", glyph: "🎨" },
      source: { kind: "circle", teamId: "circle_design" },
      addable: true,
      items: [
        item({ name: "figma", shape: "circle", fill: "#a259ff" }),
        item({ name: "pixel_perfect", shape: "square", fill: "#f97316" }),
        item({ name: "brand_violet", shape: "circle", fill: "#773aed" }),
      ],
    },
    {
      id: "circle_engineering",
      label: "Engineering",
      icon: { kind: "emoji", glyph: "🛠️" },
      source: { kind: "circle", teamId: "circle_engineering" },
      addable: false,
      items: [
        item({ name: "shipit", shape: "square", fill: "#16a34a", aliases: ["sail", "launch"] }),
        item({ name: "lgtm", shape: "circle", fill: "#0ea5e9" }),
        item({ name: "rollback", shape: "square", fill: "#dc2626" }),
      ],
    },
    {
      id: "workspace",
      label: "Reintersect",
      icon: WORKSPACE_LOGO_ICON,
      source: { kind: "workspace" },
      addable: true,
      items: [
        item({ name: "partyparrot", shape: "circle", fill: "#eab308" }),
        item({ name: "reintersect", shape: "square", fill: "#773aed" }),
        item({ name: "coffee", shape: "circle", fill: "#78350f" }),
      ],
    },
  ];

  const customEmoji: CustomEmojiPickerProps = {
    sections: customSections,
    onSelect: (selected) => toast.success(`Selected :${selected.name}:`),
    onAdd: (source) => toast(describeSource(source)),
  };

  const emptyCustomEmoji: CustomEmojiPickerProps = {
    sections: [
      {
        id: "workspace",
        label: "Reintersect",
        icon: WORKSPACE_ICON,
        source: { kind: "workspace" },
        addable: true,
        items: [],
      },
    ],
    onSelect: (selected) => toast.success(`Selected :${selected.name}:`),
    onAdd: (source) => toast(describeSource(source)),
  };
</script>

<script lang="ts">
  let open = $state(true);
</script>

<Story name="Default" asChild>
  <Tooltip.Provider> <EmojiPicker /> </Tooltip.Provider>
</Story>

<Story name="Anchored header" asChild>
  <Tooltip.Provider> <EmojiPicker anchoredHeader /> </Tooltip.Provider>
</Story>

<Story name="In Card" asChild>
  <Tooltip.Provider> <EmojiPicker renderInCard /> </Tooltip.Provider>
</Story>

<Story name="In Popover" asChild>
  <Toaster />
  <Tooltip.Provider delayDuration={700}>
    <Popover.Root bind:open>
      <Popover.Trigger>
        {#snippet child({ props })}
          <Button {...props}>Open</Button>
        {/snippet}
      </Popover.Trigger>
      <Popover.Content class="w-fit p-0" align="start">
        <EmojiPicker
          onSelect={(emoji) => {
            open = false;
            toast.success(`Selected ${emoji.name}, ${emoji.skins[0].native}`);
          }}
        />
      </Popover.Content>
    </Popover.Root>
  </Tooltip.Provider>
</Story>

<Story name="With custom emoji" asChild>
  <Toaster />
  <Tooltip.Provider> <EmojiPicker renderInCard {customEmoji} /> </Tooltip.Provider>
</Story>

<Story name="Custom, none yet" asChild>
  <Toaster />
  <Tooltip.Provider> <EmojiPicker renderInCard customEmoji={emptyCustomEmoji} /> </Tooltip.Provider>
</Story>
