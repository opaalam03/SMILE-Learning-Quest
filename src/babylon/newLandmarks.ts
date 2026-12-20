import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { InteractiveHotspot, PlatformCollider } from './islandScenes';

export interface IslandLandmarkConfig {
  hasPlayground: boolean;
  hasReadingCorner: boolean;
  hasObservatory: boolean;
  hasZoo: boolean;
  hasSportsHall: boolean;
}

export const OBSERVATORY_ISLANDS = new Set<string>([
  'hots-island',
  'innovation-island',
  'summit-island',
  'bonus-galaxy-festival',
]);

export const ZOO_ISLANDS = new Set<string>([
  'literacy-island',
  'harmony-island',
  'life-skill-island',
  'english-island',
]);

export const SPORTS_HALL_ISLANDS = new Set<string>([
  'smile-central',
  'numeracy-island',
  'master-island',
  'bonus-sky-arena',
]);

export function getIslandLandmarkConfig(islandSlug: string): IslandLandmarkConfig {
  return {
    hasPlayground: true,
    hasReadingCorner: true,
    hasObservatory: OBSERVATORY_ISLANDS.has(islandSlug),
    hasZoo: ZOO_ISLANDS.has(islandSlug),
    hasSportsHall: SPORTS_HALL_ISLANDS.has(islandSlug),
  };
}

export function getIslandSpecialFacilityBadges(islandSlug: string): string[] {
  const badges: string[] = [];
  if (OBSERVATORY_ISLANDS.has(islandSlug)) badges.push('Observatorium');
  if (ZOO_ISLANDS.has(islandSlug)) badges.push('Kebun Binatang');
  if (SPORTS_HALL_ISLANDS.has(islandSlug)) badges.push('GOR');
  return badges;
}

function makeMat(
  scene: Scene,
  name: string,
  hex: string,
  emissiveHex?: string,
  alpha = 1,
): StandardMaterial {
  const key = `lm_${name}_${hex}_${emissiveHex || ''}_${alpha}`;
  const existing = scene.getMaterialByName(key) as StandardMaterial | null;
  if (existing) return existing;
  const m = new StandardMaterial(key, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.18, 0.18, 0.18);
  if (emissiveHex) {
    m.emissiveColor = Color3.FromHexString(emissiveHex).scale(0.35);
  }
  if (alpha < 1) m.alpha = alpha;
  return m;
}

function makeSignBoard(
  scene: Scene,
  name: string,
  title: string,
  subtitle: string,
  bgHex: string,
  textHex: string,
  width: number,
  height: number,
): Mesh {
  const texW = 512;
  const texH = 160;
  const dt = new DynamicTexture(`${name}_dt`, { width: texW, height: texH }, scene, true);
  const ctx = dt.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, texW, texH);
  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, texW - 16, texH - 16);
  ctx.fillStyle = textHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(title, texW / 2, subtitle ? 64 : texH / 2);
  if (subtitle) {
    ctx.fillStyle = '#FEF08A';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(subtitle, texW / 2, 114);
  }
  dt.update();

  const board = MeshBuilder.CreatePlane(name, { width, height, sideOrientation: Mesh.DOUBLESIDE }, scene);
  const m = new StandardMaterial(`${name}_m`, scene);
  m.diffuseTexture = dt;
  m.emissiveTexture = dt;
  m.emissiveColor = new Color3(0.45, 0.45, 0.45);
  m.specularColor = Color3.Black();
  board.material = m;
  return board;
}

function createInteractiveHalo(
  scene: Scene,
  name: string,
  x: number,
  z: number,
  radius: number,
  colorHex: string,
  parent: TransformNode,
): Mesh {
  const ring = MeshBuilder.CreateTorus(
    name,
    { diameter: radius * 2, thickness: 0.14, tessellation: 32 },
    scene,
  );
  ring.position = new Vector3(x, 0.14, z);
  ring.material = makeMat(scene, `${name}_mat`, colorHex, colorHex, 0.85);
  ring.parent = parent;
  return ring;
}

function addBoxCollider(
  platforms: PlatformCollider[],
  id: string,
  cx: number,
  cz: number,
  halfX: number,
  halfZ: number,
  height: number,
) {
  platforms.push({
    id,
    minX: cx - halfX,
    maxX: cx + halfX,
    minZ: cz - halfZ,
    maxZ: cz + halfZ,
    topY: height,
    solidHeight: height,
  });
}

function addLowFlowerPlanter(
  scene: Scene,
  prefix: string,
  px: number,
  pz: number,
  flowerHex: string,
  parent: TransformNode,
) {
  const box = MeshBuilder.CreateBox(`${prefix}_p`, { width: 1.4, height: 0.45, depth: 0.8 }, scene);
  box.position = new Vector3(px, 0.22, pz);
  box.material = makeMat(scene, 'planterWood', '#92400E');
  box.parent = parent;
  for (const fx of [-0.4, 0, 0.4]) {
    const fl = MeshBuilder.CreateSphere(`${prefix}_f_${fx}`, { diameter: 0.36, segments: 6 }, scene);
    fl.position = new Vector3(px + fx, 0.56, pz);
    fl.material = makeMat(scene, `flower_${flowerHex}`, flowerHex, flowerHex);
    fl.parent = parent;
  }
}

export interface LandmarkBuildArgs {
  scene: Scene;
  islandSlug: string;
  isEng: boolean;
  platforms: PlatformCollider[];
  hotspots: InteractiveHotspot[];
  shadowGenerator: ShadowGenerator;
  customAnimators: ((dt: number, timeAcc: number) => void)[];
  placeSpot: (
    preferred: [number, number],
    ext: { negX: number; posX: number; negZ: number; posZ: number },
    minSD?: number,
    maxSD?: number,
  ) => [number, number];
}

