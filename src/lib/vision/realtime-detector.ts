export type DetectedRegionKind = "object" | "barcode" | "text_block";

export interface DetectedRegion {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  label: string;
  kind: DetectedRegionKind;
  rawValue?: string;
  lockFrames: number;
  isLocked: boolean;
}

export type RawDetection = Omit<DetectedRegion, "id" | "lockFrames" | "isLocked">;

interface CellStats {
  r: number;
  c: number;
  meanR: number;
  meanG: number;
  meanB: number;
  edgeDensity: number;
  horizEdge: number;
  vertEdge: number;
  salience: number;
}

/**
 * Pure, zero-dependency salient object & text-block detector for RGBA ImageData.
 * Evaluates color contrast against frame border background plus local luminance gradients,
 * then extracts 8-connected salient regions in <2ms on downsampled 160x200 frames.
 */
export function detectSalientObjectsFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): RawDetection[] {
  if (width < 24 || height < 24 || data.length < width * height * 4) {
    return [];
  }

  const cellSize = 8;
  const cols = Math.floor(width / cellSize);
  const rows = Math.floor(height / cellSize);
  if (cols < 3 || rows < 3) return [];

  const grid: CellStats[][] = [];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCount = 0;

  // 1. Compute per-cell color and gradient energy, plus perimeter background estimate
  for (let r = 0; r < rows; r++) {
    const rowCells: CellStats[] = [];
    for (let c = 0; c < cols; c++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumH = 0;
      let sumV = 0;
      let samples = 0;

      const yStart = r * cellSize;
      const xStart = c * cellSize;

      // Stride 2 inside 8x8 cell keeps compute under ~1ms per frame
      for (let dy = 0; dy < cellSize; dy += 2) {
        const y = yStart + dy;
        const yNext = Math.min(height - 1, y + 2);
        for (let dx = 0; dx < cellSize; dx += 2) {
          const x = xStart + dx;
          const xNext = Math.min(width - 1, x + 2);

          const idx = (y * width + x) * 4;
          const rVal = data[idx];
          const gVal = data[idx + 1];
          const bVal = data[idx + 2];
          sumR += rVal;
          sumG += gVal;
          sumB += bVal;

          const lum = 0.299 * rVal + 0.587 * gVal + 0.114 * bVal;

          const idxRight = (y * width + xNext) * 4;
          const lumRight =
            0.299 * data[idxRight] + 0.587 * data[idxRight + 1] + 0.114 * data[idxRight + 2];

          const idxDown = (yNext * width + x) * 4;
          const lumDown =
            0.299 * data[idxDown] + 0.587 * data[idxDown + 1] + 0.114 * data[idxDown + 2];

          sumH += Math.abs(lum - lumRight);
          sumV += Math.abs(lum - lumDown);
          samples++;
        }
      }

      const meanR = sumR / samples;
      const meanG = sumG / samples;
      const meanB = sumB / samples;
      const horizEdge = sumH / samples;
      const vertEdge = sumV / samples;
      const edgeDensity = (horizEdge + vertEdge) * 0.5;

      const isBorder = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      if (isBorder) {
        bgR += meanR;
        bgG += meanG;
        bgB += meanB;
        bgCount++;
      }

      rowCells.push({
        r,
        c,
        meanR,
        meanG,
        meanB,
        edgeDensity,
        horizEdge,
        vertEdge,
        salience: 0,
      });
    }
    grid.push(rowCells);
  }

  bgR /= Math.max(1, bgCount);
  bgG /= Math.max(1, bgCount);
  bgB /= Math.max(1, bgCount);

  // 2. Score interior salience against background & center prior
  const interiorScores: number[] = [];
  let maxSalience = 0;
  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;
  const maxCenterDist = Math.hypot(centerR, centerC) || 1;

  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const cell = grid[r][c];
      const colorDist = Math.hypot(cell.meanR - bgR, cell.meanG - bgG, cell.meanB - bgB) * 0.58;
      const edgeScore = Math.min(255, cell.edgeDensity * 2.1);
      const distNorm = Math.hypot(r - centerR, c - centerC) / maxCenterDist;
      const centerPrior = 1 - 0.32 * distNorm;

      const salience = (0.58 * colorDist + 0.42 * edgeScore) * centerPrior;
      cell.salience = salience;
      interiorScores.push(salience);
      if (salience > maxSalience) maxSalience = salience;
    }
  }

  if (interiorScores.length === 0) return [];

  const meanSalience =
    interiorScores.reduce((acc, val) => acc + val, 0) / interiorScores.length;
  const variance =
    interiorScores.reduce((acc, val) => acc + (val - meanSalience) ** 2, 0) /
    interiorScores.length;
  const stdSalience = Math.sqrt(variance);

  // Blank or nearly uniform surfaces must return 0 detections instead of noise
  if (stdSalience < 4 || maxSalience < 15) {
    return [];
  }

  const threshold = Math.max(18, meanSalience + 1.15 * stdSalience);

  // 3. Extract 8-connected foreground clusters
  const visited = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false));
  const totalInterior = (rows - 2) * (cols - 2);
  const clusters: {
    cells: CellStats[];
    minR: number;
    maxR: number;
    minC: number;
    maxC: number;
    scoreSum: number;
    horizSum: number;
    vertSum: number;
  }[] = [];

  const dirs = [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ];

  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (visited[r][c] || grid[r][c].salience < threshold) continue;

      const queue: [number, number][] = [[r, c]];
      visited[r][c] = true;
      const cells: CellStats[] = [];
      let minR = r;
      let maxR = r;
      let minC = c;
      let maxC = c;
      let scoreSum = 0;
      let horizSum = 0;
      let vertSum = 0;

      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        const cell = grid[cr][cc];
        cells.push(cell);
        minR = Math.min(minR, cr);
        maxR = Math.max(maxR, cr);
        minC = Math.min(minC, cc);
        maxC = Math.max(maxC, cc);
        scoreSum += cell.salience;
        horizSum += cell.horizEdge;
        vertSum += cell.vertEdge;

        for (const [dr, dc] of dirs) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (
            nr >= 1 &&
            nr < rows - 1 &&
            nc >= 1 &&
            nc < cols - 1 &&
            !visited[nr][nc] &&
            grid[nr][nc].salience >= threshold * 0.82
          ) {
            visited[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }

      if (cells.length >= 2 && cells.length <= totalInterior * 0.78) {
        clusters.push({
          cells,
          minR,
          maxR,
          minC,
          maxC,
          scoreSum,
          horizSum,
          vertSum,
        });
      }
    }
  }

  clusters.sort((a, b) => b.scoreSum - a.scoreSum);

  return clusters.slice(0, 3).map((cluster) => {
    const padX = 0.025;
    const padY = 0.025;
    const x0 = Math.max(0.02, cluster.minC / cols - padX);
    const y0 = Math.max(0.02, cluster.minR / rows - padY);
    const x1 = Math.min(0.98, (cluster.maxC + 1) / cols + padX);
    const y1 = Math.min(0.98, (cluster.maxR + 1) / rows + padY);
    const w = Math.max(0.08, x1 - x0);
    const h = Math.max(0.08, y1 - y0);

    const avgSalience = cluster.scoreSum / cluster.cells.length;
    const confidence = Number(Math.min(0.96, Math.max(0.45, avgSalience / 95)).toFixed(2));
    const aspect = w / Math.max(0.01, h);
    const avgEdge = (cluster.horizSum + cluster.vertSum) / (2 * cluster.cells.length);
    const isTextLike = aspect >= 1.7 && avgEdge >= 14;

    return {
      x: Number(x0.toFixed(4)),
      y: Number(y0.toFixed(4)),
      width: Number(w.toFixed(4)),
      height: Number(h.toFixed(4)),
      confidence,
      kind: isTextLike ? "text_block" : "object",
      label: isTextLike ? "Text / Label" : "Object in focus",
    };
  });
}

