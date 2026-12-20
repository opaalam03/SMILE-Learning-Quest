export interface MazeCellPos {
  c: number;
  r: number;
}

export interface MazeLayout {
  size: number;
  cellSize: number;
  wallT: number;
  wallH: number;
  startCol: number;
  endCol: number;
  /** vWalls[r][c] === 1 means vertical wall between (c, r) and (c+1, r) */
  vWalls: number[][];
  /** hWalls[r][c] === 1 means horizontal wall between (c, r) and (c, r+1) */
  hWalls: number[][];
  /** Shortest solvable path from start cell (startCol, size-1) to end cell (endCol, 0) */
  solutionPath: MazeCellPos[];
  /** 3 branch/dead-end cells for bonus maze coins */
  coinCells: [number, number][];
  /** Difficulty label for UI */
  difficultyLabel: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number) {
  let s = seed || 123456789;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

const MAZE_DIFFICULTY_BY_ISLAND: Record<
  string,
  { size: number; label: string; startCol: number; endCol: number; extraLoops: number }
> = {
  'smile-central': { size: 5, label: 'Level 1 · Pemula Berliku', startCol: 0, endCol: 4, extraLoops: 1 },
  'english-island': { size: 5, label: 'Latihan · Simpang Menjebak', startCol: 1, endCol: 3, extraLoops: 1 },
  'literacy-island': { size: 6, label: 'Level 2 · Cabang Buntu', startCol: 0, endCol: 5, extraLoops: 1 },
  'numeracy-island': { size: 6, label: 'Level 2 · Jalur Silang', startCol: 5, endCol: 0, extraLoops: 1 },
  'hots-island': { size: 6, label: 'Level 3 · Teka-Teki Lorong', startCol: 1, endCol: 4, extraLoops: 2 },
  'life-skill-island': { size: 6, label: 'Level 4 · Simpang Ganda', startCol: 4, endCol: 1, extraLoops: 2 },
  'harmony-island': { size: 7, label: 'Level 5 · Labirin Menengah', startCol: 0, endCol: 6, extraLoops: 2 },
  'master-island': { size: 7, label: 'Level 6 · Lorong Penipu', startCol: 6, endCol: 0, extraLoops: 2 },
  'innovation-island': { size: 7, label: 'Level 7 · Rute Berbelit', startCol: 1, endCol: 5, extraLoops: 2 },
  'summit-island': { size: 7, label: 'Level 8 · Puncak Membingungkan', startCol: 5, endCol: 2, extraLoops: 2 },
  'bonus-sky-arena': { size: 7, label: 'Level 9 · Sirkuit Rahasia', startCol: 2, endCol: 6, extraLoops: 3 },
  'bonus-galaxy-festival': { size: 7, label: 'Level 10 · Grand Master', startCol: 0, endCol: 3, extraLoops: 3 },
};

function solveMazeBfs(
  size: number,
  vWalls: number[][],
  hWalls: number[][],
  startCol: number,
  endCol: number,
): MazeCellPos[] {
  const startR = size - 1;
  const endR = 0;
  const key = (c: number, r: number) => `${c},${r}`;
  const visited = new Set<string>([key(startCol, startR)]);
  const prev = new Map<string, MazeCellPos | null>([[key(startCol, startR), null]]);
  const queue: MazeCellPos[] = [{ c: startCol, r: startR }];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.c === endCol && cur.r === endR) {
      const path: MazeCellPos[] = [];
      let node: MazeCellPos | null = cur;
      while (node) {
        path.unshift(node);
        node = prev.get(key(node.c, node.r)) ?? null;
      }
      return path;
    }

    const dirs: Array<{ dc: number; dr: number; blocked: boolean }> = [
      { dc: 1, dr: 0, blocked: cur.c >= size - 1 || vWalls[cur.r][cur.c] === 1 },
      { dc: -1, dr: 0, blocked: cur.c <= 0 || vWalls[cur.r][cur.c - 1] === 1 },
      { dc: 0, dr: 1, blocked: cur.r >= size - 1 || hWalls[cur.r][cur.c] === 1 },
      { dc: 0, dr: -1, blocked: cur.r <= 0 || hWalls[cur.r - 1][cur.c] === 1 },
    ];
    for (const d of dirs) {
      if (d.blocked) continue;
      const nc = cur.c + d.dc;
      const nr = cur.r + d.dr;
      const nk = key(nc, nr);
      if (visited.has(nk)) continue;
      visited.add(nk);
      prev.set(nk, cur);
      queue.push({ c: nc, r: nr });
    }
  }
  return [
    { c: startCol, r: startR },
    { c: endCol, r: endR },
  ];
}