export function buildPlaygroundPark(
  args: LandmarkBuildArgs,
  ox: number,
  oz: number,
): InteractiveHotspot {
  const { scene, islandSlug, isEng, platforms, shadowGenerator, customAnimators } = args;
  const root = new TransformNode(`playground_${islandSlug}`, scene);
  root.position = new Vector3(ox, 0, oz);

  // Colorful rubber safety floor mat
  const floor = MeshBuilder.CreateBox('pg_floor', { width: 13.6, height: 0.16, depth: 11.4 }, scene);
  floor.position.y = 0.08;
  floor.material = makeMat(scene, 'pg_floor', '#A7F3D0');
  floor.receiveShadows = true;
  floor.parent = root;

  const innerPad = MeshBuilder.CreateBox('pg_pad', { width: 11.6, height: 0.2, depth: 9.2 }, scene);
  innerPad.position.y = 0.1;
  innerPad.material = makeMat(scene, 'pg_pad', '#FEF08A');
  innerPad.receiveShadows = true;
  innerPad.parent = root;

  // Entrance Arch + Sign
  for (const ax of [-2.4, 2.4]) {
    const post = MeshBuilder.CreateCylinder(`pg_arch_${ax}`, { diameter: 0.34, height: 4.2, tessellation: 10 }, scene);
    post.position = new Vector3(ax, 2.1, -5.2);
    post.material = makeMat(scene, 'pg_archPost', '#F97316');
    post.parent = root;
    shadowGenerator.addShadowCaster(post);
  }
  const archBar = MeshBuilder.CreateBox('pg_archBar', { width: 5.4, height: 0.38, depth: 0.38 }, scene);
  archBar.position = new Vector3(0, 4.1, -5.2);
  archBar.material = makeMat(scene, 'pg_archBar', '#0284C7');
  archBar.parent = root;

  const sign = makeSignBoard(
    scene,
    `pg_sign_${islandSlug}`,
    isEng ? 'KIDS PLAYGROUND' : 'TAMAN BERMAIN ANAK',
    isEng ? 'Slide · Wave Chute · Swing' : 'Perosotan · Luncuran · Ayunan',
    '#0284C7',
    '#FFFFFF',
    5.4,
    1.5,
  );
  sign.position = new Vector3(0, 4.85, -5.2);
  sign.parent = root;

  // 1) Classic Perosotan (Single tall red-yellow slide on left-back)
  const slideGroup = new TransformNode('pg_slide_single', scene);
  slideGroup.position = new Vector3(-3.8, 0, 1.8);
  slideGroup.parent = root;

  for (const px of [-0.9, 0.9]) {
    for (const pz of [-0.9, 0.9]) {
      const leg = MeshBuilder.CreateCylinder(`pg_sleg_${px}_${pz}`, { diameter: 0.22, height: 3.1 }, scene);
      leg.position = new Vector3(px, 1.55, pz);
      leg.material = makeMat(scene, 'pg_yellow', '#FACC15');
      leg.parent = slideGroup;
      shadowGenerator.addShadowCaster(leg);
    }
  }
  const deck = MeshBuilder.CreateBox('pg_sdeck', { width: 2.1, height: 0.24, depth: 2.1 }, scene);
  deck.position = new Vector3(0, 2.75, 0);
  deck.material = makeMat(scene, 'pg_blue', '#2563EB');
  deck.parent = slideGroup;
  shadowGenerator.addShadowCaster(deck);

  // Ladder rungs on the back
  for (let i = 0; i < 6; i++) {
    const rung = MeshBuilder.CreateBox(`pg_rung_${i}`, { width: 1.4, height: 0.12, depth: 0.18 }, scene);
    rung.position = new Vector3(0, 0.45 + i * 0.42, 1.0 + (5 - i) * 0.08);
    rung.material = makeMat(scene, 'pg_orange', '#F97316');
    rung.parent = slideGroup;
  }
  // Roof canopy
  const canopy = MeshBuilder.CreateCylinder('pg_canopy', { diameterTop: 0, diameterBottom: 3.1, height: 1.3, tessellation: 4 }, scene);
  canopy.position = new Vector3(0, 4.45, 0);
  canopy.rotation.y = Math.PI / 4;
  canopy.material = makeMat(scene, 'pg_red', '#EF4444');
  canopy.parent = slideGroup;
  shadowGenerator.addShadowCaster(canopy);
  for (const px of [-0.9, 0.9]) {
    for (const pz of [-0.9, 0.9]) {
      const topPole = MeshBuilder.CreateCylinder(`pg_tp_${px}_${pz}`, { diameter: 0.16, height: 1.25 }, scene);
      topPole.position = new Vector3(px, 3.4, pz);
      topPole.material = makeMat(scene, 'pg_white', '#F8FAFC');
      topPole.parent = slideGroup;
    }
  }
  // Angled Perosotan chute
  const chute = MeshBuilder.CreateBox('pg_chute', { width: 1.45, height: 0.16, depth: 4.4 }, scene);
  chute.position = new Vector3(0, 1.5, -2.55);
  chute.rotation.x = 0.56;
  chute.material = makeMat(scene, 'pg_red', '#EF4444');
  chute.parent = slideGroup;
  shadowGenerator.addShadowCaster(chute);
  for (const rx of [-0.72, 0.72]) {
    const rail = MeshBuilder.CreateBox(`pg_rail_${rx}`, { width: 0.14, height: 0.42, depth: 4.4 }, scene);
    rail.position = new Vector3(rx, 1.66, -2.55);
    rail.rotation.x = 0.56;
    rail.material = makeMat(scene, 'pg_yellow', '#FACC15');
    rail.parent = slideGroup;
  }

  // 2) Main Luncuran Ganda (Twin rainbow slide chute on right-back)
  const twinGroup = new TransformNode('pg_slide_twin', scene);
  twinGroup.position = new Vector3(2.8, 0, 2.2);
  twinGroup.parent = root;

  const twinDeck = MeshBuilder.CreateBox('pg_tdeck', { width: 3.4, height: 0.28, depth: 2.0 }, scene);
  twinDeck.position = new Vector3(0, 2.55, 0);
  twinDeck.material = makeMat(scene, 'pg_purple', '#7C3AED');
  twinDeck.parent = twinGroup;
  shadowGenerator.addShadowCaster(twinDeck);
  for (const px of [-1.5, 1.5]) {
    for (const pz of [-0.85, 0.85]) {
      const leg = MeshBuilder.CreateCylinder(`pg_tleg_${px}_${pz}`, { diameter: 0.24, height: 2.6 }, scene);
      leg.position = new Vector3(px, 1.3, pz);
      leg.material = makeMat(scene, 'pg_white', '#F8FAFC');
      leg.parent = twinGroup;
    }
  }
  const laneA = MeshBuilder.CreateBox('pg_laneA', { width: 1.32, height: 0.16, depth: 4.3 }, scene);
  laneA.position = new Vector3(-0.78, 1.4, -2.45);
  laneA.rotation.x = 0.54;
  laneA.material = makeMat(scene, 'pg_cyan', '#06B6D4');
  laneA.parent = twinGroup;
  shadowGenerator.addShadowCaster(laneA);

  const laneB = MeshBuilder.CreateBox('pg_laneB', { width: 1.32, height: 0.16, depth: 4.3 }, scene);
  laneB.position = new Vector3(0.78, 1.4, -2.45);
  laneB.rotation.x = 0.54;
  laneB.material = makeMat(scene, 'pg_orange', '#F97316');
  laneB.parent = twinGroup;
  shadowGenerator.addShadowCaster(laneB);

  for (const rx of [-1.5, 0, 1.5]) {
    const rail = MeshBuilder.CreateBox(`pg_trail_${rx}`, { width: 0.14, height: 0.36, depth: 4.3 }, scene);
    rail.position = new Vector3(rx, 1.58, -2.45);
    rail.rotation.x = 0.54;
    rail.material = makeMat(scene, 'pg_yellow', '#FACC15');
    rail.parent = twinGroup;
  }
  const landingMat = MeshBuilder.CreateBox('pg_lmat', { width: 3.6, height: 0.14, depth: 1.6 }, scene);
  landingMat.position = new Vector3(0, 0.16, -4.6);
  landingMat.material = makeMat(scene, 'pg_green', '#10B981');
  landingMat.parent = twinGroup;

  // 3) Double Swing Set (Ayunan) with animated swinging seats
  const swingGroup = new TransformNode('pg_swings', scene);
  swingGroup.position = new Vector3(-0.6, 0, -1.6);
  swingGroup.parent = root;

  for (const sx of [-2.0, 2.0]) {
    const p1 = MeshBuilder.CreateCylinder(`pg_swp1_${sx}`, { diameter: 0.2, height: 3.3 }, scene);
    p1.position = new Vector3(sx, 1.5, -0.65);
    p1.rotation.x = 0.28;
    p1.material = makeMat(scene, 'pg_teal', '#0D9488');
    p1.parent = swingGroup;
    const p2 = MeshBuilder.CreateCylinder(`pg_swp2_${sx}`, { diameter: 0.2, height: 3.3 }, scene);
    p2.position = new Vector3(sx, 1.5, 0.65);
    p2.rotation.x = -0.28;
    p2.material = makeMat(scene, 'pg_teal', '#0D9488');
    p2.parent = swingGroup;
  }
  const topBar = MeshBuilder.CreateCylinder('pg_swbar', { diameter: 0.22, height: 4.4 }, scene);
  topBar.position = new Vector3(0, 2.95, 0);
  topBar.rotation.z = Math.PI / 2;
  topBar.material = makeMat(scene, 'pg_yellow', '#FACC15');
  topBar.parent = swingGroup;
  shadowGenerator.addShadowCaster(topBar);

  const swingPivots: TransformNode[] = [];
  for (const [idx, sx] of [-0.85, 0.85].entries()) {
    const pivot = new TransformNode(`pg_swpivot_${idx}`, scene);
    pivot.position = new Vector3(sx, 2.95, 0);
    pivot.parent = swingGroup;
    for (const cx of [-0.32, 0.32]) {
      const chain = MeshBuilder.CreateCylinder(`pg_swc_${idx}_${cx}`, { diameter: 0.06, height: 2.1 }, scene);
      chain.position = new Vector3(cx, -1.05, 0);
      chain.material = makeMat(scene, 'pg_metal', '#475569');
      chain.parent = pivot;
    }
    const seat = MeshBuilder.CreateBox(`pg_sws_${idx}`, { width: 0.86, height: 0.12, depth: 0.45 }, scene);
    seat.position = new Vector3(0, -2.12, 0);
    seat.material = makeMat(scene, idx === 0 ? 'pg_pink' : 'pg_blue', idx === 0 ? '#EC4899' : '#3B82F6');
    seat.parent = pivot;
    swingPivots.push(pivot);
  }

  // 4) Seesaw (Jungkat-Jungkit) with animated gentle rocking
  const seesawBase = MeshBuilder.CreateBox('pg_ssbase', { width: 0.5, height: 0.65, depth: 0.6 }, scene);
  seesawBase.position = new Vector3(3.4, 0.35, -3.2);
  seesawBase.material = makeMat(scene, 'pg_metal', '#475569');
  seesawBase.parent = root;

  const seesawPivot = new TransformNode('pg_sspivot', scene);
  seesawPivot.position = new Vector3(3.4, 0.72, -3.2);
  seesawPivot.parent = root;
  const seesawPlank = MeshBuilder.CreateBox('pg_ssplank', { width: 3.4, height: 0.14, depth: 0.46 }, scene);
  seesawPlank.material = makeMat(scene, 'pg_orange', '#F97316');
  seesawPlank.parent = seesawPivot;
  for (const sx of [-1.45, 1.45]) {
    const grip = MeshBuilder.CreateBox(`pg_ssg_${sx}`, { width: 0.36, height: 0.34, depth: 0.42 }, scene);
    grip.position = new Vector3(sx, 0.2, 0);
    grip.material = makeMat(scene, 'pg_yellow', '#FACC15');
    grip.parent = seesawPivot;
  }

  // Corner flower planters & park benches
  addLowFlowerPlanter(scene, `pg_fl1_${islandSlug}`, -5.8, -4.6, '#EC4899', root);
  addLowFlowerPlanter(scene, `pg_fl2_${islandSlug}`, 5.8, -4.6, '#F59E0B', root);
  addLowFlowerPlanter(scene, `pg_fl3_${islandSlug}`, -5.8, 4.6, '#3B82F6', root);
  addLowFlowerPlanter(scene, `pg_fl4_${islandSlug}`, 5.8, 4.6, '#A855F7', root);

  for (const bx of [-5.2, 5.2]) {
    const bench = MeshBuilder.CreateBox(`pg_bench_${bx}`, { width: 0.65, height: 0.46, depth: 2.2 }, scene);
    bench.position = new Vector3(bx, 0.35, -1.2);
    bench.material = makeMat(scene, 'pg_wood', '#92400E');
    bench.parent = root;
  }

  // Soft colliders around slide towers so players don't walk inside the pillars
  addBoxCollider(platforms, `pg_col_slide_${islandSlug}`, ox - 3.8, oz + 1.8, 1.2, 1.2, 3.0);
  addBoxCollider(platforms, `pg_col_twin_${islandSlug}`, ox + 2.8, oz + 2.2, 1.8, 1.1, 2.8);

  createInteractiveHalo(scene, `pg_halo_${islandSlug}`, 0, -4.2, 1.9, '#10B981', root);

  customAnimators.push((_dt, timeAcc) => {
    swingPivots.forEach((p, i) => {
      p.rotation.x = Math.sin(timeAcc * 2.1 + i * Math.PI * 0.85) * 0.42;
    });
    seesawPivot.rotation.z = Math.sin(timeAcc * 1.45) * 0.2;
  });

  return {
    id: `playground_${islandSlug}`,
    kind: 'playground',
    label: isEng ? 'Kids Playground' : 'Taman Bermain Anak',
    sublabel: isEng
      ? 'Play on Slide, Twin Chute, Swing & Seesaw!'
      : 'Perosotan, Main Luncuran, Ayunan & Jungkat-Jungkit',
    position: new Vector3(ox, 0, oz - 4.2),
    radius: 5.5,
    mesh: root,
  };
}

