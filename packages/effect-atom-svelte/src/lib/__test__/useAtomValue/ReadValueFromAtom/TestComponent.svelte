<script lang="ts" module>
  import { Atom } from "@effect-atom/atom";

  const atom = Atom.make(42);
</script>

<script lang="ts">
  import { useAtomValue } from "#lib/hooks/index.js";

  const value = useAtomValue(atom);
</script>

<div data-testid="value">{value.current}</div>
