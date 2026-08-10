interface ShowDevelopmentNotificationOptions {
  body: string;
  organizationId: string;
  redirectUrl: string;
  subject: string;
}

export const showDevelopmentNotification = async ({
  body,
  organizationId,
  redirectUrl,
  subject,
}: ShowDevelopmentNotificationOptions) => {
  if (!("Notification" in window && "serviceWorker" in navigator)) {
    throw new Error("This browser does not support service-worker notifications.");
  }

  const permission =
    Notification.permission === "granted"
      ? Notification.permission
      : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission was not granted.");

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) throw new Error("No service worker is registered for this dashboard.");

  const id = `dev-notification-${crypto.randomUUID()}`;
  await registration.showNotification(subject, {
    body,
    data: {
      ephemeral: true,
      id,
      organizationId,
      redirectUrl,
    },
    tag: id,
  });
};
