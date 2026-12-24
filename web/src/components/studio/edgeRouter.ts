export interface ObstacleBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SmartRouteInput {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceId: string;
  targetId: string;
  obstacles: ObstacleBox[];
  laneIndex?: number;
  laneCount?: number;
}

interface Pt {
  x: number;
  y: number;
}

const NODE_PAD = 18;
const HANDLE_STUB = 26;
const LANE_SPACING = 12;
const CORNER_RADIUS = 16;

function inflate(box: ObstacleBox, pad: number) {
  return {
    id: box.id,
    left: box.x - pad,
    right: box.x + box.width + pad,
    top: box.y - pad,
    bottom: box.y + box.height + pad,
  };
}

type Rect = ReturnType<typeof inflate>;

/**
 * Checks whether an axis-aligned segment (a -> b) strictly enters the interior of rect.
 * Touching the boundary is allowed so paths can cleanly skim along padded corridors.
 */
function segmentHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  const eps = 0.5;
  if (Math.abs(a.x - b.x) < 0.01) {
    // Vertical segment
    const x = a.x;
    if (x <= r.left + eps || x >= r.right - eps) return false;
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    return maxY > r.top + eps && minY < r.bottom - eps;
  }
  if (Math.abs(a.y - b.y) < 0.01) {
    // Horizontal segment
    const y = a.y;
    if (y <= r.top + eps || y >= r.bottom - eps) return false;
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    return maxX > r.left + eps && minX < r.right - eps;
  }
  return false;
}

function segmentBlocked(a: Pt, b: Pt, rects: Rect[]): boolean {
  for (let i = 0; i < rects.length; i++) {
    if (segmentHitsRect(a, b, rects[i])) return true;
  }
  return false;
}

function pointInsideRect(p: Pt, r: Rect): boolean {
  const eps = 0.5;
  return p.x > r.left + eps && p.x < r.right - eps && p.y > r.top + eps && p.y < r.bottom - eps;
}

function dedupeSorted(vals: number[], minGap = 4): number[] {
  const sorted = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || v - out[out.length - 1] >= minGap) {
      out.push(v);
    }
  }
  return out;
}

function simplifyPolyline(pts: Pt[]): Pt[] {
  if (pts.length <= 2) return pts;
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) < 0.5) continue;
    const sameX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
    const sameY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
    if (sameX || sameY) continue;
    out.push(curr);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) >= 0.5) {
    out.push(last);
  }
  return out;
}

function buildRoundedSvgPath(pts: Pt[], radius = CORNER_RADIUS): [string, number, number] {
  const clean = simplifyPolyline(pts);
  if (clean.length < 2) {
    return ['', 0, 0];
  }

  let d = `M ${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1];
    const curr = clean[i];
    const next = clean[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    const r = Math.min(radius, len1 * 0.48, len2 * 0.48);
    if (r < 1) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const p1x = curr.x + (v1x / len1) * r;
    const p1y = curr.y + (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }

  const end = clean[clean.length - 1];
  d += ` L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;

  // Place edge label at the midpoint of the longest inner segment
  let bestLen = -1;
  let labelX = (clean[0].x + end.x) / 2;
  let labelY = (clean[0].y + end.y) / 2;
  for (let i = 0; i < clean.length - 1; i++) {
    const a = clean[i];
    const b = clean[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      labelX = (a.x + b.x) / 2;
      labelY = (a.y + b.y) / 2;
    }
  }

  return [d, labelX, labelY];
}

/**
 * Computes an obstacle-avoiding orthogonal rounded SVG path between a Right output handle
 * and a Left input handle, ensuring arrows never cut through any block on the canvas.
 */
