import { m } from "@reintersect/copy/messages";

const BYTES_PER_UNIT = 1024;

const FILE_SIZE_UNITS: ReadonlyArray<(size: number) => string> = [
  (size) => m.ui_file_preview_size_bytes({ size }),
  (size) => m.ui_file_preview_size_kb({ size }),
  (size) => m.ui_file_preview_size_mb({ size }),
  (size) => m.ui_file_preview_size_gb({ size }),
  (size) => m.ui_file_preview_size_tb({ size }),
  (size) => m.ui_file_preview_size_pb({ size }),
];

export const formatTraySize = (bytes: number) => {
  if (bytes <= 0) return m.ui_file_preview_size_bytes({ size: 0 });

  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(BYTES_PER_UNIT)),
    FILE_SIZE_UNITS.length - 1,
  );
  const size = Number.parseFloat((bytes / BYTES_PER_UNIT ** exponent).toFixed(2));

  return FILE_SIZE_UNITS[exponent](size);
};
