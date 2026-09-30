export const PANEL_FLOOR_PX = 320;

export const PANEL_DEFAULT_SIZE = 26;

export const PANEL_MOTION_MS = 220;

const PANEL_MAX_SIZE = 40;

const STAGE_MIN_SIZE = 55;

const UNMEASURED_PANEL_MIN_SIZE = 18;

const ceilToHundredth = (value: number) => Math.ceil(value * 100) / 100;

export const panelConstraints = (groupWidth: number) => {
  const panelMin =
    groupWidth > 0
      ? Math.min(100, ceilToHundredth((PANEL_FLOOR_PX / groupWidth) * 100))
      : UNMEASURED_PANEL_MIN_SIZE;

  return {
    panelMin,
    panelMax: Math.max(PANEL_MAX_SIZE, panelMin),
    stageMin: Math.min(STAGE_MIN_SIZE, 100 - panelMin),
  };
};

export type PanelConstraints = ReturnType<typeof panelConstraints>;

export const panelOpenSize = (size: number, constraints: PanelConstraints) =>
  Math.min(constraints.panelMax, Math.max(constraints.panelMin, size));

export const panelContentWidth = (groupWidth: number, size: number) =>
  Math.max(PANEL_FLOOR_PX, Math.floor((groupWidth * size) / 100));

const HANDLE_PX = 1;

const SLACK_TOLERANCE_PX = 2;

export interface StageSlackOptions {
  readonly groupWidth: number;
  readonly panelSize: number;
  readonly stageWidth: number;
}

export const stageWidthSlack = (options: StageSlackOptions) => {
  if (options.groupWidth <= 0 || options.stageWidth <= 0) return 0;

  const target = ((options.groupWidth - HANDLE_PX) * (100 - options.panelSize)) / 100;
  const slack = Math.round(target - options.stageWidth);

  return Math.abs(slack) < SLACK_TOLERANCE_PX ? 0 : slack;
};
