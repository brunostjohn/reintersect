import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";

// HANDOFF: the browser preview tab is switched off in the desktop app on purpose. A preview framed
// there is unverified (it may not receive the session cookie) and the desktop shell is about to be
// reworked. Once that work lands and a preview has been checked inside the app, drop the
// useIsDesktop condition so this returns true everywhere. This one function gates the Browser menu
// entry, browser tabs synced from the web, Preview card clicks and the ShowPreview auto-open.
export const embeddedPreviewsSupported = () => !useIsDesktop().current;
