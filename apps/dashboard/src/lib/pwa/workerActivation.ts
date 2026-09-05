interface WorkerActivationOptions {
  registration: Pick<ServiceWorkerRegistration, "installing">;
  skipWaiting: () => Promise<void>;
}

export const requestWorkerActivation = async ({
  registration,
  skipWaiting,
}: WorkerActivationOptions) => {
  if (registration.installing) return "installing";

  await skipWaiting();
  return "activating";
};
