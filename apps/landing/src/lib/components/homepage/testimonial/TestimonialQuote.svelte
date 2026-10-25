<script lang="ts">
  interface Props {
    payoff?: HTMLElement;
  }

  let { payoff = $bindable() }: Props = $props();
</script>

<blockquote class="proof-quote">
  <p>“No one on our team has time to track all our iterations and micro decisions.</p>
  <p>
    Since moving to Reintersect, we noticed our conversations shifted from quick questions and
    repeating stuff to discussing bigger things
    <strong class="proof-payoff" bind:this={payoff}
      >because everyone (even Claude/Codex) was already on the same page.</strong
    >”
  </p>
</blockquote>
