<script module lang="ts">
  import { NAV_COPY } from "$lib/copy/site";

  const NAV_LINKS = [
    { href: "/about", label: NAV_COPY.about },
    { href: "/integrations", label: NAV_COPY.integrations },
    { href: "/compare/slack", label: NAV_COPY.compare },
  ] as const;

  const MENU_ID = "homepage-menu";
</script>

<script lang="ts">
  import type { CtaSurface } from "$lib/analytics/landing-events";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { captureCtaClicked } from "$lib/analytics/landing-events";
  import PrimaryCta from "$lib/components/cta/PrimaryCta.svelte";
  import LogoWithText from "$lib/components/LogoWithText.svelte";
  import { APP_ORIGIN, SIGN_IN_HREF } from "$lib/links";
  import { APP_SESSION_PROBE, syncAppSession } from "./app-session";
  import "$lib/components/cta/cta.css";
  import "./navigation.css";

  interface Props {
    surface: CtaSurface;
  }

  const { surface }: Props = $props();

  let scrolled = $state(false);
  let menu = $state<HTMLElement>();

  const closeMenu = () => {
    if (menu?.matches(":popover-open")) menu.hidePopover();
  };

  const recordApp = () => {
    captureCtaClicked({ surface, destination: "app" });
  };

  const recordSignIn = () => {
    captureCtaClicked({ surface, destination: "signin" });
  };

  const signInFromMenu = () => {
    recordSignIn();
    closeMenu();
  };

  onMount(syncAppSession);

  const observeScroll = (sentinel: HTMLElement) => {
    if (window.CSS?.supports("animation-timeline", "scroll()")) return;

    const observer = new IntersectionObserver((entries) => {
      scrolled = entries.every((entry) => !entry.isIntersecting);
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  };
</script>

<svelte:head> {@html APP_SESSION_PROBE} </svelte:head>

<div {@attach observeScroll} class="homepage-nav-sentinel" aria-hidden="true"></div>

<header class="homepage-nav" data-scrolled={scrolled}>
  <div class="homepage-nav-inner">
    <a href="/" class="homepage-brand" aria-label={NAV_COPY.home}><LogoWithText /></a>
    <nav aria-label="Main navigation">
      {#each NAV_LINKS as link (link.href)}
        <a
          href={link.href}
          class="homepage-nav-link"
          aria-current={page.url.pathname === link.href ? "page" : undefined}
          >{link.label}</a
        >
      {/each}
      <span class="homepage-nav-signup">
        <a href={SIGN_IN_HREF} class="homepage-nav-signin" onclick={recordSignIn}
          >{NAV_COPY.signIn}</a
        >
        <PrimaryCta {surface} size="compact" />
      </span>
      <a
        href={APP_ORIGIN}
        class="cta-button homepage-nav-app"
        data-tone="primary"
        data-size="compact"
        onclick={recordApp}
        >{NAV_COPY.app}</a
      >
      <button
        type="button"
        class="homepage-menu-toggle"
        popovertarget={MENU_ID}
        aria-label={NAV_COPY.menu}
      >
        <span class="homepage-menu-glyph" aria-hidden="true"><span></span><span></span></span>
      </button>
    </nav>
  </div>

  <div id={MENU_ID} class="homepage-menu" popover="auto" bind:this={menu}>
    <nav class="homepage-menu-inner" aria-label={NAV_COPY.menu}>
      {#each NAV_LINKS as link (link.href)}
        <a
          href={link.href}
          class="homepage-menu-link"
          aria-current={page.url.pathname === link.href ? "page" : undefined}
          onclick={closeMenu}
          >{link.label}</a
        >
      {/each}
      <a
        href={SIGN_IN_HREF}
        class="homepage-menu-link homepage-menu-signin"
        onclick={signInFromMenu}
        >{NAV_COPY.signIn}</a
      >
    </nav>
  </div>
</header>
