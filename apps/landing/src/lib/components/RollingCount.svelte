<script lang="ts">
  interface Props {
    value: number;
  }

  const { value }: Props = $props();

  const STRIP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  const columns = $derived.by(() => {
    const digits = Array.from(String(Math.max(0, Math.trunc(value))), Number);

    return digits.map((digit, index) => ({ place: digits.length - 1 - index, digit }));
  });
</script>

<span class="rolling-count">
  <span class="sr-only">{value}</span>
  <span class="rolling-digits" aria-hidden="true">
    {#each columns as column (column.place)}
      <span class="rolling-digit" style:--digit={column.digit} style:--place={column.place}>
        <span class="rolling-strip">
          {#each STRIP as digit (digit)}
            <span>{digit}</span>
          {/each}
        </span>
      </span>
    {/each}
  </span>
</span>

<style>
  .rolling-count {
    font-variant-numeric: tabular-nums;
  }
  .rolling-digits {
    display: inline-flex;
    vertical-align: bottom;
  }
  .rolling-digit {
    display: block;
    height: 1.25rem;
    overflow: clip;
  }
  .rolling-strip {
    display: flex;
    flex-direction: column;
    transform: translateY(calc(var(--digit) * -1.25rem));
    transition: transform 720ms cubic-bezier(0.16, 1, 0.3, 1);
    transition-delay: calc(var(--place) * 45ms);
  }
  .rolling-strip > span {
    display: block;
    height: 1.25rem;
  }
  @supports (height: 1lh) {
    .rolling-digit,
    .rolling-strip > span {
      height: 1lh;
    }
    .rolling-strip {
      transform: translateY(calc(var(--digit) * -1lh));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rolling-strip {
      transition: none;
    }
  }
</style>
