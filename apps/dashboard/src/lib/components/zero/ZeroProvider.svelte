<script module lang="ts">
  import type {
    CustomMutatorDefs,
    DefaultContext,
    DefaultSchema,
    Schema,
    ZeroOptions,
  } from "@rocicorp/zero";
  import { getContext, setContext } from "svelte";
  import { Z } from "./Z.svelte";
  import { watch } from "runed";

  const ZERO_CONTEXT_KEY = Symbol.for("zero-provider");

  export function useZero<
    S extends Schema = DefaultSchema,
    MD extends CustomMutatorDefs | undefined = undefined,
    C = DefaultContext,
  >(): Z<S, MD, C> {
    const zero = getContext(ZERO_CONTEXT_KEY);
    if (zero === undefined) {
      throw new Error("useZero must be used within a ZeroProvider");
    }
    return zero as Z<S, MD, C>;
  }
</script>

<script
  lang="ts"
  generics="S extends Schema = DefaultSchema, MD extends CustomMutatorDefs | undefined = undefined, C = DefaultContext"
>
  type Props = {
    init?: (zero: Z<S, MD, C>) => void;
    children?: import("svelte").Snippet;
    options: ZeroOptions<S, MD, C> | { zero: Z<S, MD, C> };
  };

  let { init = () => {}, children, options }: Props = $props();

  // If Zero is not passed in, we construct it. (SSR must be disabled, for now.)
  // Zero doesn't really work SSR today so this is usually the right thing.
  // When we support Zero SSR this will either become a breaking change or
  // more likely server support will be opt-in with a new prop on this
  // component.

  let z: Z<S, MD, C>;

  if ("zero" in options) {
    z = options.zero as Z<S, MD, C>;
  } else {
    z = new Z(() => options as ZeroOptions<S, MD, C>);
    init?.(z);
  }

  watch.pre(
    () => options,
    () => {
      z.build(options as ZeroOptions<S, MD, C>);

      return () => z.close();
    }
  );

  setContext(ZERO_CONTEXT_KEY, z);

  // Cleanup the Zero instance when this component is destroyed.
</script>

{@render children?.()}
