export const referenceUiStub = async (phone: () => boolean) => {
  const { default: Primitive } = await import(
    "#svelte/nodes/externalReference/Primitive.test.svelte"
  );
  const { default: FacehashAvatar } = await import(
    "#svelte/nodes/externalReference/FacehashAvatarStub.test.svelte"
  );

  return {
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    FacehashAvatar,
    Popover: { Root: Primitive, Trigger: Primitive, Content: Primitive },
    Drawer: { Root: Primitive, Trigger: Primitive, Content: Primitive, Title: Primitive },
    mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
    useIsPhone: () => ({ current: phone() }),
    useTimestamp: () => ({ time: "2h ago" }),
    Skeleton: Primitive,
  };
};
