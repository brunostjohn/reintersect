import WebPreview from "#lib/components/ai-elements/web-preview/WebPreview.svelte";
import WebPreviewBody from "#lib/components/ai-elements/web-preview/WebPreviewBody.svelte";
import WebPreviewConsole from "#lib/components/ai-elements/web-preview/WebPreviewConsole.svelte";
import WebPreviewNavigation from "#lib/components/ai-elements/web-preview/WebPreviewNavigation.svelte";
import WebPreviewNavigationButton from "#lib/components/ai-elements/web-preview/WebPreviewNavigationButton.svelte";
import WebPreviewUrl from "#lib/components/ai-elements/web-preview/WebPreviewUrl.svelte";

export {
  WebPreview,
  WebPreviewNavigation,
  WebPreviewNavigationButton,
  WebPreviewUrl,
  WebPreviewBody,
  WebPreviewConsole,
  //
  WebPreview as Root,
  WebPreviewNavigation as Navigation,
  WebPreviewNavigationButton as NavigationButton,
  WebPreviewUrl as Url,
  WebPreviewBody as Body,
  WebPreviewConsole as Console,
};

export {
  WebPreviewContext,
  getWebPreviewContext,
  setWebPreviewContext,
} from "#lib/components/ai-elements/web-preview/web-preview-context.svelte.js";
export type {
  LogEntry,
  LogLevel,
} from "#lib/components/ai-elements/web-preview/web-preview-context.svelte.js";
