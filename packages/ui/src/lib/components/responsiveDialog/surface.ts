import type { Snippet } from "svelte";
import { getContext, setContext } from "svelte";

export type ResponsiveSurface = "drawer" | "dialog";

export type ResponsiveVariant = "dialog" | "alert";

const SURFACE_CONTEXT_KEY = "reintersect::responsiveDialog::surface";

export interface SurfaceContext {
  readonly current: ResponsiveSurface;
  readonly variant: ResponsiveVariant;
}

export interface SurfaceSnippets {
  children?: Snippet;
  mobile?: Snippet;
  desktop?: Snippet;
}

export const setSurfaceContext = (context: SurfaceContext) =>
  setContext(SURFACE_CONTEXT_KEY, context);

const requireSurfaceContext = (): SurfaceContext => {
  const context = getContext<SurfaceContext | undefined>(SURFACE_CONTEXT_KEY);

  if (!context) {
    throw new Error(
      "ResponsiveDialog parts must be used inside <ResponsiveDialog.Root>. Wrap this component in a Root, or use Dialog/Drawer directly.",
    );
  }

  return context;
};

export const useSurface = (): SurfaceContext => requireSurfaceContext();

export const useAlertSurface = (): SurfaceContext => {
  const context = requireSurfaceContext();

  if (context.variant !== "alert") {
    throw new Error(
      'ResponsiveDialog.Action and ResponsiveDialog.Cancel require <ResponsiveDialog.Root variant="alert">.',
    );
  }

  return context;
};

export const resolveSnippet = (surface: ResponsiveSurface, snippets: SurfaceSnippets) =>
  surface === "drawer"
    ? (snippets.mobile ?? snippets.children)
    : (snippets.desktop ?? snippets.children);
