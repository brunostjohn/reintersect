export interface ReturnFocusOptions {
  opener: HTMLElement;
  keyboard: boolean;
}

export const returnFocus = ({ opener, keyboard }: ReturnFocusOptions) => {
  if (!keyboard) {
    opener.dataset.galleryPointerFocus = "";
    const clear = () => {
      delete opener.dataset.galleryPointerFocus;
      opener.removeEventListener("blur", clear);
      opener.removeEventListener("keydown", clear);
    };
    opener.addEventListener("blur", clear, { once: true });
    opener.addEventListener("keydown", clear, { once: true });
  }

  opener.focus({ preventScroll: true });
};
