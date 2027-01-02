export interface BoardSize {
  readonly width: number;
  readonly height: number;
}

export function calculateBoardSize(
  availableWidth: number,
  availableHeight: number,
): BoardSize {
  if (!Number.isFinite(availableWidth) || !Number.isFinite(availableHeight)) {
    throw new RangeError("Available game dimensions must be finite.");
  }
  const size = Math.max(0, Math.floor(Math.min(availableWidth, availableHeight)));
  return { width: size, height: size };
}

export function calculatePortraitBoardSize(
  viewportWidth: number,
  viewportHeight: number,
  safeTop = 0,
  safeBottom = 0,
): BoardSize {
  const pageWidth = Math.max(0, viewportWidth - 16);
  const availableHeight = Math.max(0, viewportHeight - safeTop - safeBottom);
  const reservedHeight = Math.min(availableHeight, 292);
  return calculateBoardSize(pageWidth, availableHeight - reservedHeight);
}

export function calculateLandscapeBoardSize(
  viewportWidth: number,
  viewportHeight: number,
  safeLeft = 0,
  safeRight = 0,
  reservedHeight = 84,
  sidePanelWidth = 210,
): BoardSize {
  const width = Math.max(0, viewportWidth - safeLeft - safeRight - sidePanelWidth - 24);
  const height = Math.max(0, viewportHeight - reservedHeight);
  return calculateBoardSize(width, height);
}

export function hasNoViewportOverflow(
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): boolean {
  return contentWidth <= viewportWidth && contentHeight <= viewportHeight;
}
