<script lang="ts">
  import { Result } from "@effect-atom/atom";
  import { numberAtom } from "#lib/__test__/runtime/defs.js";
  import { useAtomValue } from "#lib/hooks/index.js";

  const value = useAtomValue(numberAtom, () => Result.getOrThrow);
</script>

<div data-testid="value">{value.current}</div>
