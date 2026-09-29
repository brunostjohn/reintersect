import { captureException } from "@sentry/svelte";
import { goto } from "$app/navigation";

const isPlainLeftClick = (event: MouseEvent) =>
  event.button === 0 && !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);

export const citationNavigation =
  (href: string | undefined, onNavigate: () => void) => (event: MouseEvent) => {
    if (href === undefined || !isPlainLeftClick(event)) return;

    event.preventDefault();
    void goto(href).then(onNavigate).catch(captureException);
  };
