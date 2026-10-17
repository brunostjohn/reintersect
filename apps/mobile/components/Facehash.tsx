/** @jsxImportSource react */
import type { FacehashData, FaceType } from "@reintersect/facehash/core";
import type { ColumnMajorTransformMatrix } from "react-native-svg";
import {
  computeFacehash,
  DEFAULT_COLORS,
  FACE_SVG_DATA,
  getColor,
} from "@reintersect/facehash/core";
import { Image } from "expo-image";
import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import Svg, { Defs, G, Path, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { facehashRasters } from "./facehashRaster";
import { facehashRasterKey } from "./facehashRasterKey";

export interface FacehashProps {
  id: string;
  initials?: string;
  size?: number;
}

interface FacehashSvgProps extends FacehashProps {
  rasterKey: string | null;
}

const PLANE = 100;
const PLANE_CENTER = PLANE / 2;
const FACE_WIDTH = 60;
const FACE_X = (PLANE - FACE_WIDTH) / 2;
const FACE_COLOR = "#000000";
const INITIALS_GAP = 8;
const INITIALS_EM = 26;
const INITIALS_ASCENT = 21.75;
const ROTATE_RANGE = 10;
const TRANSLATE_Z = 20;
const PERSPECTIVE = 1250;
const RADIANS = Math.PI / 180;
const GRADIENT_ID = "facehash-gradient";
const MONOSPACE_FONT = Platform.select({ ios: "Menlo", default: "monospace" });

const FACE_Y_TRIM: Record<FaceType, number> = {
  round: -0.96,
  cross: -0.72,
  line: -0.48,
  curved: -1.2,
};

const BASELINE_TRIM: Record<FaceType, number> = {
  round: -2.16,
  cross: -2.64,
  line: -0.72,
  curved: -1.68,
};

const FACE_WEIGHT_BY_TILT = [0.104, 0, 0] as const;
const TEXT_WEIGHT_BY_TILT = [0.19, 0.036, 0] as const;

const strokeProps = (width: number) =>
  width > 0 ? { stroke: FACE_COLOR, strokeLinejoin: "round" as const, strokeWidth: width } : {};

const tiltMatrix = ({ x, y }: FacehashData["rotation"]) => {
  const rotateX = x * ROTATE_RANGE * RADIANS;
  const rotateY = y * ROTATE_RANGE * RADIANS;

  const project = (u: number, v: number) => {
    const rotatedX = Math.cos(rotateY) * u + Math.sin(rotateY) * TRANSLATE_Z;
    const depthY = -Math.sin(rotateY) * u + Math.cos(rotateY) * TRANSLATE_Z;
    const rotatedY = Math.cos(rotateX) * v - Math.sin(rotateX) * depthY;
    const w = 1 - (Math.sin(rotateX) * v + Math.cos(rotateX) * depthY) / PERSPECTIVE;
    return [rotatedX / w, rotatedY / w] as const;
  };

  const [px, py] = project(0, 0);
  const [xx, xy] = project(1, 0);
  const [yx, yy] = project(0, 1);
  const a = xx - px;
  const b = xy - py;
  const c = yx - px;
  const d = yy - py;

  return [
    a,
    b,
    c,
    d,
    px + PLANE_CENTER - (a + c) * PLANE_CENTER,
    py + PLANE_CENTER - (b + d) * PLANE_CENTER,
  ] satisfies ColumnMajorTransformMatrix;
};

const facehashScene = (id: string, hasInitials: boolean) => {
  const { colorIndex, faceType, rotation } = computeFacehash({ name: id });
  const { paths, viewBox } = FACE_SVG_DATA[faceType];
  const [, , viewBoxWidth = FACE_WIDTH, viewBoxHeight = 0] = viewBox.split(" ").map(Number);
  const scale = FACE_WIDTH / viewBoxWidth;
  const faceHeight = viewBoxHeight * scale;
  const blockHeight = hasInitials ? faceHeight + INITIALS_GAP + INITIALS_EM : faceHeight;
  const blockTop = (PLANE - blockHeight) / 2;
  const tilt = Math.abs(rotation.x) + Math.abs(rotation.y);

  return {
    color: getColor(DEFAULT_COLORS, colorIndex),
    paths: paths.map((d, index) => ({ d, key: `${d}:${index}` })),
    faceTransform: [
      scale,
      0,
      0,
      scale,
      FACE_X,
      blockTop + FACE_Y_TRIM[faceType],
    ] satisfies ColumnMajorTransformMatrix,
    faceStroke: strokeProps((FACE_WEIGHT_BY_TILT[tilt] ?? 0) / scale),
    baseline: blockTop + faceHeight + INITIALS_GAP + INITIALS_ASCENT + BASELINE_TRIM[faceType],
    textStroke: strokeProps(TEXT_WEIGHT_BY_TILT[tilt] ?? 0),
    planeTransform: tiltMatrix(rotation),
  };
};

export const facehashInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();

const FacehashSvg = ({ id, initials, size, rasterKey }: FacehashSvgProps) => {
  const hasInitials = Boolean(initials);
  const scene = useMemo(() => facehashScene(id, hasInitials), [id, hasInitials]);
  const svg = useRef<Svg>(null);

  useLayoutEffect(() => {
    if (rasterKey === null || size === undefined) return;

    return facehashRasters.capture(rasterKey, { size, target: () => svg.current });
  }, [rasterKey, size]);

  return (
    <Svg ref={svg} height={size ?? "100%"} viewBox={`0 0 ${PLANE} ${PLANE}`} width={size ?? "100%"}>
      <Defs>
        <RadialGradient cx="50%" cy="50%" id={GRADIENT_ID} r="100%">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.15} />
          <Stop offset="0.6" stopColor="#ffffff" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect fill={scene.color} height={PLANE} width={PLANE} />
      <Rect fill={`url(#${GRADIENT_ID})`} height={PLANE} width={PLANE} />
      <G transform={scene.planeTransform}>
        <G transform={scene.faceTransform}>
          {scene.paths.map(({ d, key }) => (
            <Path d={d} fill={FACE_COLOR} key={key} {...scene.faceStroke} />
          ))}
        </G>
        {hasInitials ? (
          <SvgText
            fill={FACE_COLOR}
            fontFamily={MONOSPACE_FONT}
            fontSize={INITIALS_EM}
            fontWeight="bold"
            textAnchor="middle"
            x={PLANE_CENTER}
            y={scene.baseline}
            {...scene.textStroke}
          >
            {initials}
          </SvgText>
        ) : null}
      </G>
    </Svg>
  );
};

const FacehashView = ({ id, initials, size }: FacehashProps) => {
  if (size === undefined || !Number.isInteger(size)) {
    return <FacehashSvg id={id} initials={initials} size={size} rasterKey={null} />;
  }

  const rasterKey = facehashRasterKey({ id, initials: initials ?? "", size });
  const raster = facehashRasters.get(rasterKey);

  if (raster === undefined) {
    return <FacehashSvg id={id} initials={initials} size={size} rasterKey={rasterKey} />;
  }

  return <Image source={raster} recyclingKey={rasterKey} style={{ height: size, width: size }} />;
};

export const Facehash = memo(FacehashView);
