import type PhotoSwipe from "photoswipe";

type LightboxState = "open" | "closing";

const LIGHTBOX_ATTRIBUTE = "data-lightbox";

const viewerStates = new Map<PhotoSwipe, LightboxState>();

const syncAttribute = () => {
  const root = document.documentElement;
  const states = Array.from(viewerStates.values());
  if (states.includes("open")) root.setAttribute(LIGHTBOX_ATTRIBUTE, "open");
  else if (states.length > 0) root.setAttribute(LIGHTBOX_ATTRIBUTE, "closing");
  else root.removeAttribute(LIGHTBOX_ATTRIBUTE);
};

export const bindLightboxAttribute = (pswp: PhotoSwipe) => {
  const host = () => pswp.element?.closest<HTMLElement>(".image-gallery-host");
  const settle = () => host()?.removeAttribute("data-opening");
  const markOpen = () => {
    if (viewerStates.get(pswp) === "closing") return;

    if (pswp.opener.isOpening) host()?.setAttribute("data-opening", "");
    viewerStates.set(pswp, "open");
    syncAttribute();
  };

  pswp.on("firstZoomPan", markOpen);
  pswp.on("openingAnimationStart", markOpen);
  pswp.on("openingAnimationEnd", settle);
  pswp.on("close", () => {
    if (!viewerStates.has(pswp)) return;

    viewerStates.set(pswp, "closing");
    syncAttribute();
  });
  pswp.on("destroy", () => {
    settle();
    viewerStates.delete(pswp);
    syncAttribute();
  });
};
