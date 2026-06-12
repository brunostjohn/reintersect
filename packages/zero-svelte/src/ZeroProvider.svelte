<script
  lang="ts"
  generics="S extends Schema & { readonly enableLegacyQueries: false; readonly enableLegacyMutators: false; } = DefaultSchema, MD extends CustomMutatorDefs | undefined = undefined, C extends { readonly memberId: string; readonly orgId: string; readonly userId: string } = { readonly memberId: string; readonly orgId: string; readonly userId: string; }"
>
  import type {
    CustomMutatorDefs,
    DefaultSchema,
    Schema,
    ZeroOptions,
  } from "@reintersect/database/zero";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "./context";
  import { Z } from "./Z.svelte";

  type Props = {
    init?: (zero: Z<S, MD, C>) => void;
    children?: import("svelte").Snippet;
    options: ZeroOptions<S, MD, C>;
  };

  const { init = () => {}, children, options }: Props = $props();

  // If Zero is not passed in, we construct it. (SSR must be disabled, for now.)
  // Zero doesn't really work SSR today so this is usually the right thing.
  // When we support Zero SSR this will either become a breaking change or
  // more likely server support will be opt-in with a new prop on this
  // component.

  const z: Z<S, MD, C> = new Z(() => options as ZeroOptions<S, MD, C>);

  setContext(ZERO_CONTEXT_KEY, z);

  // Cleanup the Zero instance when this component is destroyed.
</script>

{@render children?.()}
