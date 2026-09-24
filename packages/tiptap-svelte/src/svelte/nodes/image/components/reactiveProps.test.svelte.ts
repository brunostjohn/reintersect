export const reactiveProps = <T extends Record<string, unknown>>(initial: T) => {
  const props = $state(initial);

  return props;
};
