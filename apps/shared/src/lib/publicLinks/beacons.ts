interface PublicLinkOpenBeaconUrlOptions {
  readonly backendUrl: string;
  readonly token: string;
}

export const publicLinkOpenBeaconUrl = ({ backendUrl, token }: PublicLinkOpenBeaconUrlOptions) =>
  `${backendUrl.replace(/\/+$/u, "")}/public-links/${encodeURIComponent(token)}/open`;
