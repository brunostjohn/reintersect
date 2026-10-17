export const RECONSENT_PARAM = "reconsent";

export const PUBLISH_PARAM = "publish";

export const DIRECT_INSTALL_PARAM = "app";

export const reconsentSearchOf = (installId: string) =>
  new URLSearchParams({ [RECONSENT_PARAM]: installId }).toString();

export const directInstallSearchOf = (appId: string) =>
  new URLSearchParams({ [DIRECT_INSTALL_PARAM]: appId }).toString();

export const appReconsentHref = (installId: string) =>
  `/apps/install?${reconsentSearchOf(installId)}`;