function generateSingleMaze(
  islandSlug: string,
  size: number,
  startCol: number,
  endCol: number,
  extraLoops: number,
  salt: number,
): { vWalls: number[][]; hWalls: number[][]; solutionPath: MazeCellPos[] } {
  const rng = createRng(hashSeed(`${islandSlug}_maze_v2_${salt}`));

  const vWalls: number[][] = Array.from({ length: size }, () =>
    Array.from({ length: Math.max(0, size - 1) }, () => 1),
  );
  const hWalls: number[][] = Array.from({ length: Math.max(0, size - 1) }, () =>
    Array.from({ length: size }, () => 1),
  );
  const visited: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  const stack: MazeCellPos[] = [{ c: startCol, r: size - 1 }];
  visited[size - 1][startCol] = true;

  // Iterative DFS recursive backtracker with slight bias for twists/turns
  let lastDir: { dc: number; dr: number } | null = null;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const neighbors: Array<{ c: number; r: number; dc: number; dr: number }> = [];
    const dirs = [
      { dc: 1, dr: 0 },
      { dc: -1, dr: 0 },
      { dc: 0, dr: 1 },
      { dc: 0, dr: -1 },
    ];
    for (const d of dirs) {
      const nc = cur.c + d.dc;
      const nr = cur.r + d.dr;
      if (nc >= 0 && nc < size && nr >= 0 && nr < size && !visited[nr][nc]) {
        neighbors.push({ c: nc, r: nr, dc: d.dc, dr: d.dr });
      }
    }
    if (neighbors.length === 0) {
      stack.pop();
      lastDir = null;
      continue;
    }

    // Prefer turning sideways rather than going straight to create more confusing twists
    const prevDir = lastDir;
    const turning: Array<{ c: number; r: number; dc: number; dr: number }> = prevDir
      ? neighbors.filter((n) => n.dc !== prevDir.dc || n.dr !== prevDir.dr)
      : neighbors;
    const pool: Array<{ c: number; r: number; dc: number; dr: number }> =
      turning.length > 0 && rng() < 0.72 ? turning : neighbors;
    const pick: { c: number; r: number; dc: number; dr: number } =
      pool[Math.floor(rng() * pool.length)];

    if (pick.dc === 1) vWalls[cur.r][cur.c] = 0;
    else if (pick.dc === -1) vWalls[cur.r][pick.c] = 0;
    else if (pick.dr === 1) hWalls[cur.r][cur.c] = 0;
    else if (pick.dr === -1) hWalls[pick.r][cur.c] = 0;

    visited[pick.r][pick.c] = true;
    lastDir = { dc: pick.dc, dr: pick.dr };
    stack.push({ c: pick.c, r: pick.r });
  }

  // Open a couple of extra interior passages to form deceptive loops/crossroads
  let opened = 0;
  let guard = 0;
  while (opened < extraLoops && guard < 120) {
    guard++;
    const vertical = rng() < 0.5;
    if (vertical) {
      const r = Math.floor(rng() * size);
      const c = Math.floor(rng() * (size - 1));
      if (vWalls[r][c] === 1) {
        // Only open if it doesn't sit directly along the edge row connecting start/end too trivially
        vWalls[r][c] = 0;
        opened++;
      }
    } else {
      const r = Math.floor(rng() * (size - 1));
      const c = Math.floor(rng() * size);
      if (hWalls[r][c] === 1) {
        hWalls[r][c] = 0;
        opened++;
      }
    }
  }

  const solutionPath = solveMazeBfs(size, vWalls, hWalls, startCol, endCol);
  return { vWalls, hWalls, solutionPath };
}

const layoutCache = new Map<string, MazeLayout>();

export function getMazeLayoutForIsland(islandSlug: string): MazeLayout {
  const cached = layoutCache.get(islandSlug);
  if (cached) return cached;

  const cfg = MAZE_DIFFICULTY_BY_ISLAND[islandSlug] || MAZE_DIFFICULTY_BY_ISLAND['smile-central'];
  const { size, label, startCol, endCol, extraLoops } = cfg;

  // Keep total physical footprint within ~15.2m so it fits identically on every island base (15.6m)
  const cellSize = size === 5 ? 2.8 : size === 6 ? 2.4 : 2.12;
  const wallT = size === 5 ? 0.56 : size === 6 ? 0.44 : 0.36;
  const wallH = size >= 7 ? 2.7 : size === 6 ? 2.55 : 2.4;

  // Pick the longest winding candidate out of 12 seeds so every level feels genuinely challenging
  let best = generateSingleMaze(islandSlug, size, startCol, endCol, extraLoops, 1);
  for (let salt = 2; salt <= 12; salt++) {
    const candidate = generateSingleMaze(islandSlug, size, startCol, endCol, extraLoops, salt);
    if (candidate.solutionPath.length > best.solutionPath.length) {
      best = candidate;
    }
  }

  // Place 3 bonus maze coins preferentially in dead-end or off-path cells far from Start
  const onPath = new Set(best.solutionPath.map((p) => `${p.c},${p.r}`));
  const candidates: Array<{ c: number; r: number; score: number }> = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if ((c === startCol && r === size - 1) || (c === endCol && r === 0)) continue;
      let walls = 0;
      if (c === 0 || best.vWalls[r][c - 1] === 1) walls++;
      if (c === size - 1 || best.vWalls[r][c] === 1) walls++;
      if (r === 0 || best.hWalls[r - 1][c] === 1) walls++;
      if (r === size - 1 || best.hWalls[r][c] === 1) walls++;
      const distStart = Math.abs(c - startCol) + Math.abs(r - (size - 1));
      const deadEndBonus = walls >= 3 ? 10 : walls === 2 ? 4 : 0;
      const offPathBonus = onPath.has(`${c},${r}`) ? 0 : 8;
      candidates.push({ c, r, score: deadEndBonus + offPathBonus + distStart });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const coinCells: [number, number][] = [];
  for (const cand of candidates) {
    if (coinCells.length >= 3) break;
    const tooClose = coinCells.some(([cc, cr]) => Math.abs(cc - cand.c) + Math.abs(cr - cand.r) < 2);
    if (!tooClose) coinCells.push([cand.c, cand.r]);
  }
  for (const cand of candidates) {
    if (coinCells.length >= 3) break;
    if (!coinCells.some(([cc, cr]) => cc === cand.c && cr === cand.r)) {
      coinCells.push([cand.c, cand.r]);
    }
  }

  const layout: MazeLayout = {
    size,
    cellSize,
    wallT,
    wallH,
    startCol,
    endCol,
    vWalls: best.vWalls,
    hWalls: best.hWalls,
    solutionPath: best.solutionPath,
    coinCells,
    difficultyLabel: label,
  };
  layoutCache.set(islandSlug, layout);
  return layout;
}
