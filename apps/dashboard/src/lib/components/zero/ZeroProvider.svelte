<script module lang="ts">
  import type { CustomMutatorDefs, Schema, ZeroOptions } from "@rocicorp/zero";
  import { getContext, setContext } from "svelte";
  import { Z } from "./Z.svelte";
  import { watch } from "runed";
  import { zero } from "effect/Duration";

  const ZERO_CONTEXT_KEY = Symbol.for("zero-provider");

  export function useZero<
    S extends Schema,
    MD extends CustomMutatorDefs | undefined = undefined,
  >(): Z<S, MD> {
    const zero = getContext(ZERO_CONTEXT_KEY);
    if (zero === undefined) {
      throw new Error("useZero must be used within a ZeroProvider");
    }
    return zero as Z<S, MD>;
  }
</script>

<script lang="ts" generics="S extends Schema, MD extends CustomMutatorDefs | undefined = undefined">
  type Props = {
    init?: (zero: Z<S, MD>) => void;
    children?: import("svelte").Snippet;
    options: ZeroOptions<S, MD> | { zero: Z<S, MD> };
  };

  let { init = () => {}, children, options }: Props = $props();

  // If Zero is not passed in, we construct it. (SSR must be disabled, for now.)
  // Zero doesn't really work SSR today so this is usually the right thing.
  // When we support Zero SSR this will either become a breaking change or
  // more likely server support will be opt-in with a new prop on this
  // component.

  let z: Z<S, MD>;

  if ("zero" in options) {
    z = options.zero as Z<S, MD>;
  } else {
    z = new Z(() => options as ZeroOptions<S, MD>);
    init?.(z);
  }

  watch.pre(
    () => options,
    () => {
      z.build(options as ZeroOptions<S, MD>);

      return () => z.close();
    }
  );

  setContext(ZERO_CONTEXT_KEY, z);

  // Cleanup the Zero instance when this component is destroyed.
</script>

{@render children?.()}
