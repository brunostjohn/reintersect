<script lang="ts">
  import { useAtomValue } from "$lib/hooks";
  import { Result } from "@effect-atom/atom";
  import { numberAtom } from "./defs";

  const value = useAtomValue(numberAtom, () => Result.getOrThrow);
</script>

<div data-testid="value">{value.current}</div>
