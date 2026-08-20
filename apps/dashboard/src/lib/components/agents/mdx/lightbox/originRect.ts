export const originRectOf = (host: HTMLElement) =>
  (host.querySelector("img") ?? host).getBoundingClientRect();
