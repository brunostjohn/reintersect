<script lang="ts">
  import CloseSection from "$lib/components/after/CloseSection.svelte";
  import PrimaryCta from "$lib/components/cta/PrimaryCta.svelte";
  import TalkCta from "$lib/components/cta/TalkCta.svelte";
  import HomeFooter from "$lib/components/homepage/HomeFooter.svelte";
  import HomeHeader from "$lib/components/homepage/HomeHeader.svelte";
  import SkipLink from "$lib/components/SkipLink.svelte";
  import { ABOUT_COPY } from "$lib/copy/about";
  import AboutPortrait from "./AboutPortrait.svelte";
  import { ABOUT_PORTRAITS, BACKER_PORTRAITS } from "./portraits";
  import "$lib/components/cta/cta.css";
  import "$lib/components/homepage/surface.css";
  import "./about.css";
</script>

<div class="homepage-surface">
  <SkipLink />
  <HomeHeader surface="nav" />
  <main id="main">
    <div class="about">
      <div class="about-intro">
        <h1>{ABOUT_COPY.heading}</h1>
        {#each ABOUT_COPY.mission as paragraph (paragraph)}
          <p>{paragraph}</p>
        {/each}
      </div>
      <section id="team" class="about-section" aria-labelledby="about-team-title">
        <h2 id="about-team-title">{ABOUT_COPY.teamHeading}</h2>
        <ul class="about-people">
          {#each ABOUT_COPY.people as person (person.id)}
            <li class="about-person">
              <AboutPortrait {...ABOUT_PORTRAITS[person.id]} />
              <div class="about-person-copy">
                <p class="about-person-name">{person.name}</p>
                <p class="about-person-role">{person.role}</p>
                <p class="about-person-line">{person.line}</p>
              </div>
            </li>
          {/each}
        </ul>
      </section>
      <section id="backers" class="about-section" aria-labelledby="about-backers-title">
        <h2 id="about-backers-title">{ABOUT_COPY.backersHeading}</h2>
        <ul class="about-people">
          {#each ABOUT_COPY.backerPeople as backer (backer.id)}
            <li class="about-person">
              <AboutPortrait {...BACKER_PORTRAITS[backer.id]} />
              <div class="about-person-copy">
                <p class="about-person-name">{backer.name}</p>
                <p class="about-person-line">{backer.line}</p>
              </div>
            </li>
          {/each}
        </ul>
      </section>
      <div class="about-coda">
        <p>{ABOUT_COPY.place}</p>
        <p>
          {#each ABOUT_COPY.contact as segment, index (index)}
            {#if typeof segment === "string"}
              {segment}
            {:else if segment.target === "email"}
              <a href={`mailto:${segment.text}`} class="cta-link">{segment.text}</a>
            {:else if segment.target === "talk"}
              <TalkCta surface="about" variant="link" label={segment.text} />
            {:else}
              <PrimaryCta surface="about" variant="link" label={segment.text} />
            {/if}
          {/each}
        </p>
      </div>
    </div>

    <CloseSection surface="about" />
  </main>
  <HomeFooter suspended={false} />
</div>
