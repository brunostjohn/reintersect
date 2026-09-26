export const referenceUiStub = async (phone: () => boolean) => {
  const { default: Primitive } = await import(
    "#svelte/nodes/externalReference/Primitive.test.svelte"
  );
  const { default: FacehashAvatar } = await import(
    "#svelte/nodes/externalReference/FacehashAvatarStub.test.svelte"
  );
  const { default: PresenceRoot } = await import(
    "#svelte/nodes/externalReference/PresenceRoot.test.svelte"
  );
  const { default: PresenceContent } = await import(
    "#svelte/nodes/externalReference/PresenceContent.test.svelte"
  );

  return {
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    FacehashAvatar,
    Popover: { Root: PresenceRoot, Trigger: Primitive, Content: PresenceContent },
    Drawer: { Root: PresenceRoot, Trigger: Primitive, Content: PresenceContent, Title: Primitive },
    mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
    useIsPhone: () => ({ current: phone() }),
    useTimestamp: () => ({ time: "2h ago" }),
    Skeleton: Primitive,
  };
};
