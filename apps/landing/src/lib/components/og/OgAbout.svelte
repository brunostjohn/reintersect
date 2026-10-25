<script lang="ts">
  import AboutPortrait from "$lib/components/about/AboutPortrait.svelte";
  import { ABOUT_PORTRAITS } from "$lib/components/about/portraits";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import { ABOUT_COPY } from "$lib/copy/about";
  import "$lib/components/about/about.css";
  import "./og-card.css";
  import "./og-about.css";
</script>

<section class="og-card og-about">
  <div class="og-brand"><LogoWithText /></div>
  <p class="og-about-place">{ABOUT_COPY.place}</p>
  <ul class="og-about-team">
    {#each ABOUT_COPY.people as person (person.id)}
      <li>
        <AboutPortrait {...ABOUT_PORTRAITS[person.id]} />
        <p class="og-about-name">{person.name}</p>
        <p class="og-about-role">{person.role}</p>
      </li>
    {/each}
  </ul>
</section>