export function buildReadingCorner(
  args: LandmarkBuildArgs,
  ox: number,
  oz: number,
): InteractiveHotspot {
  const { scene, islandSlug, isEng, platforms, shadowGenerator } = args;
  const root = new TransformNode(`reading_corner_${islandSlug}`, scene);
  root.position = new Vector3(ox, 0, oz);

  // Wooden deck base
  const deck = MeshBuilder.CreateBox('rc_deck', { width: 8.6, height: 0.24, depth: 7.4 }, scene);
  deck.position.y = 0.12;
  deck.material = makeMat(scene, 'rc_deck', '#D97706');
  deck.receiveShadows = true;
  deck.parent = root;

  // Gazebo posts
  for (const px of [-3.6, 3.6]) {
    for (const pz of [-3.0, 3.0]) {
      const post = MeshBuilder.CreateCylinder(`rc_post_${px}_${pz}`, { diameter: 0.34, height: 3.6 }, scene);
      post.position = new Vector3(px, 1.9, pz);
      post.material = makeMat(scene, 'rc_post', '#78350F');
      post.parent = root;
      shadowGenerator.addShadowCaster(post);
    }
  }
  // Pitched cozy roof
  const roof = MeshBuilder.CreateCylinder('rc_roof', { diameterTop: 0, diameterBottom: 11.4, height: 2.3, tessellation: 4 }, scene);
  roof.position.y = 4.75;
  roof.rotation.y = Math.PI / 4;
  roof.material = makeMat(scene, 'rc_roof', '#0F766E');
  roof.parent = root;
  shadowGenerator.addShadowCaster(roof);

  // Hanging lantern bulb
  const lamp = MeshBuilder.CreateSphere('rc_lamp', { diameter: 0.65, segments: 10 }, scene);
  lamp.position = new Vector3(0, 3.3, 0);
  lamp.material = makeMat(scene, 'rc_lamp', '#FEF08A', '#FACC15');
  lamp.parent = root;

  // Signboard
  const sign = makeSignBoard(
    scene,
    `rc_sign_${islandSlug}`,
    isEng ? 'READING CORNER' : 'POJOK BACA',
    isEng ? 'Books · Magazines · Newspapers' : 'Buku · Majalah · Koran · Cerpen',
    '#0F766E',
    '#FFFFFF',
    5.0,
    1.45,
  );
  sign.position = new Vector3(0, 3.45, -3.2);
  sign.parent = root;

  // Bookshelf filled with colorful books at the back
  const shelf = MeshBuilder.CreateBox('rc_shelf', { width: 4.8, height: 2.3, depth: 0.65 }, scene);
  shelf.position = new Vector3(0, 1.35, 2.55);
  shelf.material = makeMat(scene, 'rc_woodDark', '#78350F');
  shelf.parent = root;
  const bookColors = ['#EF4444', '#3B82F6', '#FACC15', '#10B981', '#EC4899', '#8B5CF6', '#F97316'];
  for (let row = 0; row < 3; row++) {
    for (let b = 0; b < 9; b++) {
      const book = MeshBuilder.CreateBox(`rc_b_${row}_${b}`, { width: 0.36, height: 0.48, depth: 0.44 }, scene);
      book.position = new Vector3(-1.9 + b * 0.47, 0.72 + row * 0.65, 2.42);
      book.material = makeMat(scene, `rc_bm_${b}`, bookColors[(row * 3 + b) % bookColors.length]);
      book.parent = root;
    }
  }

  // Low reading table with open book & newspaper
  const table = MeshBuilder.CreateBox('rc_table', { width: 2.6, height: 0.55, depth: 1.5 }, scene);
  table.position = new Vector3(0, 0.5, 0);
  table.material = makeMat(scene, 'rc_table', '#FEF3C7');
  table.parent = root;

  const openBook = MeshBuilder.CreateBox('rc_obook', { width: 0.75, height: 0.08, depth: 0.5 }, scene);
  openBook.position = new Vector3(-0.55, 0.82, 0);
  openBook.material = makeMat(scene, 'rc_page', '#FFFFFF');
  openBook.parent = root;

  const newspaper = MeshBuilder.CreateBox('rc_news', { width: 0.85, height: 0.06, depth: 0.6 }, scene);
  newspaper.position = new Vector3(0.6, 0.81, 0.1);
  newspaper.rotation.y = 0.25;
  newspaper.material = makeMat(scene, 'rc_news', '#E2E8F0');
  newspaper.parent = root;

  // Colorful cushions / beanbags
  const cushionColors = ['#F43F5E', '#3B82F6', '#FACC15', '#10B981'];
  const cushionSpots: [number, number][] = [
    [-2.0, -0.3],
    [2.0, -0.3],
    [-1.4, -1.5],
    [1.4, -1.5],
  ];
  cushionSpots.forEach(([cx, cz], i) => {
    const cush = MeshBuilder.CreateCylinder(`rc_cush_${i}`, { diameter: 0.95, height: 0.32, tessellation: 14 }, scene);
    cush.position = new Vector3(cx, 0.36, cz);
    cush.material = makeMat(scene, `rc_cm_${i}`, cushionColors[i]);
    cush.parent = root;
  });

  addBoxCollider(platforms, `rc_col_shelf_${islandSlug}`, ox, oz + 2.55, 2.5, 0.45, 2.4);
  createInteractiveHalo(scene, `rc_halo_${islandSlug}`, 0, -3.2, 1.8, '#14B8A6', root);

  return {
    id: `reading_corner_${islandSlug}`,
    kind: 'reading_corner',
    label: isEng ? 'Reading Corner' : 'Pojok Baca',
    sublabel: isEng
      ? 'Read Books, Magazines, Newspapers & Short Stories'
      : 'Singgah membaca Buku, Majalah, Surat Kabar & Cerpen',
    position: new Vector3(ox, 0, oz - 2.6),
    radius: 5.0,
    mesh: root,
  };
}

