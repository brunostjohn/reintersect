import { vi } from "vitest";

const overlayParts = vi.hoisted(() => async () => {
  const [{ default: Part }, { default: Content }, { default: Root }] = await Promise.all([
    import("#svelte/nodes/externalReference/Primitive.test.svelte"),
    import("#svelte/nodes/externalReference/PresenceContent.test.svelte"),
    import("./OverlayRootStub.test.svelte"),
  ]);

  return { Content, Part, Root };
});

vi.mock("@reintersect/ui/components/Drawer", async () => {
  const { Content, Part, Root } = await overlayParts();

  return {
    Close: Part,
    Content,
    Description: Part,
    Footer: Part,
    Header: Part,
    NestedRoot: Root,
    Overlay: Part,
    Portal: Part,
    Root,
    Title: Part,
    Trigger: Part,
  };
});

vi.mock("@reintersect/ui/components/DropdownContextMenu", async () => {
  const { Content, Part, Root } = await overlayParts();

  return {
    Area: Part,
    Button: Part,
    CheckboxItem: Part,
    Content,
    ContextOnly: Part,
    ContextRoot: Root,
    Group: Part,
    GroupHeading: Part,
    Item: Part,
    RadioGroup: Part,
    RadioItem: Part,
    Root,
    Separator: Part,
    Shortcut: Part,
    Sub: Part,
    SubContent: Content,
    SubTrigger: Part,
    useContextMenuInvocation: vi.fn(),
  };
});
