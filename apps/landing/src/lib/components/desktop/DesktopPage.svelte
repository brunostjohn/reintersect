<script lang="ts">
  import { browser } from "$app/environment";
  import { captureCtaClicked } from "$lib/analytics/landing-events";
  import HomeFooter from "$lib/components/homepage/HomeFooter.svelte";
  import HomeHeader from "$lib/components/homepage/HomeHeader.svelte";
  import SkipLink from "$lib/components/SkipLink.svelte";
  import { DESKTOP_COPY, DESKTOP_DOWNLOAD_HREF } from "$lib/copy/desktop";
  import { SIGN_IN_HREF } from "$lib/links";
  import { isMacPlatform, MAC_ATTRIBUTE, MAC_PLATFORM_PROBE } from "./platform";
  import "$lib/components/cta/cta.css";
  import "$lib/components/homepage/surface.css";
  import "./desktop.css";

  if (browser) document.documentElement.toggleAttribute(MAC_ATTRIBUTE, isMacPlatform(navigator));

  const recordDownload = () => {
    captureCtaClicked({ surface: "desktop", destination: "download" });
  };

  const recordBrowser = () => {
    captureCtaClicked({ surface: "desktop", destination: "signin" });
  };
</script>

<svelte:head> {@html MAC_PLATFORM_PROBE} </svelte:head>

<div class="homepage-surface">
  <SkipLink />
  <HomeHeader surface="nav" />
  <main id="main" class="desktop">
    <div class="desktop-intro">
      <enhanced:img
        class="desktop-icon"
        src="$lib/assets/reintersect-mac.png?w=128;256;384"
        sizes="128px"
        alt=""
      />
      <h1>{DESKTOP_COPY.heading}</h1>
      <p class="desktop-lead">{DESKTOP_COPY.lead}</p>
      <div class="desktop-get">
        <div class="desktop-get-mac">
          <a
            href={DESKTOP_DOWNLOAD_HREF}
            class="cta-button"
            data-tone="primary"
            onclick={recordDownload}
            >{DESKTOP_COPY.download}</a
          >
          <p class="desktop-note">{DESKTOP_COPY.macNote}</p>
        </div>
        <div class="desktop-get-other">
          <p class="desktop-other-line">{DESKTOP_COPY.otherLine}</p>
          <a href={SIGN_IN_HREF} class="cta-link" onclick={recordBrowser}
            >{DESKTOP_COPY.otherLink}</a
          >
        </div>
      </div>
    </div>
    <ul class="desktop-facts">
      {#each DESKTOP_COPY.facts as fact (fact.id)}
        <li class="desktop-fact">
          <p class="desktop-fact-title">{fact.title}</p>
          <p class="desktop-fact-body">{fact.body}</p>
        </li>
      {/each}
    </ul>
  </main>
  <HomeFooter suspended={false} />
</div>