export function buildObservatoryBuilding(
  args: LandmarkBuildArgs,
  ox: number,
  oz: number,
): InteractiveHotspot {
  const { scene, islandSlug, isEng, platforms, shadowGenerator, customAnimators } = args;
  const root = new TransformNode(`observatory_${islandSlug}`, scene);
  root.position = new Vector3(ox, 0, oz);

  // Circular stone plinth
  const base = MeshBuilder.CreateCylinder('obs_base', { diameter: 10.6, height: 0.5, tessellation: 24 }, scene);
  base.position.y = 0.25;
  base.material = makeMat(scene, 'obs_stone', '#CBD5E1');
  base.receiveShadows = true;
  base.parent = root;

  // Main cylindrical white tower
  const tower = MeshBuilder.CreateCylinder('obs_tower', { diameter: 8.6, height: 7.4, tessellation: 24 }, scene);
  tower.position.y = 4.2;
  tower.material = makeMat(scene, 'obs_wall', '#F1F5F9');
  tower.parent = root;
  shadowGenerator.addShadowCaster(tower);

  // Navy trim bands
  for (const ty of [1.2, 4.4, 7.6]) {
    const band = MeshBuilder.CreateTorus(`obs_band_${ty}`, { diameter: 8.75, thickness: 0.28, tessellation: 28 }, scene);
    band.position.y = ty;
    band.material = makeMat(scene, 'obs_navy', '#1E3A8A');
    band.parent = root;
  }

  // Glowing astronomy windows
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    if (Math.sin(ang) < -0.7) continue; // keep front door clear
    const win = MeshBuilder.CreateBox(`obs_win_${i}`, { width: 1.0, height: 1.4, depth: 0.25 }, scene);
    win.position = new Vector3(Math.cos(ang) * 4.28, 5.8, Math.sin(ang) * 4.28);
    win.rotation.y = -ang + Math.PI / 2;
    win.material = makeMat(scene, 'obs_win', '#38BDF8', '#0284C7');
    win.parent = root;
  }

  // Rotating dome + telescope pivot
  const domePivot = new TransformNode('obs_domePivot', scene);
  domePivot.position = new Vector3(0, 7.9, 0);
  domePivot.parent = root;

  const dome = MeshBuilder.CreateSphere(
    'obs_dome',
    { diameter: 8.7, slice: 0.55, segments: 20 },
    scene,
  );
  dome.material = makeMat(scene, 'obs_dome', '#94A3B8');
  dome.parent = domePivot;
  shadowGenerator.addShadowCaster(dome);

  // Dark slit stripe
  const slit = MeshBuilder.CreateBox('obs_slit', { width: 1.45, height: 3.4, depth: 4.5 }, scene);
  slit.position = new Vector3(0, 2.2, -2.0);
  slit.material = makeMat(scene, 'obs_slit', '#0F172A');
  slit.parent = domePivot;

  // Big Telescope barrel angled up toward the stars
  const scope = MeshBuilder.CreateCylinder(
    'obs_scope',
    { diameterTop: 0.95, diameterBottom: 1.25, height: 5.8, tessellation: 14 },
    scene,
  );
  scope.position = new Vector3(0, 3.0, -3.5);
  scope.rotation.x = -0.92;
  scope.material = makeMat(scene, 'obs_scope', '#E2E8F0');
  scope.parent = domePivot;

  const lensRing = MeshBuilder.CreateTorus('obs_lens', { diameter: 0.98, thickness: 0.14, tessellation: 16 }, scene);
  lensRing.position = new Vector3(0, 4.75, -5.85);
  lensRing.rotation.x = 0.65;
  lensRing.material = makeMat(scene, 'obs_brass', '#F59E0B', '#D97706');
  lensRing.parent = domePivot;

  // Entrance door & sign
  const door = MeshBuilder.CreateBox('obs_door', { width: 2.2, height: 2.8, depth: 0.5 }, scene);
  door.position = new Vector3(0, 1.75, -4.35);
  door.material = makeMat(scene, 'obs_door', '#0284C7', '#0369A1');
  door.parent = root;

  const sign = makeSignBoard(
    scene,
    `obs_sign_${islandSlug}`,
    isEng ? 'SPACE OBSERVATORY' : 'OBSERVATORIUM ANTARIKSA',
    isEng ? 'Telescope · Planets · Stars' : 'Teropong Bintang & Tata Surya',
    '#1E1B4B',
    '#FFFFFF',
    5.8,
    1.55,
  );
  sign.position = new Vector3(0, 4.0, -4.65);
  sign.parent = root;

  addBoxCollider(platforms, `obs_col_${islandSlug}`, ox, oz, 4.4, 4.4, 8.0);
  createInteractiveHalo(scene, `obs_halo_${islandSlug}`, 0, -5.4, 2.0, '#6366F1', root);

  customAnimators.push((_dt, timeAcc) => {
    domePivot.rotation.y = Math.sin(timeAcc * 0.25) * 0.55;
  });

  return {
    id: `observatory_${islandSlug}`,
    kind: 'observatory',
    label: isEng ? 'Space Observatory' : 'Gedung Teropong Antariksa',
    sublabel: isEng
      ? 'Observe Moon, Planets & Galaxies through the Telescope!'
      : 'Teropong Bulan, Planet, Saturnus & Bintang Antariksa',
    position: new Vector3(ox, 0, oz - 5.4),
    radius: 5.5,
    mesh: root,
  };
}

