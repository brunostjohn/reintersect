<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import "./navigation.css";

  interface Props {
    earlyAccessHref: string;
  }

  const { earlyAccessHref }: Props = $props();
</script>

<header class="homepage-nav">
  <a href="/" class="homepage-brand" aria-label="Reintersect home"><LogoWithText /></a>
  <nav aria-label="Main navigation">
    <a href={earlyAccessHref}
      >Get early access <Icon id="arrow-up-right" size={18} aria-hidden="true" /></a
    >
  </nav>
</header>
