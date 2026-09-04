export const MAX_WRAPPED_ROWS = 512;

export interface TerminalHoverBufferLine {
  readonly isWrapped: boolean;
}

export interface TerminalHoverBuffer {
  readonly baseY: number;
  readonly cursorY: number;
  readonly length: number;
  readonly getLine: (index: number) => TerminalHoverBufferLine | undefined;
}

export interface LogicalLineSpan {
  readonly start: number;
  readonly end: number;
}

export interface LogicalLineSpanOptions {
  readonly buffer: TerminalHoverBuffer;
  readonly viewportY: number;
  readonly rows: number;
  readonly visualRow: number;
}

export const resolveLogicalLineSpan = ({
  buffer,
  viewportY,
  rows,
  visualRow,
}: LogicalLineSpanOptions) => {
  if (visualRow < 0 || visualRow >= rows) return undefined;

  const line = viewportY + visualRow;
  if (line < 0 || line > buffer.baseY + buffer.cursorY) return undefined;

  let start = line;
  while (
    start > 0 &&
    line - start < MAX_WRAPPED_ROWS &&
    buffer.getLine(start)?.isWrapped === true
  ) {
    start -= 1;
  }

  let end = line;
  while (
    end + 1 < buffer.length &&
    end - line < MAX_WRAPPED_ROWS &&
    buffer.getLine(end + 1)?.isWrapped === true
  ) {
    end += 1;
  }

  return { start: Math.max(0, start - viewportY), end: Math.min(rows - 1, end - viewportY) };
};

export interface HoverBandGeometryOptions {
  readonly rowHeight: number;
  readonly rowsTop: number;
  readonly wrapperTop: number;
  readonly span: LogicalLineSpan;
}

export const hoverBandGeometry = ({
  rowHeight,
  rowsTop,
  wrapperTop,
  span,
}: HoverBandGeometryOptions) => {
  if (!Number.isFinite(rowHeight) || rowHeight <= 0) return undefined;

  return {
    top: rowsTop - wrapperTop + span.start * rowHeight,
    height: (span.end - span.start + 1) * rowHeight,
  };
};

export interface VisualRowAtOptions {
  readonly pointerY: number;
  readonly rowsTop: number;
  readonly rowHeight: number;
  readonly rows: number;
}

export const visualRowAt = ({ pointerY, rowsTop, rowHeight, rows }: VisualRowAtOptions) => {
  if (!Number.isFinite(rowHeight) || rowHeight <= 0) return undefined;

  const row = Math.floor((pointerY - rowsTop) / rowHeight);
  if (row < 0 || row >= rows) return undefined;

  return row;
};