export function buildZooZone(
  args: LandmarkBuildArgs,
  ox: number,
  oz: number,
): InteractiveHotspot {
  const { scene, islandSlug, isEng, platforms, shadowGenerator, customAnimators } = args;
  const root = new TransformNode(`zoo_${islandSlug}`, scene);
  root.position = new Vector3(ox, 0, oz);

  // Lush grass base + central walkway
  const lawn = MeshBuilder.CreateBox('zoo_lawn', { width: 15.2, height: 0.16, depth: 12.6 }, scene);
  lawn.position.y = 0.08;
  lawn.material = makeMat(scene, 'zoo_grass', '#4ADE80');
  lawn.receiveShadows = true;
  lawn.parent = root;

  const path = MeshBuilder.CreateBox('zoo_path', { width: 2.8, height: 0.19, depth: 12.2 }, scene);
  path.position.y = 0.095;
  path.material = makeMat(scene, 'zoo_sand', '#FDE68A');
  path.parent = root;

  // Scenic mini pond
  const pond = MeshBuilder.CreateCylinder('zoo_pond', { diameter: 3.8, height: 0.22, tessellation: 18 }, scene);
  pond.position = new Vector3(4.5, 0.11, -2.5);
  pond.material = makeMat(scene, 'zoo_water', '#38BDF8', '#0284C7');
  pond.parent = root;

  // Entrance timber arch & sign
  for (const ax of [-2.4, 2.4]) {
    const p = MeshBuilder.CreateCylinder(`zoo_ap_${ax}`, { diameter: 0.42, height: 4.4 }, scene);
    p.position = new Vector3(ax, 2.2, -6.0);
    p.material = makeMat(scene, 'zoo_wood', '#78350F');
    p.parent = root;
    shadowGenerator.addShadowCaster(p);
  }
  const sign = makeSignBoard(
    scene,
    `zoo_sign_${islandSlug}`,
    isEng ? 'ISLAND ZOO' : 'KEBUN BINATANG',
    isEng ? 'Birds · Giraffe · Elephant · Lion' : 'Burung · Jerapah · Gajah · Singa',
    '#15803D',
    '#FFFFFF',
    5.6,
    1.55,
  );
  sign.position = new Vector3(0, 4.4, -6.0);
  sign.parent = root;

  // Perimeter low wooden fence rails
  const fenceBack = MeshBuilder.CreateBox('zoo_fb', { width: 15.0, height: 1.0, depth: 0.24 }, scene);
  fenceBack.position = new Vector3(0, 0.58, 6.2);
  fenceBack.material = makeMat(scene, 'zoo_fence', '#92400E');
  fenceBack.parent = root;
  for (const fx of [-7.4, 7.4]) {
    const side = MeshBuilder.CreateBox(`zoo_fs_${fx}`, { width: 0.24, height: 1.0, depth: 12.4 }, scene);
    side.position = new Vector3(fx, 0.58, 0);
    side.material = makeMat(scene, 'zoo_fence', '#92400E');
    side.parent = root;
  }

  // 1) Giraffe (Jerapah) — tall golden body with long neck
  const giraffe = new TransformNode('zoo_giraffe', scene);
  giraffe.position = new Vector3(-4.5, 0, 2.4);
  giraffe.parent = root;
  const gBody = MeshBuilder.CreateBox('zg_body', { width: 1.1, height: 1.0, depth: 2.0 }, scene);
  gBody.position.y = 2.05;
  gBody.material = makeMat(scene, 'zg_fur', '#F59E0B');
  gBody.parent = giraffe;
  shadowGenerator.addShadowCaster(gBody);
  for (const lx of [-0.36, 0.36]) {
    for (const lz of [-0.7, 0.7]) {
      const leg = MeshBuilder.CreateCylinder(`zg_l_${lx}_${lz}`, { diameter: 0.22, height: 1.8 }, scene);
      leg.position = new Vector3(lx, 0.9, lz);
      leg.material = makeMat(scene, 'zg_fur', '#F59E0B');
      leg.parent = giraffe;
    }
  }
  const gNeckPivot = new TransformNode('zg_npivot', scene);
  gNeckPivot.position = new Vector3(0, 2.4, -0.75);
  gNeckPivot.parent = giraffe;
  const gNeck = MeshBuilder.CreateCylinder('zg_neck', { diameterTop: 0.36, diameterBottom: 0.52, height: 2.6 }, scene);
  gNeck.position = new Vector3(0, 1.25, -0.25);
  gNeck.rotation.x = 0.18;
  gNeck.material = makeMat(scene, 'zg_fur', '#F59E0B');
  gNeck.parent = gNeckPivot;
  const gHead = MeshBuilder.CreateBox('zg_head', { width: 0.45, height: 0.42, depth: 0.8 }, scene);
  gHead.position = new Vector3(0, 2.55, -0.65);
  gHead.material = makeMat(scene, 'zg_spot', '#B45309');
  gHead.parent = gNeckPivot;

  // 2) Elephant (Gajah) — stout grey body, big ears, tusks, swinging trunk
  const elephant = new TransformNode('zoo_elephant', scene);
  elephant.position = new Vector3(4.2, 0, 2.6);
  elephant.parent = root;
  const eBody = MeshBuilder.CreateBox('ze_body', { width: 1.9, height: 1.55, depth: 2.4 }, scene);
  eBody.position.y = 1.65;
  eBody.material = makeMat(scene, 'ze_grey', '#64748B');
  eBody.parent = elephant;
  shadowGenerator.addShadowCaster(eBody);
  for (const lx of [-0.62, 0.62]) {
    for (const lz of [-0.75, 0.75]) {
      const leg = MeshBuilder.CreateCylinder(`ze_l_${lx}_${lz}`, { diameter: 0.48, height: 1.1 }, scene);
      leg.position = new Vector3(lx, 0.55, lz);
      leg.material = makeMat(scene, 'ze_grey', '#64748B');
      leg.parent = elephant;
    }
  }
  const eHead = MeshBuilder.CreateSphere('ze_head', { diameter: 1.35, segments: 10 }, scene);
  eHead.position = new Vector3(0, 2.15, -1.35);
  eHead.material = makeMat(scene, 'ze_grey', '#64748B');
  eHead.parent = elephant;
  for (const ex of [-0.85, 0.85]) {
    const ear = MeshBuilder.CreateBox(`ze_ear_${ex}`, { width: 0.75, height: 1.1, depth: 0.14 }, scene);
    ear.position = new Vector3(ex, 2.2, -1.15);
    ear.material = makeMat(scene, 'ze_ear', '#475569');
    ear.parent = elephant;
  }
  for (const tx of [-0.28, 0.28]) {
    const tusk = MeshBuilder.CreateCylinder(`ze_tusk_${tx}`, { diameterBottom: 0.16, diameterTop: 0.02, height: 0.75 }, scene);
    tusk.position = new Vector3(tx, 1.75, -2.05);
    tusk.rotation.x = -1.1;
    tusk.material = makeMat(scene, 'ze_ivory', '#FEF9C3');
    tusk.parent = elephant;
  }
  const trunkPivot = new TransformNode('ze_trunkPivot', scene);
  trunkPivot.position = new Vector3(0, 1.95, -1.9);
  trunkPivot.parent = elephant;
  const trunk = MeshBuilder.CreateCylinder('ze_trunk', { diameterTop: 0.34, diameterBottom: 0.2, height: 1.3 }, scene);
  trunk.position = new Vector3(0, -0.58, -0.2);
  trunk.rotation.x = 0.25;
  trunk.material = makeMat(scene, 'ze_grey', '#64748B');
  trunk.parent = trunkPivot;

  // 3) Lion (Singa) on front-left lawn
  const lion = new TransformNode('zoo_lion', scene);
  lion.position = new Vector3(-4.4, 0, -2.5);
  lion.parent = root;
  const lBody = MeshBuilder.CreateBox('zl_body', { width: 0.95, height: 0.75, depth: 1.65 }, scene);
  lBody.position.y = 0.9;
  lBody.material = makeMat(scene, 'zl_gold', '#D97706');
  lBody.parent = lion;
  for (const lx of [-0.32, 0.32]) {
    for (const lz of [-0.55, 0.55]) {
      const leg = MeshBuilder.CreateCylinder(`zl_l_${lx}_${lz}`, { diameter: 0.22, height: 0.7 }, scene);
      leg.position = new Vector3(lx, 0.35, lz);
      leg.material = makeMat(scene, 'zl_gold', '#D97706');
      leg.parent = lion;
    }
  }
  const mane = MeshBuilder.CreateSphere('zl_mane', { diameter: 1.05, segments: 10 }, scene);
  mane.position = new Vector3(0, 1.18, -0.88);
  mane.material = makeMat(scene, 'zl_mane', '#78350F');
  mane.parent = lion;
  const lFace = MeshBuilder.CreateSphere('zl_face', { diameter: 0.68, segments: 8 }, scene);
  lFace.position = new Vector3(0, 1.16, -1.16);
  lFace.material = makeMat(scene, 'zl_gold', '#F59E0B');
  lFace.parent = lion;

  // 4) Turtle near the pond (Kura-kura)
  const turtle = MeshBuilder.CreateSphere('zoo_turtle', { diameter: 0.95, slice: 0.55, segments: 8 }, scene);
  turtle.position = new Vector3(2.8, 0.16, -2.9);
  turtle.material = makeMat(scene, 'zoo_turtle', '#15803D');
  turtle.parent = root;

  // 5) Aviary Birds flying around above the zoo!
  const birdColors = ['#EF4444', '#FACC15', '#3B82F6', '#EC4899'];
  const birds: TransformNode[] = [];
  birdColors.forEach((hex, idx) => {
    const bird = new TransformNode(`zoo_bird_${idx}`, scene);
    const body = MeshBuilder.CreateSphere(`zb_b_${idx}`, { diameter: 0.42, segments: 6 }, scene);
    body.material = makeMat(scene, `zb_m_${idx}`, hex, hex);
    body.parent = bird;
    const wings = MeshBuilder.CreateBox(`zb_w_${idx}`, { width: 1.05, height: 0.08, depth: 0.34 }, scene);
    wings.material = makeMat(scene, `zb_wm_${idx}`, '#FFFFFF');
    wings.parent = bird;
    bird.position = new Vector3(Math.cos(idx * 1.5) * 3.5, 4.8 + idx * 0.4, Math.sin(idx * 1.5) * 3.5);
    bird.parent = root;
    birds.push(bird);
  });

  // Shade tree inside the zoo
  const tTrunk = MeshBuilder.CreateCylinder('zoo_ttrunk', { diameter: 0.55, height: 3.4 }, scene);
  tTrunk.position = new Vector3(-0.2, 1.7, 3.8);
  tTrunk.material = makeMat(scene, 'zoo_wood', '#78350F');
  tTrunk.parent = root;
  const tCrown = MeshBuilder.CreateSphere('zoo_tcrown', { diameter: 3.4, segments: 8 }, scene);
  tCrown.position = new Vector3(-0.2, 4.2, 3.8);
  tCrown.material = makeMat(scene, 'zoo_leaf', '#16A34A');
  tCrown.parent = root;

  addBoxCollider(platforms, `zoo_col_back_${islandSlug}`, ox, oz + 6.2, 7.5, 0.3, 1.4);
  createInteractiveHalo(scene, `zoo_halo_${islandSlug}`, 0, -5.2, 2.0, '#22C55E', root);

  customAnimators.push((_dt, timeAcc) => {
    gNeckPivot.rotation.x = Math.sin(timeAcc * 1.1) * 0.14;
    trunkPivot.rotation.x = Math.sin(timeAcc * 1.6) * 0.25;
    birds.forEach((b, i) => {
      const a = timeAcc * (0.9 + i * 0.12) + i * ((Math.PI * 2) / birds.length);
      b.position.x = Math.cos(a) * (3.6 + (i % 2) * 1.2);
      b.position.z = Math.sin(a) * 3.1;
      b.position.y = 4.9 + Math.sin(timeAcc * 3 + i) * 0.45;
      b.rotation.y = -a;
    });
  });

  return {
    id: `zoo_${islandSlug}`,
    kind: 'zoo',
    label: isEng ? 'Island Zoo' : 'Kebun Binatang Pulau',
    sublabel: isEng
      ? 'Meet Birds, Giraffe, Elephant, Lion & Turtle!'
      : 'Kenali Burung, Jerapah, Gajah, Singa & Kura-kura',
    position: new Vector3(ox, 0, oz - 5.2),
    radius: 5.8,
    mesh: root,
  };
}