export function computeBoxIoU(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): number {
  const xA = Math.max(a.x, b.x);
  const yA = Math.max(a.y, b.y);
  const xB = Math.min(a.x + a.width, b.x + b.width);
  const yB = Math.min(a.y + a.height, b.y + b.height);

  const interArea = Math.max(0, xB - xA) * Math.max(0, yB - yA);
  if (interArea <= 0) return 0;

  const areaA = a.width * a.height;
  const areaB = b.width * b.height;
  return interArea / Math.max(1e-6, areaA + areaB - interArea);
}

/**
 * Temporal bounding-box tracker with IoU association, EMA coordinate smoothing,
 * and steady subject-lock detection.
 */
export class RealtimeObjectTracker {
  private tracks: DetectedRegion[] = [];
  private nextId = 1;
  private readonly smoothingAlpha: number;
  private readonly lockThresholdFrames: number;

  constructor(options?: { smoothingAlpha?: number; lockThresholdFrames?: number }) {
    this.smoothingAlpha = options?.smoothingAlpha ?? 0.42;
    this.lockThresholdFrames = options?.lockThresholdFrames ?? 6;
  }

  public reset(): void {
    this.tracks = [];
  }

  public update(rawDetections: RawDetection[]): DetectedRegion[] {
    const matchedPrevIndices = new Set<number>();
    const nextTracks: DetectedRegion[] = [];

    for (const det of rawDetections) {
      let bestIdx = -1;
      let bestIoU = 0;

      for (let i = 0; i < this.tracks.length; i++) {
        if (matchedPrevIndices.has(i)) continue;
        const prev = this.tracks[i];
        const iou = computeBoxIoU(prev, det);
        if (iou >= 0.35 && iou > bestIoU) {
          bestIoU = iou;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        matchedPrevIndices.add(bestIdx);
        const prev = this.tracks[bestIdx];
        const a = this.smoothingAlpha;
        const x = prev.x * (1 - a) + det.x * a;
        const y = prev.y * (1 - a) + det.y * a;
        const width = prev.width * (1 - a) + det.width * a;
        const height = prev.height * (1 - a) + det.height * a;
        const lockFrames = prev.lockFrames + 1;

        nextTracks.push({
          id: prev.id,
          x: Number(x.toFixed(4)),
          y: Number(y.toFixed(4)),
          width: Number(width.toFixed(4)),
          height: Number(height.toFixed(4)),
          confidence: Math.max(det.confidence, prev.confidence * 0.9),
          label: det.rawValue ? det.label : prev.kind === "barcode" ? prev.label : det.label,
          kind: det.kind === "barcode" ? "barcode" : det.kind,
          rawValue: det.rawValue || prev.rawValue,
          lockFrames,
          isLocked: lockFrames >= this.lockThresholdFrames || det.kind === "barcode",
        });
      } else {
        const lockFrames = det.kind === "barcode" ? this.lockThresholdFrames : 1;
        nextTracks.push({
          id: `obj-${this.nextId++}`,
          ...det,
          lockFrames,
          isLocked: lockFrames >= this.lockThresholdFrames,
        });
      }
    }

    // Prioritize locked & barcode objects, cap to 3 overlays
    this.tracks = nextTracks
      .sort((a, b) => Number(b.isLocked) - Number(a.isLocked) || b.confidence - a.confidence)
      .slice(0, 3);

    return this.tracks;
  }
}
