const ATTACHMENT_MOUNT_PREFIX = "/mnt/reintersect-attachments/";

const ATTACHMENT_FILE_ID_PREFIX = /^[a-z][a-z0-9]{23,31}-/u;

const SANDBOX_DISPLAY_PREFIX = "/reintersect/sandbox/";

const SANDBOX_REPOSITORIES_PREFIX = `${SANDBOX_DISPLAY_PREFIX}repositories/`;

const shortenedPath = (path: string, remainder: string) => (remainder === "" ? path : remainder);

export const displayPath = (path: string) => {
  if (path.startsWith(SANDBOX_REPOSITORIES_PREFIX)) {
    const withinRepository = path.slice(SANDBOX_REPOSITORIES_PREFIX.length).split("/").slice(1);

    return shortenedPath(path, withinRepository.join("/"));
  }
  if (path.startsWith(SANDBOX_DISPLAY_PREFIX)) {
    return shortenedPath(path, path.slice(SANDBOX_DISPLAY_PREFIX.length));
  }
  if (!path.startsWith(ATTACHMENT_MOUNT_PREFIX)) return path;

  const name = path.split("/").at(-1) ?? "";

  return name === "" ? path : name.replace(ATTACHMENT_FILE_ID_PREFIX, "");
};
