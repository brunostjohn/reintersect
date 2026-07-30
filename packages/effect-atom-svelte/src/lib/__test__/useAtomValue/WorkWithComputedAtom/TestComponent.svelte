<script lang="ts" module>
  import { Atom } from "@effect-atom/atom";

  const baseAtom = Atom.make(10);
  const computedAtom = Atom.make((get) => get(baseAtom) * 2);
</script>

<script lang="ts">
  import { useAtomValue } from "#lib/hooks/index.js";

  const value = useAtomValue(computedAtom);
</script>

<div data-testid="value">{value.current}</div>
