import { vi } from "vitest";

export const blockUiStub = async () => {
  const { referenceUiStub } = await import(
    "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
  );
  const { default: Primitive } = await import(
    "#svelte/nodes/externalReference/Primitive.test.svelte"
  );
  const { default: Root } = await import("#svelte/nodes/referenceBlock/MenuRootStub.test.svelte");
  const { default: Item } = await import("#svelte/nodes/referenceBlock/MenuItemStub.test.svelte");
  const { default: Button } = await import("#svelte/nodes/referenceBlock/ButtonStub.test.svelte");
  const { default: BlobatarAvatar } = await import(
    "#svelte/nodes/mention/BlobatarAvatarStub.test.svelte"
  );

  return {
    ...(await referenceUiStub(() => false)),
    BlobatarAvatar,
    Button,
    copyTextToClipboard: vi.fn(),
    DropdownContextMenu: {
      Root,
      Area: Primitive,
      Button: Primitive,
      Content: Primitive,
      Item,
      Separator: Primitive,
    },
    relativeAge: () => "2h",
    setIsPhoneContext: () => undefined,
    syncShimmerPhase: () => undefined,
  };
};
