import type Svg from "react-native-svg";
import { Array, Duration, Effect, Option, Order, Schema } from "effect";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";

const RASTER_DIRECTORY = "facehash-v1";
const RASTER_EXTENSION = ".png";
const DISK_LIMIT = 600;

export class FacehashRasterError extends Schema.TaggedError<FacehashRasterError>()(
  "FacehashRasterError",
  {},
) {}

export interface FacehashCapture {
  readonly size: number;
  readonly target: () => Svg | null;
}

const rasterDirectory = () => new Directory(Paths.cache, RASTER_DIRECTORY);

const rasterFile = (key: string) => new File(rasterDirectory(), `${key}${RASTER_EXTENSION}`);

const loadRaster = (file: File) =>
  Effect.tryPromise({
    try: () => Image.loadAsync(file.uri),
    catch: () => new FacehashRasterError(),
  });

const SNAPSHOT_TIMEOUT = Duration.seconds(2);

const snapshotSvg = (capture: FacehashCapture, captures: ReadonlySet<FacehashCapture>) =>
  Effect.async<string, FacehashRasterError>((resume) => {
    const fail = () => resume(Effect.fail(new FacehashRasterError()));
    const svg = capture.target();

    if (svg === null) {
      fail();
      return;
    }
    svg.measure((_x, _y, width, height) => {
      const live = capture.target();

      if (live === null || !captures.has(capture) || width !== capture.size || height !== width) {
        fail();
        return;
      }
      live.toDataURL(
        (base64) =>
          resume(base64 ? Effect.succeed(base64) : Effect.fail(new FacehashRasterError())),
        { height: capture.size, width: capture.size },
      );
    });
  }).pipe(
    Effect.timeoutFail({ duration: SNAPSHOT_TIMEOUT, onTimeout: () => new FacehashRasterError() }),
  );

const writeRaster = (file: File, base64: string) =>
  Effect.try({
    try: () => {
      rasterDirectory().create({ idempotent: true, intermediates: true });
      file.write(base64, { encoding: "base64" });
    },
    catch: () => new FacehashRasterError(),
  });

const captureRaster = (file: File, captures: ReadonlySet<FacehashCapture>) =>
  Option.match(
    Array.findFirst(Array.fromIterable(captures), (capture) => capture.target() !== null),
    {
      onNone: () => Effect.fail(new FacehashRasterError()),
      onSome: (capture) =>
        snapshotSvg(capture, captures).pipe(
          Effect.flatMap((base64) => writeRaster(file, base64)),
          Effect.flatMap(() => loadRaster(file)),
        ),
    },
  );

export const rasterJob = (key: string, captures: ReadonlySet<FacehashCapture>) =>
  Effect.try({
    try: () => rasterFile(key),
    catch: () => new FacehashRasterError(),
  }).pipe(
    Effect.flatMap((file) => (file.exists ? loadRaster(file) : captureRaster(file, captures))),
    Effect.withSpan("facehash.raster"),
  );

const byNewest = Order.reverse(
  Order.mapInput(Order.number, (file: File) => file.modificationTime ?? 0),
);

export const storedRasterKeys = (limit: number) =>
  Effect.try({
    try: () => {
      const directory = rasterDirectory();

      if (!directory.exists) return [];

      const files = Array.sort(
        directory
          .list()
          .filter((entry): entry is File => entry instanceof File)
          .filter((file) => file.name.endsWith(RASTER_EXTENSION)),
        byNewest,
      );

      for (const stale of files.slice(DISK_LIMIT)) stale.delete();

      return files.slice(0, limit).map((file) => file.name.slice(0, -RASTER_EXTENSION.length));
    },
    catch: () => new FacehashRasterError(),
  });
