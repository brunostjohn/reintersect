interface BadgeNavigator {
  setAppBadge?: (contents?: number) => Promise<void>;
}

/**
 * Sets the app badge to the given unread count; without a count the badge is a
 * generic dot, and a zero count clears it — all three are `setAppBadge`
 * semantics per the Badging API. Badging is an optional enhancement, so
 * unsupported platforms and failures are silently ignored.
 */
export const setBadge = async (count?: number) => {
  try {
    await (globalThis.navigator as BadgeNavigator).setAppBadge?.(count);
  } catch {
    // App badging must never disrupt the caller.
  }
};

export const clearBadge = () => setBadge(0);
