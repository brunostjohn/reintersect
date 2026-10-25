<script lang="ts">
  import { nativeTheme } from "@todesktop/client-core";
  import { userPrefersMode } from "mode-watcher";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { DASHBOARD_URL } from "$lib/constants";
  import { initDesktopApplicationMenu } from "$lib/desktopApplicationMenu";
  import { initDesktopContextMenu } from "$lib/desktopContextMenu";
  import { guardUnclaimedDrop } from "$lib/dnd/dropRule";
  import { useIsDesktop } from "$lib/hooks";
  import { getUrl } from "$lib/utils";

  interface Props {
    unload: () => void;
  }

  const { unload }: Props = $props();

  const isDesktop = useIsDesktop();
  if (isDesktop.current) {
    document.body.classList.add("re-in-desktop-env");
  }

  // macOS vibrancy and the Windows titlebar overlay follow Electron's nativeTheme rather
  // than the web view, so an in-app theme override has to be pushed down to the shell or
  // a light UI ends up framed in dark chrome.
  $effect(() => {
    if (!isDesktop.current) return;

    void nativeTheme.setThemeSource(userPrefersMode.current);
  });

  onMount(() => {
    const destroyContextMenu = initDesktopContextMenu();
    if (isDesktop.current) void initDesktopApplicationMenu();

    return () => {
      destroyContextMenu?.();
    };
  });

  const isEditableTarget = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest("input, textarea, [contenteditable=''], [contenteditable='true']");

  // Dropping a file outside an editor would otherwise navigate the window to a
  // file:// URL — fatal in the desktop app where there's no browser chrome to
  // recover. Editable targets keep their native drop behavior; ProseMirror
  // handles its own drops before this fires.
  const preventWindowDrop = (event: DragEvent) => {
    if (!isDesktop.current) return;
    if (isEditableTarget(event.target)) return;

    event.preventDefault();
  };

  const refuseWindowDrag = (event: DragEvent) => {
    if (!isDesktop.current || isEditableTarget(event.target)) return;

    guardUnclaimedDrop(event);
  };

  // App-origin links in rendered content (TipTap, notifications) are plain
  // target=_blank anchors. ToDesktop treats them as internal and spawns a child
  // window — turn them into SPA navigation instead. Web behavior is untouched.
  const handleDesktopLinkClick = (event: MouseEvent) => {
    if (
      !isDesktop.current ||
      event.defaultPrevented ||
      event.button !== 0 ||
      !(event.target instanceof Element)
    )
      return;
    if (event.shiftKey || event.altKey) return;

    const anchor = event.target.closest("a[href]");
    const href = anchor?.getAttribute("href");
    const url = getUrl(href, window.location.href);

    if (!url || isEditableTarget(anchor)) return;
    if (url.origin !== window.location.origin && url.origin !== DASHBOARD_URL) return;

    const path = `${url.pathname}${url.search}${url.hash}`;

    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      window.open(new URL(path, window.location.origin), "_blank", "noopener");
      return;
    }

    // Same-page hash navigation should keep its native scroll behavior.
    const { pathname, search } = window.location;
    if (url.hash && url.pathname === pathname && url.search === search) return;

    event.preventDefault();
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    void goto(path);
  };
</script>

<svelte:window
  onbeforeunload={unload}
  ondragover={refuseWindowDrag}
  ondrop={preventWindowDrop}
  onclick={handleDesktopLinkClick}
/>
