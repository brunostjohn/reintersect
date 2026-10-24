import type { DeviceAuthProgress } from "@reintersect/effect/schema";

interface DeviceAuthPollingOptions {
  expiresAt: number;
  intervalSeconds: number;
  poll: () => Promise<DeviceAuthProgress>;
  onAuthorized: () => void;
  onExpired: () => void;
  onFailure: (error: unknown) => void;
}

export const pollDeviceAuth = ({
  expiresAt,
  intervalSeconds,
  poll,
  onAuthorized,
  onExpired,
  onFailure,
}: DeviceAuthPollingOptions) => {
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    clearInterval(interval);
    clearTimeout(expiry);
  };
  const expire = () => {
    if (controller.signal.aborted) return;
    stop();
    onExpired();
  };
  const interval = setInterval(() => {
    if (Date.now() >= expiresAt) {
      expire();
      return;
    }
    void poll().then(
      (result) => {
        if (controller.signal.aborted) return;
        if (result._tag === "Authorized") {
          stop();
          onAuthorized();
        } else if (result._tag === "Expired") {
          expire();
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) onFailure(error);
      },
    );
  }, intervalSeconds * 1000);
  const expiry = setTimeout(expire, Math.max(0, expiresAt - Date.now()));

  return stop;
};
