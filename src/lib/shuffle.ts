export interface ShuffledOptionsResult {
  options: string[];
  correctIndex: number;
  /** mapToOriginal[displayIndex] = originalCanonicalIndex */
  mapToOriginal: number[];
  /** mapFromOriginal[originalCanonicalIndex] = displayIndex */
  mapFromOriginal: number[];
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng(
  options: string[],
  correctIndex: number,
  rand: () => number,
): ShuffledOptionsResult {
  const n = options.length;
  const indices = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  const shuffled = indices.map((origIdx) => options[origIdx]);
  const mapFromOriginal = new Array<number>(n).fill(0);
  indices.forEach((origIdx, dispIdx) => {
    mapFromOriginal[origIdx] = dispIdx;
  });

  const safeCorrect =
    correctIndex >= 0 && correctIndex < n ? mapFromOriginal[correctIndex] : 0;

  return {
    options: shuffled,
    correctIndex: safeCorrect,
    mapToOriginal: indices,
    mapFromOriginal,
  };
}

/**
 * Deterministically shuffles multiple-choice options based on a seed key
 * (e.g., `${userId}:${questionId}`), so server GET and POST compute the exact
 * same option order per player while never leaving all answers at A.
 */
export function shuffleOptionsDeterministic(
  options: string[],
  correctIndex: number,
  seedKey: string,
): ShuffledOptionsResult {
  const rng = createMulberry32(hashSeed(seedKey));
  return shuffleWithRng(options, correctIndex, rng);
}

/**
 * Randomly shuffles multiple-choice options at runtime using Math.random().
 */
export function shuffleOptionsRandom(
  options: string[],
  correctIndex: number,
): ShuffledOptionsResult {
  return shuffleWithRng(options, correctIndex, Math.random);
}
