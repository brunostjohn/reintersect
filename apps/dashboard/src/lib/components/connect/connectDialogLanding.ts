const CONNECT_DIALOG_PARAM = "connect";

const CONNECT_DIALOG_NEW = "new";

export const withConnectDialog = (connectionsPath: string) =>
  `${connectionsPath}?${new URLSearchParams({ [CONNECT_DIALOG_PARAM]: CONNECT_DIALOG_NEW })}`;

export const hasConnectDialog = (url: URL) =>
  url.searchParams.get(CONNECT_DIALOG_PARAM) === CONNECT_DIALOG_NEW;

export const withoutConnectDialog = (url: URL) => {
  const next = new URL(url);
  next.searchParams.delete(CONNECT_DIALOG_PARAM);

  return next;
};
