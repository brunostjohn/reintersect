const IOS_USER_AGENT = /iP(?:hone|od|ad)/;

export const isIOSWebKit = () => {
  if (typeof navigator === "undefined") return false;
  if (IOS_USER_AGENT.test(navigator.userAgent)) return true;

  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 0;
};
