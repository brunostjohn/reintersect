<script lang="ts">
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import { DESKTOP_COPY } from "$lib/copy/desktop";
  import "./og-card.css";
  import "./og-desktop.css";
</script>

<section class="og-card og-desktop">
  <div class="og-brand"><LogoWithText /></div>
  <div class="og-desktop-lockup">
    <enhanced:img
      src="$lib/assets/reintersect-mac.png?w=232;464"
      sizes="232px"
      alt=""
      width="232"
      height="232"
    />
    <h1 class="og-desktop-heading">{DESKTOP_COPY.heading}</h1>
  </div>
</section>
