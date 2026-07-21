export const FILE_BANDWIDTH_LIMIT = 2 * 1024 * 1024 * 1000;

export const fileBandwidthKey = (operation: "download" | "upload", memberId: string) =>
  `files::${operation}::${memberId}`;