export function buildSportsHallBuilding(
  args: LandmarkBuildArgs,
  ox: number,
  oz: number,
): InteractiveHotspot {
  const { scene, islandSlug, isEng, platforms, shadowGenerator, customAnimators } = args;
  const root = new TransformNode(`sports_hall_${islandSlug}`, scene);
  root.position = new Vector3(ox, 0, oz);

  // Main indoor arena hall
  const hall = MeshBuilder.CreateBox('gor_hall', { width: 13.6, height: 5.8, depth: 8.6 }, scene);
  hall.position = new Vector3(0, 2.9, 1.8);
  hall.material = makeMat(scene, 'gor_wall', '#F8FAFC');
  hall.parent = root;
  shadowGenerator.addShadowCaster(hall);

  // Bold orange & blue stripes
  const stripe = MeshBuilder.CreateBox('gor_stripe', { width: 13.8, height: 0.75, depth: 8.8 }, scene);
  stripe.position = new Vector3(0, 4.9, 1.8);
  stripe.material = makeMat(scene, 'gor_orange', '#EA580C');
  stripe.parent = root;

  // Arched barrel roof
  const roof = MeshBuilder.CreateCylinder(
    'gor_roof',
    { diameter: 9.6, height: 14.2, tessellation: 18 },
    scene,
  );
  roof.position = new Vector3(0, 5.75, 1.8);
  roof.rotation.z = Math.PI / 2;
  roof.scaling = new Vector3(0.45, 1, 1);
  roof.material = makeMat(scene, 'gor_blue', '#1D4ED8');
  roof.parent = root;
  shadowGenerator.addShadowCaster(roof);

  // Glass entrance doors
  const door = MeshBuilder.CreateBox('gor_door', { width: 4.2, height: 3.1, depth: 0.35 }, scene);
  door.position = new Vector3(0, 1.55, -2.55);
  door.material = makeMat(scene, 'gor_glass', '#38BDF8', '#0284C7', 0.85);
  door.parent = root;

  // Outdoor mini basketball court in front
  const court = MeshBuilder.CreateBox('gor_court', { width: 9.6, height: 0.16, depth: 5.6 }, scene);
  court.position = new Vector3(0, 0.08, -5.5);
  court.material = makeMat(scene, 'gor_court', '#0284C7');
  court.receiveShadows = true;
  court.parent = root;

  const paint = MeshBuilder.CreateBox('gor_paint', { width: 8.4, height: 0.19, depth: 4.6 }, scene);
  paint.position = new Vector3(0, 0.095, -5.5);
  paint.material = makeMat(scene, 'gor_courtOrange', '#F97316');
  paint.parent = root;

  // Basketball hoop pole + backboard + orange rim
  const hPole = MeshBuilder.CreateCylinder('gor_hpole', { diameter: 0.24, height: 4.2 }, scene);
  hPole.position = new Vector3(4.3, 2.1, -5.5);
  hPole.material = makeMat(scene, 'gor_dark', '#1E293B');
  hPole.parent = root;
  const board = MeshBuilder.CreateBox('gor_board', { width: 0.16, height: 1.35, depth: 1.9 }, scene);
  board.position = new Vector3(4.05, 3.8, -5.5);
  board.material = makeMat(scene, 'gor_white', '#FFFFFF');
  board.parent = root;
  const rim = MeshBuilder.CreateTorus('gor_rim', { diameter: 0.65, thickness: 0.08, tessellation: 14 }, scene);
  rim.position = new Vector3(3.62, 3.35, -5.5);
  rim.material = makeMat(scene, 'gor_rim', '#EF4444');
  rim.parent = root;

  // Animated bouncing basketball
  const ball = MeshBuilder.CreateSphere('gor_ball', { diameter: 0.56, segments: 10 }, scene);
  ball.position = new Vector3(1.8, 0.6, -5.5);
  ball.material = makeMat(scene, 'gor_ball', '#EA580C', '#C2410C');
  ball.parent = root;

  const sign = makeSignBoard(
    scene,
    `gor_sign_${islandSlug}`,
    isEng ? 'SPORTS HALL (GOR)' : 'GEDUNG OLAHRAGA',
    isEng ? 'Basketball · Badminton · Fitness' : 'Basket · Bulutangkis · Futsal · Senam',
    '#EA580C',
    '#FFFFFF',
    5.8,
    1.55,
  );
  sign.position = new Vector3(0, 4.1, -2.75);
  sign.parent = root;

  addBoxCollider(platforms, `gor_col_${islandSlug}`, ox, oz + 1.8, 6.8, 4.3, 6.0);
  createInteractiveHalo(scene, `gor_halo_${islandSlug}`, 0, -5.5, 2.0, '#F97316', root);

  customAnimators.push((_dt, timeAcc) => {
    ball.position.y = 0.48 + Math.abs(Math.sin(timeAcc * 3.8)) * 1.45;
  });

  return {
    id: `sports_hall_${islandSlug}`,
    kind: 'sports_hall',
    label: isEng ? 'Sports Hall (GOR)' : 'Gedung Olahraga (GOR)',
    sublabel: isEng
      ? 'Play Sports Quiz & Fitness Mini-Challenge!'
      : 'Basket, Bulutangkis, Futsal & Senam Kebugaran',
    position: new Vector3(ox, 0, oz - 5.5),
    radius: 5.8,
    mesh: root,
  };
}

