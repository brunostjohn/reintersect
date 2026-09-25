export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B"; // i18n-ignore: file size unit
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const size = parseFloat((bytes / k ** i).toFixed(2));
  return `${size} ${sizes[i]}`;
}
