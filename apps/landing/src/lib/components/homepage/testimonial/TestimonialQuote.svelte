<script lang="ts">
  interface Props {
    payoff?: HTMLElement;
  }

  let { payoff = $bindable() }: Props = $props();
</script>

<blockquote class="proof-quote">
  <p>
    “We recently grew our team from 3 to 7. I used to spend half my day making sure everyone was on
    the same page.
  </p>
  <p>
    Once we moved to Reintersect,
    <strong class="proof-payoff" bind:this={payoff}>I got my full days back.</strong>”
  </p>
</blockquote>
