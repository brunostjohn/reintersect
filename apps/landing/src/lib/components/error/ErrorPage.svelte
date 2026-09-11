<script lang="ts">
  import type { ErrorAction } from "./types";
  import { onMount } from "svelte";
  import HomeFooter from "$lib/components/homepage/HomeFooter.svelte";
  import HomeHeader from "$lib/components/homepage/HomeHeader.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { EARLY_ACCESS_HREF } from "$lib/earlyAccess";
  import { FAILED_COPY, MISSING_COPY } from "./copy";
  import ErrorMark from "./ErrorMark.svelte";
  import { captureErrorViewed } from "./error-analytics";
  import "$lib/components/homepage/surface.css";
  import "./error-page.css";

  interface Props {
    status: number;
    href: string;
  }

  const { status, href }: Props = $props();

  let assembled = $state(false);
  const missing = $derived(status === 404);
  const copy = $derived(missing ? MISSING_COPY : FAILED_COPY);
  const actions = $derived<ErrorAction[]>(
    missing
      ? [
          {
            id: "home",
            href: "/",
            label: "Go to the homepage",
            primary: true,
            home: true,
            reload: false,
          },
          {
            id: "access",
            href: EARLY_ACCESS_HREF,
            label: "Get early access",
            primary: false,
            home: false,
            reload: false,
          },
        ]
      : [
          { id: "retry", href, label: "Try again", primary: true, home: false, reload: true },
          {
            id: "home",
            href: "/",
            label: "Go to the homepage",
            primary: false,
            home: true,
            reload: false,
          },
        ],
  );

  const assemble = () => {
    assembled = true;
  };

  onMount(() => {
    captureErrorViewed({ status });
  });
</script>

<div class="homepage-surface error-surface">
  <HomeHeader earlyAccessHref={EARLY_ACCESS_HREF} />
  <main class="error-main" aria-labelledby="error-title">
    <div class="error-page">
      <ErrorMark {assembled} />
      <div class="error-copy">
        <h1 id="error-title">{copy.headline}</h1>
        <p class="error-detail">{copy.paragraph}</p>
        <div class="error-actions">
          {#each actions as action (action.id)}
            <a
              href={action.href}
              class={action.primary ? "error-primary" : "error-secondary"}
              data-sveltekit-reload={action.reload ? "" : undefined}
              onpointerenter={action.home ? assemble : undefined}
              onfocus={action.home ? assemble : undefined}
            >
              {action.label}
              {#if !action.primary}
                <Icon id="arrow-up-right" size={14} aria-hidden="true" />
              {/if}
            </a>
          {/each}
        </div>
        <p class="error-status">Error {status}</p>
      </div>
    </div>
  </main>
  <HomeFooter suspended={false} />
</div>