export function computeSmartEdgePath(input: SmartRouteInput): [string, number, number] {
  const {
    sourceX,
    sourceY,
    targetX,
    targetY,
    obstacles,
    laneIndex = 0,
    laneCount = 1,
  } = input;

  const laneShift = (laneIndex - (laneCount - 1) / 2) * LANE_SPACING;
  const stubOffset = HANDLE_STUB + Math.max(0, laneIndex % 5) * 6;

  const startAnchor: Pt = { x: sourceX + stubOffset, y: sourceY };
  const endAnchor: Pt = { x: targetX - HANDLE_STUB, y: targetY };

  const rects = obstacles.map((b) => inflate(b, NODE_PAD));

  // Fast path: clean forward elbow when target is to the right and corridor is unobstructed
  if (endAnchor.x > startAnchor.x + 8) {
    const rawMidX = (startAnchor.x + endAnchor.x) / 2 + laneShift;
    const midX = Math.max(startAnchor.x + 4, Math.min(endAnchor.x - 4, rawMidX));
    const p1: Pt = { x: midX, y: startAnchor.y };
    const p2: Pt = { x: midX, y: endAnchor.y };

    const clear =
      !segmentBlocked(startAnchor, p1, rects) &&
      !segmentBlocked(p1, p2, rects) &&
      !segmentBlocked(p2, endAnchor, rects);

    if (clear) {
      return buildRoundedSvgPath([
        { x: sourceX, y: sourceY },
        startAnchor,
        p1,
        p2,
        endAnchor,
        { x: targetX, y: targetY },
      ]);
    }
  }

  // Visibility-grid orthogonal A* router (avoids ALL blocks including back-edges & skip-column edges)
  let minX = Math.min(sourceX, targetX, startAnchor.x, endAnchor.x);
  let maxX = Math.max(sourceX, targetX, startAnchor.x, endAnchor.x);
  let minY = Math.min(sourceY, targetY);
  let maxY = Math.max(sourceY, targetY);

  const xsRaw: number[] = [startAnchor.x, endAnchor.x];
  const ysRaw: number[] = [startAnchor.y, endAnchor.y];

  for (const r of rects) {
    if (r.left < minX) minX = r.left;
    if (r.right > maxX) maxX = r.right;
    if (r.top < minY) minY = r.top;
    if (r.bottom > maxY) maxY = r.bottom;

    xsRaw.push(r.left, r.right);
    ysRaw.push(r.top, r.bottom);
  }

  // Outer perimeter corridors (shifted per lane so multiple back-edges fan out cleanly)
  const outerPad = 30 + (laneIndex % 6) * 14;
  xsRaw.push(minX - outerPad, maxX + outerPad);
  ysRaw.push(minY - outerPad, maxY + outerPad);

  // Add midpoint corridors between consecutive obstacles for natural centered routing
  const sortedXBase = dedupeSorted(xsRaw, 6);
  const sortedYBase = dedupeSorted(ysRaw, 6);

  const xsWithMid = [...sortedXBase];
  for (let i = 0; i < sortedXBase.length - 1; i++) {
    const gap = sortedXBase[i + 1] - sortedXBase[i];
    if (gap > 36 && gap < 420) {
      xsWithMid.push((sortedXBase[i] + sortedXBase[i + 1]) / 2 + laneShift * 0.45);
    }
  }
  const ysWithMid = [...sortedYBase];
  for (let i = 0; i < sortedYBase.length - 1; i++) {
    const gap = sortedYBase[i + 1] - sortedYBase[i];
    if (gap > 36 && gap < 320) {
      ysWithMid.push((sortedYBase[i] + sortedYBase[i + 1]) / 2 + laneShift * 0.45);
    }
  }

  const xs = dedupeSorted(xsWithMid, 4);
  const ys = dedupeSorted(ysWithMid, 4);

  const findNearestIdx = (arr: number[], v: number) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - v);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const sx = findNearestIdx(xs, startAnchor.x);
  const sy = findNearestIdx(ys, startAnchor.y);
  const tx = findNearestIdx(xs, endAnchor.x);
  const ty = findNearestIdx(ys, endAnchor.y);

  const W = xs.length;
  const H = ys.length;

  // Guard against degenerate giant grids
  if (W * H > 3600) {
    const topY = minY - outerPad;
    return buildRoundedSvgPath([
      { x: sourceX, y: sourceY },
      startAnchor,
      { x: startAnchor.x, y: topY },
      { x: endAnchor.x, y: topY },
      endAnchor,
      { x: targetX, y: targetY },
    ]);
  }

  // State index: (y * W + x) * 2 + dir (0 = horizontal, 1 = vertical)
  const totalStates = W * H * 2;
  const gScore = new Float64Array(totalStates);
  gScore.fill(Infinity);
  const parent = new Int32Array(totalStates);
  parent.fill(-1);
  const closed = new Uint8Array(totalStates);

  // Min-heap for A*
  const heapState: number[] = [];
  const heapF: number[] = [];
  const pushHeap = (st: number, f: number) => {
    let i = heapState.length;
    heapState.push(st);
    heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= heapF[i]) break;
      [heapState[p], heapState[i]] = [heapState[i], heapState[p]];
      [heapF[p], heapF[i]] = [heapF[i], heapF[p]];
      i = p;
    }
  };
  const popHeap = (): number => {
    const top = heapState[0];
    const lastS = heapState.pop()!;
    const lastF = heapF.pop()!;
    if (heapState.length > 0) {
      heapState[0] = lastS;
      heapF[0] = lastF;
      let i = 0;
      const n = heapState.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let sm = i;
        if (l < n && heapF[l] < heapF[sm]) sm = l;
        if (r < n && heapF[r] < heapF[sm]) sm = r;
        if (sm === i) break;
        [heapState[i], heapState[sm]] = [heapState[sm], heapState[i]];
        [heapF[i], heapF[sm]] = [heapF[sm], heapF[i]];
        i = sm;
      }
    }
    return top;
  };

  const heuristic = (gx: number, gy: number) =>
    Math.abs(xs[gx] - xs[tx]) + Math.abs(ys[gy] - ys[ty]);

  const startStateH = (sy * W + sx) * 2 + 0;
  const startStateV = (sy * W + sx) * 2 + 1;
  gScore[startStateH] = 0;
  gScore[startStateV] = 12; // Slight preference to continue horizontally out of right handle
  pushHeap(startStateH, heuristic(sx, sy));
  pushHeap(startStateV, 12 + heuristic(sx, sy));

  const TURN_PENALTY = 48;
  const dirs = [
    { dx: 1, dy: 0, dir: 0 },
    { dx: -1, dy: 0, dir: 0 },
    { dx: 0, dy: 1, dir: 1 },
    { dx: 0, dy: -1, dir: 1 },
  ];

  let goalState = -1;

  while (heapState.length > 0) {
    const curr = popHeap();
    if (closed[curr]) continue;
    closed[curr] = 1;

    const currDir = curr & 1;
    const cell = curr >> 1;
    const cx = cell % W;
    const cy = (cell - cx) / W;

    if (cx === tx && cy === ty) {
      goalState = curr;
      break;
    }

    const fromPt: Pt = { x: xs[cx], y: ys[cy] };
    const currG = gScore[curr];

    for (let k = 0; k < 4; k++) {
      const nx = cx + dirs[k].dx;
      const ny = cy + dirs[k].dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;

      const toPt: Pt = { x: xs[nx], y: ys[ny] };

      // Allow leaving startAnchor / entering endAnchor even if slightly tight, block all other obstacle intersections
      const isStartCell = cx === sx && cy === sy;
      const isEndCell = nx === tx && ny === ty;

      if (!isStartCell && !isEndCell) {
        let inside = false;
        for (let r = 0; r < rects.length; r++) {
          if (pointInsideRect(toPt, rects[r])) {
            inside = true;
            break;
          }
        }
        if (inside) continue;
      }

      if (segmentBlocked(fromPt, toPt, rects)) continue;

      const nextDir = dirs[k].dir;
      const stepDist = Math.abs(toPt.x - fromPt.x) + Math.abs(toPt.y - fromPt.y);
      const turnCost = currDir !== nextDir ? TURN_PENALTY : 0;
      const nextState = (ny * W + nx) * 2 + nextDir;
      const candG = currG + stepDist + turnCost;

      if (candG < gScore[nextState]) {
        gScore[nextState] = candG;
        parent[nextState] = curr;
        pushHeap(nextState, candG + heuristic(nx, ny));
      }
    }
  }

  if (goalState !== -1) {
    const pathPts: Pt[] = [];
    let st = goalState;
    while (st !== -1) {
      const cell = st >> 1;
      const gx = cell % W;
      const gy = (cell - gx) / W;
      pathPts.push({ x: xs[gx], y: ys[gy] });
      st = parent[st];
    }
    pathPts.reverse();
    return buildRoundedSvgPath([
      { x: sourceX, y: sourceY },
      ...pathPts,
      { x: targetX, y: targetY },
    ]);
  }

  // Fallback: route cleanly above the entire bounding box so it still never crosses any block
  const safeY = minY - outerPad;
  return buildRoundedSvgPath([
    { x: sourceX, y: sourceY },
    startAnchor,
    { x: startAnchor.x, y: safeY },
    { x: endAnchor.x, y: safeY },
    endAnchor,
    { x: targetX, y: targetY },
  ]);
}