export function buildAllNewIslandLandmarks(args: LandmarkBuildArgs): void {
  const cfg = getIslandLandmarkConfig(args.islandSlug);
  const { hotspots, placeSpot } = args;

  if (cfg.hasPlayground) {
    const pos = placeSpot([-48, -56], { negX: 7.4, posX: 7.4, negZ: 6.4, posZ: 6.4 }, 72, 94);
    hotspots.push(buildPlaygroundPark(args, pos[0], pos[1]));
  }

  if (cfg.hasReadingCorner) {
    const pos = placeSpot([48, -56], { negX: 5.2, posX: 5.2, negZ: 4.6, posZ: 4.6 }, 72, 94);
    hotspots.push(buildReadingCorner(args, pos[0], pos[1]));
  }

  if (cfg.hasObservatory) {
    const pos = placeSpot([0, 84], { negX: 6.0, posX: 6.0, negZ: 6.2, posZ: 6.0 }, 76, 95);
    hotspots.push(buildObservatoryBuilding(args, pos[0], pos[1]));
  }

  if (cfg.hasZoo) {
    const pos = placeSpot([-82, 10], { negX: 8.2, posX: 8.2, negZ: 6.8, posZ: 6.8 }, 74, 94);
    hotspots.push(buildZooZone(args, pos[0], pos[1]));
  }

  if (cfg.hasSportsHall) {
    const pos = placeSpot([80, -34], { negX: 7.4, posX: 7.4, negZ: 8.8, posZ: 6.4 }, 74, 94);
    hotspots.push(buildSportsHallBuilding(args, pos[0], pos[1]));
  }
}
