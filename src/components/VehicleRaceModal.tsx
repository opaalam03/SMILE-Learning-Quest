import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Flag,
  Flame,
  Heart,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Engine,
  FreeCamera,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { applyVehiclePose, buildAvatarRig, type AvatarRig } from '../babylon/avatarBuilder';
import { apiFetch } from '../lib/api';
import type { AvatarConfig, UserProfile } from '../types/game';
import { playCoinSound, playRaceCountdownSound } from '../utils/soundEffects';

export type RaceVehicleType = 'car' | 'motorcycle' | 'scooter';

interface VehicleRaceModalProps {
  vehicleType: RaceVehicleType;
  playerName: string;
  playerAvatar: AvatarConfig | null;
  soundEnabled?: boolean;
  onClose: () => void;
  onRaceFinished: (
    user: UserProfile,
    rank: number,
    xpAwarded: number,
    coinsAwarded: number,
  ) => void;
}

interface RaceHudState {
  phase: 'countdown' | 'racing' | 'finished';
  countdownText: string;
  lightStage: 0 | 1 | 2 | 3 | 4;
  turboArmed: boolean;
  turboActive: boolean;
  turboCharges: number;
  lap: 1 | 2;
  rank: number;
  distance: number;
  coins: number;
  speedKmh: number;
  hitWarning: string | null;
  statusBanner: string | null;
}

interface RaceSummary {
  rank: number;
  coinsCollected: number;
  xpAwarded: number;
  coinsAwarded: number;
  heartBonus: number;
}

const LANE_XS = [-6, -3, 0, 3, 6];
const LAP_LENGTH = 480;
const TRACK_LENGTH = LAP_LENGTH * 2;
const START_LINE_Z = 2;

const DEFAULT_RIDER_AVATAR: AvatarConfig = {
  gender: 'male',
  hairStyle: 'short',
  hairColor: '#1E293B',
  shirtColor: '#2563EB',
  pantsColor: '#1E3A8A',
  shoeColor: '#FFFFFF',
  skinColor: '#F3C6A5',
  accessory: 'none',
  characterName: 'Pembalap',
};

const AI_RACER_PROFILES: {
  name: string;
  laneIdx: number;
  startZ: number;
  color: string;
  speedFactor: number;
  reactionDelay: number;
  avatar: AvatarConfig;
}[] = [
  {
    name: 'Raka',
    laneIdx: 0,
    startZ: -1.5,
    color: '#DC2626',
    speedFactor: 0.99,
    reactionDelay: 0.1,
    avatar: {
      gender: 'male',
      hairStyle: 'spiky',
      hairColor: '#0F172A',
      shirtColor: '#DC2626',
      pantsColor: '#1E293B',
      shoeColor: '#FFFFFF',
      skinColor: '#E5B28A',
      accessory: 'glasses',
      characterName: 'Raka',
    },
  },
  {
    name: 'Sinta',
    laneIdx: 1,
    startZ: -4.2,
    color: '#10B981',
    speedFactor: 0.96,
    reactionDelay: 0.16,
    avatar: {
      gender: 'female',
      hairStyle: 'ponytail',
      hairColor: '#451A03',
      shirtColor: '#059669',
      pantsColor: '#0F172A',
      shoeColor: '#FDE047',
      skinColor: '#F3C6A5',
      accessory: 'none',
      characterName: 'Sinta',
    },
  },
  {
    name: 'Bima',
    laneIdx: 3,
    startZ: -4.2,
    color: '#F59E0B',
    speedFactor: 1.01,
    reactionDelay: 0.08,
    avatar: {
      gender: 'male',
      hairStyle: 'long',
      hairColor: '#27272A',
      shirtColor: '#D97706',
      pantsColor: '#1E3A8A',
      shoeColor: '#EF4444',
      skinColor: '#D49A6A',
      accessory: 'explorer_hat',
      characterName: 'Bima',
    },
  },
  {
    name: 'Nadia',
    laneIdx: 4,
    startZ: -1.5,
    color: '#8B5CF6',
    speedFactor: 0.94,
    reactionDelay: 0.22,
    avatar: {
      gender: 'female',
      hairStyle: 'bob',
      hairColor: '#1E293B',
      shirtColor: '#7C3AED',
      pantsColor: '#334155',
      shoeColor: '#FFFFFF',
      skinColor: '#F7D5BA',
      accessory: 'headphones',
      characterName: 'Nadia',
    },
  },
];

function getTrackY(z: number): number {
  if (z <= 24) return 0;
  if (z >= TRACK_LENGTH - 24) return 0;
  const t = (z - 24) / (TRACK_LENGTH - 48);
  const envelope = Math.sin(t * Math.PI);
  const hills = Math.sin(z * 0.025) * 4.2 + Math.sin(z * 0.058) * 1.6;
  return hills * Math.min(1, envelope * 2.2);
}

function getTrackSlope(z: number): number {
  const dz = 0.5;
  return (getTrackY(z + dz) - getTrackY(z - dz)) / (dz * 2);
}

function makeRaceMat(
  scene: Scene,
  name: string,
  hex: string,
  emissiveHex?: string,
  alpha = 1,
): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.28, 0.28, 0.28);
  if (emissiveHex) m.emissiveColor = Color3.FromHexString(emissiveHex);
  if (alpha < 1) m.alpha = alpha;
  return m;
}

function makeCheckeredMat(scene: Scene, name: string, squaresX = 16, squaresY = 2): StandardMaterial {
  const tex = new DynamicTexture(`${name}_tex`, { width: 512, height: 128 }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const cw = 512 / squaresX;
  const ch = 128 / squaresY;
  for (let y = 0; y < squaresY; y++) {
    for (let x = 0; x < squaresX; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(x * cw, y * ch, cw, ch);
    }
  }
  tex.update();
  const m = new StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.emissiveColor = new Color3(0.25, 0.25, 0.25);
  return m;
}

function makeGateBannerMat(scene: Scene, name: string, label: string, bgHex: string): StandardMaterial {
  const tex = new DynamicTexture(`${name}_tex`, { width: 512, height: 128 }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 52px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 66);
  tex.update();
  const m = new StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.emissiveColor = new Color3(0.35, 0.35, 0.35);
  return m;
}

function addWheel(
  scene: Scene,
  parent: TransformNode,
  id: string,
  wheels: Mesh[],
  x: number,
  y: number,
  z: number,
  diam: number,
  width: number,
) {
  const tire = MeshBuilder.CreateCylinder(
    `${id}_w_${wheels.length}`,
    { diameter: diam, height: width, tessellation: 14 },
    scene,
  );
  tire.rotation.z = Math.PI / 2;
  tire.position = new Vector3(x, y, z);
  tire.material = makeRaceMat(scene, `${id}_tm_${wheels.length}`, '#0F172A');
  tire.parent = parent;

  const rim = MeshBuilder.CreateCylinder(
    `${id}_r_${wheels.length}`,
    { diameter: diam * 0.56, height: width + 0.02, tessellation: 10 },
    scene,
  );
  rim.rotation.z = Math.PI / 2;
  rim.material = makeRaceMat(scene, `${id}_rm_${wheels.length}`, '#E2E8F0');
  rim.parent = tire;

  wheels.push(tire);
}

function buildRaceVehicle(
  scene: Scene,
  id: string,
  vType: RaceVehicleType,
  paintHex: string,
  riderAvatar: AvatarConfig,
  labelText: string,
): { node: TransformNode; wheels: Mesh[]; riderRig: AvatarRig } {
  const root = new TransformNode(`raceVeh_${id}`, scene);
  const wheels: Mesh[] = [];
  const bodyMat = makeRaceMat(scene, `rvBody_${id}`, paintHex);
  const darkMat = makeRaceMat(scene, `rvDark_${id}`, '#1E293B');
  const chromeMat = makeRaceMat(scene, `rvChr_${id}`, '#CBD5E1');

  const riderRig = buildAvatarRig(scene, `rvRider_${id}`, riderAvatar, labelText);
  riderRig.root.parent = root;
  riderRig.namePlane.position.y = 2.38;
  riderRig.namePlane.scaling = new Vector3(0.75, 0.75, 0.75);

  if (vType === 'scooter') {
    addWheel(scene, root, id, wheels, 0, 0.24, 0.65, 0.48, 0.17);
    addWheel(scene, root, id, wheels, 0, 0.24, -0.65, 0.48, 0.17);

    const deck = MeshBuilder.CreateBox(`rvDeck_${id}`, { width: 0.5, height: 0.14, depth: 1.42 }, scene);
    deck.position = new Vector3(0, 0.28, 0);
    deck.material = bodyMat;
    deck.parent = root;

    const fender = MeshBuilder.CreateBox(`rvFend_${id}`, { width: 0.24, height: 0.22, depth: 0.34 }, scene);
    fender.position = new Vector3(0, 0.44, -0.58);
    fender.material = darkMat;
    fender.parent = root;

    const stem = MeshBuilder.CreateBox(`rvStem_${id}`, { width: 0.12, height: 0.98, depth: 0.12 }, scene);
    stem.position = new Vector3(0, 0.78, 0.54);
    stem.rotation.x = -0.14;
    stem.material = darkMat;
    stem.parent = root;

    const bar = MeshBuilder.CreateBox(`rvBar_${id}`, { width: 0.76, height: 0.09, depth: 0.1 }, scene);
    bar.position = new Vector3(0, 1.22, 0.48);
    bar.material = makeRaceMat(scene, `rvBarM_${id}`, '#38BDF8');
    bar.parent = root;

    const lamp = MeshBuilder.CreateBox(`rvScL_${id}`, { width: 0.18, height: 0.14, depth: 0.1 }, scene);
    lamp.position = new Vector3(0, 1.05, 0.6);
    lamp.material = makeRaceMat(scene, `rvScLM_${id}`, '#FEF9C3', '#FDE047');
    lamp.parent = root;

    riderRig.root.scaling = new Vector3(0.95, 0.95, 0.95);
    applyVehiclePose(riderRig, 'scooter', 0, false);
    return { node: root, wheels, riderRig };
  }

  if (vType === 'motorcycle') {
    addWheel(scene, root, id, wheels, 0, 0.36, 0.82, 0.72, 0.24);
    addWheel(scene, root, id, wheels, 0, 0.36, -0.78, 0.72, 0.26);

    const engine = MeshBuilder.CreateBox(`rvEng_${id}`, { width: 0.44, height: 0.42, depth: 0.76 }, scene);
    engine.position = new Vector3(0, 0.46, 0);
    engine.material = makeRaceMat(scene, `rvEngM_${id}`, '#475569');
    engine.parent = root;

    const tank = MeshBuilder.CreateBox(`rvTank_${id}`, { width: 0.56, height: 0.34, depth: 0.68 }, scene);
    tank.position = new Vector3(0, 0.78, 0.24);
    tank.material = bodyMat;
    tank.parent = root;

    const cowl = MeshBuilder.CreateBox(`rvCowl_${id}`, { width: 0.52, height: 0.46, depth: 0.48 }, scene);
    cowl.position = new Vector3(0, 0.94, 0.68);
    cowl.rotation.x = 0.32;
    cowl.material = bodyMat;
    cowl.parent = root;

    const visor = MeshBuilder.CreateBox(`rvVisor_${id}`, { width: 0.44, height: 0.26, depth: 0.08 }, scene);
    visor.position = new Vector3(0, 1.18, 0.58);
    visor.rotation.x = 0.55;
    visor.material = makeRaceMat(scene, `rvVisorM_${id}`, '#38BDF8', '#0284C7', 0.55);
    visor.parent = root;

    const handlebar = MeshBuilder.CreateBox(`rvMotoBar_${id}`, { width: 0.76, height: 0.07, depth: 0.09 }, scene);
    handlebar.position = new Vector3(0, 1.06, 0.44);
    handlebar.material = chromeMat;
    handlebar.parent = root;

    const seat = MeshBuilder.CreateBox(`rvSeat_${id}`, { width: 0.44, height: 0.16, depth: 0.78 }, scene);
    seat.position = new Vector3(0, 0.72, -0.35);
    seat.material = darkMat;
    seat.parent = root;

    const light = MeshBuilder.CreateBox(`rvLight_${id}`, { width: 0.28, height: 0.18, depth: 0.08 }, scene);
    light.position = new Vector3(0, 0.92, 0.93);
    light.material = makeRaceMat(scene, `rvLightM_${id}`, '#FEF9C3', '#FDE047');
    light.parent = root;

    const muffler = MeshBuilder.CreateCylinder(
      `rvMotoMuf_${id}`,
      { diameter: 0.14, height: 0.82, tessellation: 8 },
      scene,
    );
    muffler.rotation.x = Math.PI / 2;
    muffler.position = new Vector3(0.32, 0.36, -0.54);
    muffler.material = chromeMat;
    muffler.parent = root;

    riderRig.root.scaling = new Vector3(0.95, 0.95, 0.95);
    applyVehiclePose(riderRig, 'motorcycle', 0, false);
    return { node: root, wheels, riderRig };
  }

  // Sleek GT Race Car with aerodynamic nose, splitter, headlights, transparent cabin & seated driver
  addWheel(scene, root, id, wheels, -0.98, 0.35, 1.16, 0.7, 0.3);
  addWheel(scene, root, id, wheels, 0.98, 0.35, 1.16, 0.7, 0.3);
  addWheel(scene, root, id, wheels, -0.98, 0.35, -1.12, 0.7, 0.3);
  addWheel(scene, root, id, wheels, 0.98, 0.35, -1.12, 0.7, 0.3);

  const chassis = MeshBuilder.CreateBox(`rvCarLow_${id}`, { width: 2.02, height: 0.5, depth: 3.65 }, scene);
  chassis.position = new Vector3(0, 0.56, 0);
  chassis.material = bodyMat;
  chassis.parent = root;

  const frontSplitter = MeshBuilder.CreateBox(`rvCarSplit_${id}`, { width: 2.06, height: 0.12, depth: 0.45 }, scene);
  frontSplitter.position = new Vector3(0, 0.3, 1.72);
  frontSplitter.material = darkMat;
  frontSplitter.parent = root;

  const hood = MeshBuilder.CreateBox(`rvCarHood_${id}`, { width: 1.88, height: 0.16, depth: 1.25 }, scene);
  hood.position = new Vector3(0, 0.84, 1.15);
  hood.rotation.x = 0.09;
  hood.material = bodyMat;
  hood.parent = root;

  const stripe = MeshBuilder.CreateBox(`rvCarStripe_${id}`, { width: 0.4, height: 0.04, depth: 3.66 }, scene);
  stripe.position = new Vector3(0, 0.88, 0);
  stripe.material = makeRaceMat(scene, `rvStripeM_${id}`, '#FFFFFF');
  stripe.parent = root;

  const grille = MeshBuilder.CreateBox(`rvCarGrill_${id}`, { width: 0.94, height: 0.24, depth: 0.08 }, scene);
  grille.position = new Vector3(0, 0.52, 1.83);
  grille.material = darkMat;
  grille.parent = root;

  const hlMat = makeRaceMat(scene, `rvCarHLM_${id}`, '#FEF9C3', '#FDE047');
  const tlMat = makeRaceMat(scene, `rvCarTLM_${id}`, '#EF4444', '#DC2626');
  [-0.7, 0.7].forEach((lx, li) => {
    const hl = MeshBuilder.CreateBox(`rvHL_${id}_${li}`, { width: 0.36, height: 0.16, depth: 0.08 }, scene);
    hl.position = new Vector3(lx, 0.62, 1.83);
    hl.material = hlMat;
    hl.parent = root;

    const tl = MeshBuilder.CreateBox(`rvTL_${id}_${li}`, { width: 0.42, height: 0.16, depth: 0.08 }, scene);
    tl.position = new Vector3(lx, 0.62, -1.83);
    tl.material = tlMat;
    tl.parent = root;
  });

  // Translucent cabin glass so seated driver & steering wheel are visible inside
  const glassMat = makeRaceMat(scene, `rvGlass_${id}`, '#38BDF8', '#0284C7', 0.34);
  const windshield = MeshBuilder.CreateBox(`rvWind_${id}`, { width: 1.56, height: 0.64, depth: 0.08 }, scene);
  windshield.position = new Vector3(0, 1.14, 0.6);
  windshield.rotation.x = -0.62;
  windshield.material = glassMat;
  windshield.parent = root;

  const sideGlass = MeshBuilder.CreateBox(`rvSGlass_${id}`, { width: 1.62, height: 0.5, depth: 1.45 }, scene);
  sideGlass.position = new Vector3(0, 1.16, -0.2);
  sideGlass.material = glassMat;
  sideGlass.parent = root;

  const roof = MeshBuilder.CreateBox(`rvCarRoof_${id}`, { width: 1.58, height: 0.12, depth: 1.38 }, scene);
  roof.position = new Vector3(0, 1.48, -0.22);
  roof.material = bodyMat;
  roof.parent = root;

  // Steering wheel & mirrors
  const steerWheel = MeshBuilder.CreateTorus(
    `rvSteer_${id}`,
    { diameter: 0.34, thickness: 0.05, tessellation: 12 },
    scene,
  );
  steerWheel.position = new Vector3(0, 0.94, 0.36);
  steerWheel.rotation.x = 0.55;
  steerWheel.material = darkMat;
  steerWheel.parent = root;

  [-1.08, 1.08].forEach((mx, mi) => {
    const mirror = MeshBuilder.CreateBox(`rvMir_${id}_${mi}`, { width: 0.18, height: 0.13, depth: 0.2 }, scene);
    mirror.position = new Vector3(mx, 0.94, 0.52);
    mirror.material = bodyMat;
    mirror.parent = root;
  });

  // Rear racing wing & dual exhausts
  const spoiler = MeshBuilder.CreateBox(`rvCarSpoil_${id}`, { width: 1.94, height: 0.1, depth: 0.42 }, scene);
  spoiler.position = new Vector3(0, 1.18, -1.66);
  spoiler.material = darkMat;
  spoiler.parent = root;

  [-0.56, 0.56].forEach((ex, ei) => {
    const strut = MeshBuilder.CreateBox(`rvWingS_${id}_${ei}`, { width: 0.1, height: 0.36, depth: 0.2 }, scene);
    strut.position = new Vector3(ex, 0.96, -1.64);
    strut.material = darkMat;
    strut.parent = root;

    const pipe = MeshBuilder.CreateCylinder(
      `rvExh_${id}_${ei}`,
      { diameter: 0.15, height: 0.3, tessellation: 8 },
      scene,
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position = new Vector3(ex * 0.85, 0.34, -1.84);
    pipe.material = chromeMat;
    pipe.parent = root;
  });

  riderRig.root.scaling = new Vector3(0.88, 0.88, 0.88);
  applyVehiclePose(riderRig, 'car', 0, false);
  return { node: root, wheels, riderRig };
}

function buildWoodBarrel(scene: Scene, id: string, x: number, y: number, z: number): TransformNode {
  const node = new TransformNode(`barrel_${id}`, scene);
  node.position = new Vector3(x, y, z);

  const wood = MeshBuilder.CreateCylinder(
    `bWood_${id}`,
    { diameterTop: 1.05, diameterBottom: 1.05, height: 1.35, tessellation: 12 },
    scene,
  );
  wood.position.y = 0.68;
  wood.material = makeRaceMat(scene, `bWoodM_${id}`, '#92400E');
  wood.parent = node;

  const hoopMat = makeRaceMat(scene, `bHoopM_${id}`, '#334155');
  [0.28, 0.68, 1.08].forEach((hy, idx) => {
    const hoop = MeshBuilder.CreateCylinder(
      `bHoop_${id}_${idx}`,
      { diameter: 1.1, height: 0.1, tessellation: 12 },
      scene,
    );
    hoop.position.y = hy;
    hoop.material = hoopMat;
    hoop.parent = node;
  });

  return node;
}

function buildSandPile(scene: Scene, id: string, x: number, y: number, z: number): TransformNode {
  const node = new TransformNode(`sand_${id}`, scene);
  node.position = new Vector3(x, y, z);

  const mound = MeshBuilder.CreateCylinder(
    `sMound_${id}`,
    { diameterTop: 0.25, diameterBottom: 1.95, height: 1.05, tessellation: 10 },
    scene,
  );
  mound.position.y = 0.52;
  mound.material = makeRaceMat(scene, `sMoundM_${id}`, '#F59E0B');
  mound.parent = node;

  const cap = MeshBuilder.CreateSphere(`sCap_${id}`, { diameter: 0.95, segments: 6 }, scene);
  cap.position = new Vector3(0.15, 0.72, -0.1);
  cap.scaling = new Vector3(1.15, 0.55, 1.05);
  cap.material = makeRaceMat(scene, `sCapM_${id}`, '#FBBF24');
  cap.parent = node;

  return node;
}

export function VehicleRaceModal({
  vehicleType,
  playerName,
  playerAvatar,
  soundEnabled = true,
  onClose,
  onRaceFinished,
}: VehicleRaceModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shiftLaneRef = useRef<(delta: number) => void>(() => {});
  const triggerBoostRef = useRef<() => void>(() => {});
  const touchStartXRef = useRef<number | null>(null);
  const [raceRunId, setRaceRunId] = useState(0);
  const [webglLost, setWebglLost] = useState(false);
  const [hud, setHud] = useState<RaceHudState>({
    phase: 'countdown',
    countdownText: '3',
    lightStage: 1,
    turboArmed: false,
    turboActive: false,
    turboCharges: 1,
    lap: 1,
    rank: 1,
    distance: 0,
    coins: 0,
    speedKmh: 0,
    hitWarning: null,
    statusBanner: null,
  });
  const [summary, setSummary] = useState<RaceSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onRaceFinishedRef = useRef(onRaceFinished);
  onRaceFinishedRef.current = onRaceFinished;
  const playerAvatarRef = useRef(playerAvatar);
  playerAvatarRef.current = playerAvatar;
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const vehicleLabel =
    vehicleType === 'car'
      ? 'Mobil Balap'
      : vehicleType === 'motorcycle'
        ? 'Sepeda Motor'
        : 'Skuter Listrik';

  const submitResult = useCallback(
    async (rank: number, coinsCollected: number) => {
      setSubmitting(true);
      try {
        const res = await apiFetch<{
          user: UserProfile;
          rank: number;
          xpAwarded: number;
          coinsAwarded: number;
          heartBonus: number;
        }>('/api/race/complete', {
          method: 'POST',
          body: JSON.stringify({ vehicleType, rank, coinsCollected }),
        });
        setSummary({
          rank: res.rank,
          coinsCollected,
          xpAwarded: res.xpAwarded,
          coinsAwarded: res.coinsAwarded,
          heartBonus: res.heartBonus,
        });
        onRaceFinishedRef.current(res.user, res.rank, res.xpAwarded, res.coinsAwarded);
      } catch {
        setSummary({
          rank,
          coinsCollected,
          xpAwarded: 20,
          coinsAwarded: coinsCollected * 2,
          heartBonus: 0,
        });
      } finally {
        setSubmitting(false);
      }
    },
    [vehicleType],
  );

  const submitResultRef = useRef(submitResult);
  submitResultRef.current = submitResult;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    setSummary(null);
    setWebglLost(false);
    setHud({
      phase: 'countdown',
      countdownText: '3',
      lightStage: 1,
      turboArmed: false,
      turboActive: false,
      turboCharges: 1,
      lap: 1,
      rank: 1,
      distance: 0,
      coins: 0,
      speedKmh: 0,
      hitWarning: null,
      statusBanner: null,
    });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.56, 0.83, 0.98, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = new Color3(0.68, 0.87, 0.98);
    scene.fogDensity = 0.0038;

    const hemi = new HemisphericLight('rHemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.88;
    const dir = new DirectionalLight('rDir', new Vector3(-0.45, -1, 0.55), scene);
    dir.intensity = 0.85;

    const camera = new FreeCamera('raceCam', new Vector3(2.2, 3.0, -9.8), scene);
    camera.fov = 0.8;
    camera.setTarget(new Vector3(0, 1.4, 8));

    // Build segmented hilly track (tanjakan & turunan)
    const roadMat = makeRaceMat(scene, 'rRoadMat', '#334155');
    const grassMat = makeRaceMat(scene, 'rGrassMat', '#4ADE80');
    const laneLineMat = makeRaceMat(scene, 'rLineMat', '#E2E8F0');
    const railMat = makeRaceMat(scene, 'rRailMat', '#EF4444');
    const railWhiteMat = makeRaceMat(scene, 'rRailWMat', '#FFFFFF');

    const stepZ = 6;
    for (let z = -24; z < TRACK_LENGTH + 42; z += stepZ) {
      const y1 = getTrackY(z);
      const y2 = getTrackY(z + stepZ);
      const midY = (y1 + y2) / 2;
      const dy = y2 - y1;
      const segLen = Math.hypot(stepZ, dy) + 0.16;
      const pitch = -Math.atan2(dy, stepZ);

      const roadSeg = MeshBuilder.CreateBox(
        `road_${z}`,
        { width: 16.6, height: 0.4, depth: segLen },
        scene,
      );
      roadSeg.position = new Vector3(0, midY - 0.2, z + stepZ / 2);
      roadSeg.rotation.x = pitch;
      roadSeg.material = roadMat;

      const grassSeg = MeshBuilder.CreateBox(
        `grass_${z}`,
        { width: 68, height: 0.35, depth: segLen },
        scene,
      );
      grassSeg.position = new Vector3(0, midY - 0.38, z + stepZ / 2);
      grassSeg.rotation.x = pitch;
      grassSeg.material = grassMat;

      if (Math.abs(z) % 12 === 0) {
        [-4.5, -1.5, 1.5, 4.5].forEach((lx, idx) => {
          const dash = MeshBuilder.CreateBox(
            `dash_${z}_${idx}`,
            { width: 0.18, height: 0.04, depth: 2.6 },
            scene,
          );
          dash.position = new Vector3(lx, midY + 0.03, z + stepZ / 2);
          dash.rotation.x = pitch;
          dash.material = laneLineMat;
        });
      }

      const curbMat = Math.floor(z / stepZ) % 2 === 0 ? railMat : railWhiteMat;
      [-8.55, 8.55].forEach((cx, ci) => {
        const curb = MeshBuilder.CreateBox(
          `curb_${z}_${ci}`,
          { width: 0.55, height: 0.44, depth: segLen },
          scene,
        );
        curb.position = new Vector3(cx, midY + 0.16, z + stepZ / 2);
        curb.rotation.x = pitch;
        curb.material = curbMat;
      });
    }

    // F1-style white grid slot markings behind Start Line
    const gridMarkMat = makeRaceMat(scene, 'rGridMat', '#F8FAFC', '#CBD5E1');
    const startSlots: { laneIdx: number; z: number }[] = [
      { laneIdx: 0, z: -1.5 },
      { laneIdx: 1, z: -4.2 },
      { laneIdx: 2, z: -1.5 },
      { laneIdx: 3, z: -4.2 },
      { laneIdx: 4, z: -1.5 },
    ];
    startSlots.forEach((slot, si) => {
      const gx = LANE_XS[slot.laneIdx];
      const frontLine = MeshBuilder.CreateBox(
        `gridF_${si}`,
        { width: 2.1, height: 0.04, depth: 0.16 },
        scene,
      );
      frontLine.position = new Vector3(gx, 0.03, slot.z + 1.9);
      frontLine.material = gridMarkMat;

      [-1.05, 1.05].forEach((ox, oi) => {
        const sideLine = MeshBuilder.CreateBox(
          `gridS_${si}_${oi}`,
          { width: 0.14, height: 0.04, depth: 1.5 },
          scene,
        );
        sideLine.position = new Vector3(gx + ox, 0.03, slot.z + 1.2);
        sideLine.material = gridMarkMat;
      });
    });

    // Trackside trees + Start grandstands
    const treeTrunkMat = makeRaceMat(scene, 'rTreeTrunk', '#78350F');
    const treeLeafMat = makeRaceMat(scene, 'rTreeLeaf', '#15803D');
    for (let z = 18; z < TRACK_LENGTH + 18; z += 26) {
      const y = getTrackY(z);
      [-13, 13].forEach((tx, ti) => {
        const trunk = MeshBuilder.CreateCylinder(
          `rTr_${z}_${ti}`,
          { diameter: 0.55, height: 2.8, tessellation: 6 },
          scene,
        );
        trunk.position = new Vector3(tx, y + 1.4, z);
        trunk.material = treeTrunkMat;
        const crown = MeshBuilder.CreateCylinder(
          `rCr_${z}_${ti}`,
          { diameterTop: 0.2, diameterBottom: 3.1, height: 3.4, tessellation: 7 },
          scene,
        );
        crown.position = new Vector3(tx, y + 3.8, z);
        crown.material = treeLeafMat;
      });
    }

    // Grandstands flanking Start Line
    const standMat = makeRaceMat(scene, 'rStandMat', '#1E3A8A');
    const standRoofMat = makeRaceMat(scene, 'rStandRoof', '#FACC15');
    [-14.5, 14.5].forEach((sx, si) => {
      const stand = MeshBuilder.CreateBox(`stand_${si}`, { width: 4.5, height: 3.8, depth: 18 }, scene);
      stand.position = new Vector3(sx, 1.9, -2);
      stand.material = standMat;
      const canopy = MeshBuilder.CreateBox(`standCan_${si}`, { width: 5.2, height: 0.3, depth: 19 }, scene);
      canopy.position = new Vector3(sx, 4.1, -2);
      canopy.material = standRoofMat;
    });

    // Start Line & Finish Line Gates + 3D Starting Traffic Light Gantry
    const buildGate = (zPos: number, label: string, bgHex: string, idPrefix: string) => {
      const yBase = getTrackY(zPos);
      const strip = MeshBuilder.CreateBox(
        `${idPrefix}_strip`,
        { width: 16.5, height: 0.05, depth: 2.2 },
        scene,
      );
      strip.position = new Vector3(0, yBase + 0.04, zPos);
      strip.material = makeCheckeredMat(scene, `${idPrefix}_chk`);

      const pillarMat = makeRaceMat(scene, `${idPrefix}_pil`, '#F8FAFC');
      [-8.4, 8.4].forEach((px, i) => {
        const pil = MeshBuilder.CreateBox(
          `${idPrefix}_p_${i}`,
          { width: 0.65, height: 6.4, depth: 0.65 },
          scene,
        );
        pil.position = new Vector3(px, yBase + 3.2, zPos);
        pil.material = pillarMat;
      });

      const banner = MeshBuilder.CreateBox(
        `${idPrefix}_ban`,
        { width: 17.5, height: 1.75, depth: 0.5 },
        scene,
      );
      banner.position = new Vector3(0, yBase + 5.8, zPos);
      banner.material = makeGateBannerMat(scene, `${idPrefix}_banM`, label, bgHex);
    };

    buildGate(START_LINE_Z, 'GARIS START · PUTARAN 1', '#1D4ED8', 'startGate');
    buildGate(LAP_LENGTH, 'PUTARAN 2 / 2 · TERUS MELAJU!', '#7C3AED', 'lap2Gate');
    buildGate(TRACK_LENGTH, 'GARIS FINISH AKHIR', '#059669', 'finishGate');

    // 4-lamp Starting Signal Pod hanging below Start Banner
    const lightHousing = MeshBuilder.CreateBox('startLightPod', { width: 5.2, height: 0.95, depth: 0.6 }, scene);
    lightHousing.position = new Vector3(0, 4.35, START_LINE_Z - 0.1);
    lightHousing.material = makeRaceMat(scene, 'startLightBoxM', '#0F172A');

    const signalLampMats: StandardMaterial[] = [];
    const lampOffsets = [-1.8, -0.6, 0.6, 1.8];
    lampOffsets.forEach((lx, idx) => {
      const lm = makeRaceMat(scene, `sigLampM_${idx}`, '#334155');
      const lamp = MeshBuilder.CreateSphere(`sigLamp_${idx}`, { diameter: 0.62, segments: 10 }, scene);
      lamp.position = new Vector3(lx, 4.35, START_LINE_Z - 0.42);
      lamp.material = lm;
      signalLampMats.push(lm);
    });

    const updateTrafficLights = (stage: 0 | 1 | 2 | 3 | 4) => {
      const offColor = Color3.FromHexString('#1E293B');
      const offEm = Color3.FromHexString('#000000');
      const redColor = Color3.FromHexString('#EF4444');
      const amberColor = Color3.FromHexString('#F59E0B');
      const greenColor = Color3.FromHexString('#22C55E');

      signalLampMats.forEach((m, idx) => {
        if (stage === 4) {
          m.diffuseColor = idx === 3 ? greenColor : offColor;
          m.emissiveColor = idx === 3 ? greenColor : offEm;
        } else if (stage >= 1 && idx === 0) {
          m.diffuseColor = redColor;
          m.emissiveColor = redColor;
        } else if (stage >= 2 && idx === 1) {
          m.diffuseColor = redColor;
          m.emissiveColor = redColor;
        } else if (stage >= 3 && idx === 2) {
          m.diffuseColor = amberColor;
          m.emissiveColor = amberColor;
        } else {
          m.diffuseColor = offColor;
          m.emissiveColor = offEm;
        }
      });
    };
    updateTrafficLights(1);

    // Obstacles (Tong Kayu & Tumpukan Pasir), Coins, & Turbo Boost Pads across 2 Laps!
    interface TrackObstacle {
      kind: 'barrel' | 'sand';
      laneIdx: number;
      x: number;
      z: number;
      hit: boolean;
      mesh: TransformNode;
    }
    interface TrackCoin {
      laneIdx: number;
      x: number;
      z: number;
      baseY: number;
      collected: boolean;
      mesh: Mesh;
    }
    interface TrackBoostPad {
      laneIdx: number;
      x: number;
      z: number;
      mesh: Mesh;
    }

    const obstacles: TrackObstacle[] = [];
    const coins: TrackCoin[] = [];
    const boostPads: TrackBoostPad[] = [];
    const coinMat = makeRaceMat(scene, 'raceCoinMat', '#FACC15', '#F59E0B');
    const boostMat = makeRaceMat(scene, 'raceBoostMat', '#22D3EE', '#06B6D4');

    let obsIdx = 0;
    for (let z = 44; z <= TRACK_LENGTH - 28; z += 19) {
      // Leave clean breathing room right around the Lap 2 Gate
      if (Math.abs(z - LAP_LENGTH) < 18) {
        obsIdx += 1;
        continue;
      }

      const primaryLane = (obsIdx * 2 + 1) % 5;
      const secondaryLane = obsIdx % 2 === 0 ? (primaryLane + 2) % 5 : -1;
      const lanesHere = secondaryLane >= 0 ? [primaryLane, secondaryLane] : [primaryLane];

      lanesHere.forEach((laneIdx, li) => {
        const x = LANE_XS[laneIdx];
        const y = getTrackY(z);
        const kind: 'barrel' | 'sand' = (obsIdx + li) % 2 === 0 ? 'barrel' : 'sand';
        const mesh =
          kind === 'barrel'
            ? buildWoodBarrel(scene, `${z}_${laneIdx}`, x, y, z)
            : buildSandPile(scene, `${z}_${laneIdx}`, x, y, z);
        obstacles.push({ kind, laneIdx, x, z, hit: false, mesh });
      });

      const clearLane = (primaryLane + 1) % 5;
      const coinZ = z - 8;
      if (coinZ > 22 && coinZ < TRACK_LENGTH - 14) {
        const cx = LANE_XS[clearLane];
        const cy = getTrackY(coinZ) + 0.95;
        const coinMesh = MeshBuilder.CreateCylinder(
          `rCoin_${coinZ}`,
          { diameter: 0.95, height: 0.16, tessellation: 14 },
          scene,
        );
        coinMesh.rotation.x = Math.PI / 2;
        coinMesh.position = new Vector3(cx, cy, coinZ);
        coinMesh.material = coinMat;
        coins.push({ laneIdx: clearLane, x: cx, z: coinZ, baseY: cy, collected: false, mesh: coinMesh });
      }

      // Every 3 obstacle waves, spawn a glowing Turbo Speed Pad on a clear lane for overtaking!
      if (obsIdx % 3 === 1) {
        const boostLane = (primaryLane + 3) % 5;
        const bx = LANE_XS[boostLane];
        const by = getTrackY(z - 4) + 0.05;
        const pad = MeshBuilder.CreateBox(
          `rBoost_${z}`,
          { width: 2.1, height: 0.08, depth: 3.4 },
          scene,
        );
        pad.position = new Vector3(bx, by, z - 4);
        pad.rotation.x = -Math.atan(getTrackSlope(z - 4));
        pad.material = boostMat;
        boostPads.push({ laneIdx: boostLane, x: bx, z: z - 4, mesh: pad });
      }
      obsIdx += 1;
    }

    // 5 Participants (Player in center lane 2 + 4 AI opponents, ALL with seated/riding avatars)
    const baseMaxSpeed = vehicleType === 'car' ? 29.5 : vehicleType === 'motorcycle' ? 27.0 : 23.5;
    const riderNameNow = playerNameRef.current || 'Anda';
    const myAvatarFinal: AvatarConfig = playerAvatarRef.current || {
      ...DEFAULT_RIDER_AVATAR,
      characterName: riderNameNow,
    };
    const playerRig = buildRaceVehicle(
      scene,
      'player',
      vehicleType,
      '#2563EB',
      myAvatarFinal,
      riderNameNow,
    );
    const playerStartZ = -1.5;
    playerRig.node.position = new Vector3(LANE_XS[2], 0, playerStartZ);

    const aiRacers = AI_RACER_PROFILES.map((cfg, idx) => {
      const rig = buildRaceVehicle(scene, `ai_${idx}`, vehicleType, cfg.color, cfg.avatar, cfg.name);
      rig.node.position = new Vector3(LANE_XS[cfg.laneIdx], 0, cfg.startZ);
      return {
        ...cfg,
        x: LANE_XS[cfg.laneIdx],
        z: cfg.startZ,
        speed: 0,
        targetLane: cfg.laneIdx,
        stagger: 0,
        turboTimer: 0,
        dodgeSkill: idx === 2 ? 0.72 : idx === 0 ? 0.68 : 0.62,
        finishedRank: 0,
        rig,
      };
    });

    // Simulation state
    let playerLaneIdx = 2;
    let playerX = LANE_XS[2];
    let playerZ = playerStartZ;
    let playerSpeed = 0;
    let playerStagger = 0;
    let playerCoins = 0;
    let turboArmed = false;
    let turboTimer = 0;
    let turboCharges = 1;
    let currentLap: 1 | 2 = 1;
    let prevRank = 3;
    let raceElapsed = 0;
    let finishedCount = 0;
    let racePhase: 'countdown' | 'racing' | 'finished' = 'countdown';
    let countdownRemaining = 3.2;
    let lastLightStage: 0 | 1 | 2 | 3 | 4 = 1;
    let warningTimer = 0;
    let warningMsg: string | null = null;
    let bannerTimer = 0;
    let statusBanner: string | null = null;
    let hudSyncAcc = 0;

    const shiftPlayerLane = (delta: number) => {
      if (racePhase !== 'racing') return;
      playerLaneIdx = Math.max(0, Math.min(LANE_XS.length - 1, playerLaneIdx + delta));
    };
    shiftLaneRef.current = shiftPlayerLane;

    const triggerStartBoost = () => {
      if (racePhase === 'countdown' && countdownRemaining <= 1.8 && !turboArmed) {
        turboArmed = true;
        setHud((prev) => ({ ...prev, turboArmed: true }));
      } else if (racePhase === 'racing' && turboCharges > 0 && turboTimer <= 0.2 && playerStagger <= 0) {
        turboCharges -= 1;
        turboTimer = 2.0;
        bannerTimer = 1.6;
        statusBanner = 'TURBO MENYALIP AKTIF! Melaju kencang!';
      }
    };
    triggerBoostRef.current = triggerStartBoost;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        shiftPlayerLane(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        shiftPlayerLane(1);
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        triggerStartBoost();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    let lastTime = performance.now();
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (racePhase === 'countdown') {
        countdownRemaining -= dt;
        const stage: 0 | 1 | 2 | 3 | 4 =
          countdownRemaining > 2.1
            ? 1
            : countdownRemaining > 1.05
              ? 2
              : countdownRemaining > 0.05
                ? 3
                : 4;
        if (stage !== lastLightStage) {
          lastLightStage = stage;
          updateTrafficLights(stage);
          if (stage >= 1 && stage <= 3) {
            playRaceCountdownSound(soundEnabledRef.current, 'tick');
          }
        }

        const label =
          stage === 1 ? '3' : stage === 2 ? '2' : stage === 3 ? '1' : 'MULAI!';

        // Subtle engine idle rev vibration on the starting grid
        const revOffset = Math.sin(now * 0.06) * 0.015;
        playerRig.node.position.y = Math.max(0, revOffset);
        applyVehiclePose(playerRig.riderRig, vehicleType, dt, false);
        for (const ai of aiRacers) {
          ai.rig.node.position.y = Math.max(0, Math.sin(now * 0.055 + ai.laneIdx) * 0.014);
          applyVehiclePose(ai.rig.riderRig, vehicleType, dt, false);
        }

        hudSyncAcc += dt;
        if (hudSyncAcc > 0.06) {
          hudSyncAcc = 0;
          setHud((prev) =>
            prev.countdownText === label && prev.lightStage === stage
              ? prev
              : { ...prev, countdownText: label, lightStage: stage },
          );
        }

        if (countdownRemaining <= 0) {
          racePhase = 'racing';
          raceElapsed = 0;
          playRaceCountdownSound(soundEnabledRef.current, 'go');
          if (turboArmed) {
            turboTimer = 2.0;
            playerSpeed = 12.5;
          } else {
            playerSpeed = 5.0;
          }
          updateTrafficLights(4);
          setHud((prev) => ({
            ...prev,
            phase: 'racing',
            countdownText: 'MULAI!',
            lightStage: 4,
            turboActive: turboTimer > 0,
          }));
        }
      }

      if (racePhase === 'racing') {
        raceElapsed += dt;
        if (turboTimer > 0) turboTimer -= dt;
        if (warningTimer > 0) {
          warningTimer -= dt;
          if (warningTimer <= 0) warningMsg = null;
        }
        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0) statusBanner = null;
        }
        if (playerStagger > 0) {
          playerStagger -= dt;
        }

        if (currentLap === 1 && playerZ >= LAP_LENGTH) {
          currentLap = 2;
          turboCharges = Math.min(2, turboCharges + 1);
          bannerTimer = 2.6;
          statusBanner = 'PUTARAN 2 / 2! +1 Gas Turbo — Ayo kejar posisi #1!';
        }

        const slope = getTrackSlope(playerZ);
        const slopeBoost = -slope * 5.2;
        const boostMultiplier = turboTimer > 0 ? 1.26 : 1.0;
        const targetSpeed =
          (playerStagger > 0 ? baseMaxSpeed * 0.36 : baseMaxSpeed * boostMultiplier) + slopeBoost;
        const accelRate = turboTimer > 0 ? 5.6 : 2.8;
        playerSpeed += (targetSpeed - playerSpeed) * Math.min(1, dt * accelRate);
        playerZ += playerSpeed * dt;

        const desiredX = LANE_XS[playerLaneIdx];
        const dx = desiredX - playerX;
        playerX += dx * Math.min(1, dt * 11.5);

        const py = getTrackY(playerZ);
        playerRig.node.position.set(playerX, py, playerZ);
        playerRig.node.rotation.x = -Math.atan(slope);
        playerRig.node.rotation.z = -dx * (vehicleType === 'car' ? 0.04 : 0.09);
        playerRig.node.rotation.y = dx * 0.05;
        playerRig.wheels.forEach((w) => {
          w.rotation.x += playerSpeed * dt * 2.5;
        });
        applyVehiclePose(playerRig.riderRig, vehicleType, dt, true);

        // Coin pickup (every 5 track coins grants +1 Turbo Charge!)
        for (const c of coins) {
          if (c.collected) continue;
          if (Math.abs(playerZ - c.z) < 1.85 && Math.abs(playerX - c.x) < 1.35) {
            c.collected = true;
            c.mesh.setEnabled(false);
            playerCoins += 1;
            playCoinSound(soundEnabledRef.current);
            if (playerCoins % 5 === 0 && turboCharges < 2) {
              turboCharges += 1;
              bannerTimer = 1.5;
              statusBanner = '+1 Gas Turbo siap dipakai (tekan Spasi / tombol Turbo)!';
            }
          }
        }

        // Track Boost Pad pickup (player)
        for (const pad of boostPads) {
          if (Math.abs(playerZ - pad.z) < 2.2 && Math.abs(playerX - pad.x) < 1.35) {
            if (turboTimer < 1.4 && playerStagger <= 0) {
              turboTimer = 1.7;
              bannerTimer = 1.4;
              statusBanner = 'Jalur Turbo! Kecepatan melesat menyalip lawan!';
            }
          }
        }

        // Obstacle collision (Tong Kayu & Tumpukan Pasir)
        for (const o of obstacles) {
          if (o.hit) continue;
          if (Math.abs(playerZ - o.z) < 1.6 && Math.abs(playerX - o.x) < 1.25) {
            o.hit = true;
            o.mesh.scaling = new Vector3(1.15, 0.45, 1.15);
            playerStagger = 1.15;
            playerSpeed *= 0.42;
            turboTimer = 0;
            warningTimer = 1.4;
            warningMsg =
              o.kind === 'barrel'
                ? 'Menabrak Tong Kayu! Lawan bisa menyalipmu.'
                : 'Menabrak Tumpukan Pasir! Lawan bisa menyalipmu.';
          }
        }

        // AI racers update: dynamic speeds, turbo pads, slipstream surges & REAL obstacle hits for fair overtaking!
        for (const ai of aiRacers) {
          applyVehiclePose(ai.rig.riderRig, vehicleType, dt, ai.z < TRACK_LENGTH);
          if (ai.z >= TRACK_LENGTH) continue;
          if (raceElapsed < ai.reactionDelay) continue;

          if (ai.stagger > 0) ai.stagger -= dt;
          if (ai.turboTimer > 0) ai.turboTimer -= dt;

          // AI obstacle detection (probabilistic skill so AI sometimes hits obstacles too!)
          const upcoming = obstacles.find(
            (o) => !o.hit && o.laneIdx === ai.targetLane && o.z > ai.z && o.z - ai.z < 11,
          );
          if (upcoming && Math.random() < ai.dodgeSkill * dt * 12) {
            const leftOk =
              ai.targetLane > 0 &&
              !obstacles.some(
                (o) => !o.hit && o.laneIdx === ai.targetLane - 1 && o.z > ai.z - 2 && o.z < ai.z + 11,
              );
            const rightOk =
              ai.targetLane < 4 &&
              !obstacles.some(
                (o) => !o.hit && o.laneIdx === ai.targetLane + 1 && o.z > ai.z - 2 && o.z < ai.z + 11,
              );
            if (leftOk && rightOk) ai.targetLane += Math.random() < 0.5 ? -1 : 1;
            else if (leftOk) ai.targetLane -= 1;
            else if (rightOk) ai.targetLane += 1;
          } else if (!upcoming && Math.random() < 0.015) {
            // Opportunistic lane switch toward a nearby Boost Pad
            const nearPad = boostPads.find(
              (p) => p.z > ai.z + 4 && p.z < ai.z + 16 && Math.abs(p.laneIdx - ai.targetLane) === 1,
            );
            if (nearPad) ai.targetLane = nearPad.laneIdx;
          }

          // Check AI hitting boost pad
          for (const pad of boostPads) {
            if (Math.abs(ai.z - pad.z) < 2.0 && Math.abs(ai.x - pad.x) < 1.25 && ai.stagger <= 0) {
              ai.turboTimer = Math.max(ai.turboTimer, 1.5);
            }
          }

          // Check AI hitting un-hit obstacle -> slows AI down so player can overtake!
          for (const o of obstacles) {
            if (o.hit) continue;
            if (Math.abs(ai.z - o.z) < 1.5 && Math.abs(ai.x - o.x) < 1.2) {
              o.hit = true;
              o.mesh.scaling = new Vector3(1.15, 0.45, 1.15);
              ai.stagger = 1.2;
              ai.speed *= 0.42;
              ai.turboTimer = 0;
            }
          }

          const aiSlope = getTrackSlope(ai.z);
          const wave = Math.sin(now * 0.0018 + ai.laneIdx * 2.1) * 1.6;
          // Mild rubber-band/slipstream so pack stays competitive for overtaking
          const gapBehind = playerZ - ai.z;
          const slipstream = gapBehind > 14 ? 1.8 : gapBehind < -20 ? -1.4 : 0;
          const aiTurboMult = ai.turboTimer > 0 ? 1.22 : 1.0;
          const aiTargetSpeed =
            (ai.stagger > 0
              ? baseMaxSpeed * 0.38
              : (baseMaxSpeed * ai.speedFactor * aiTurboMult + wave + slipstream)) -
            aiSlope * 4.8;
          ai.speed += (aiTargetSpeed - ai.speed) * Math.min(1, dt * 2.6);
          ai.z += ai.speed * dt;

          const aiDesX = LANE_XS[ai.targetLane];
          const aiDx = aiDesX - ai.x;
          ai.x += aiDx * Math.min(1, dt * 7.5);

          const aiY = getTrackY(ai.z);
          ai.rig.node.position.set(ai.x, aiY, ai.z);
          ai.rig.node.rotation.x = -Math.atan(aiSlope);
          ai.rig.node.rotation.z = -aiDx * (vehicleType === 'car' ? 0.035 : 0.08);
          ai.rig.wheels.forEach((w) => {
            w.rotation.x += ai.speed * dt * 2.5;
          });

          if (ai.z >= TRACK_LENGTH && ai.finishedRank === 0) {
            finishedCount += 1;
            ai.finishedRank = finishedCount;
          }
        }

        let aheadCount = 0;
        for (const ai of aiRacers) {
          if (ai.z > playerZ) aheadCount += 1;
        }
        const liveRank = 1 + aheadCount;
        if (raceElapsed > 1.5 && liveRank !== prevRank && !warningMsg) {
          if (liveRank < prevRank) {
            bannerTimer = 1.4;
            statusBanner = `Keren! Kamu menyalip naik ke Posisi #${liveRank}!`;
          } else {
            bannerTimer = 1.3;
            statusBanner = `Awas! Lawan menyalip ke Posisi #${liveRank} — hindari hambatan!`;
          }
        }
        prevRank = liveRank;

        if (playerZ >= TRACK_LENGTH) {
          racePhase = 'finished';
          const finalRank = Math.min(5, finishedCount + 1);
          setHud({
            phase: 'finished',
            countdownText: 'FINISH!',
            lightStage: 4,
            turboArmed,
            turboActive: false,
            turboCharges,
            lap: 2,
            rank: finalRank,
            distance: TRACK_LENGTH,
            coins: playerCoins,
            speedKmh: Math.round(playerSpeed * 3.2),
            hitWarning: null,
            statusBanner: null,
          });
          submitResultRef.current(finalRank, playerCoins);
        } else {
          hudSyncAcc += dt;
          if (hudSyncAcc > 0.06) {
            hudSyncAcc = 0;
            setHud({
              phase: 'racing',
              countdownText: '',
              lightStage: 4,
              turboArmed,
              turboActive: turboTimer > 0,
              turboCharges,
              lap: currentLap,
              rank: liveRank,
              distance: Math.max(0, Math.min(TRACK_LENGTH, Math.round(playerZ))),
              coins: playerCoins,
              speedKmh: Math.round(playerSpeed * 3.2),
              hitWarning: warningMsg,
              statusBanner,
            });
          }
        }
      }

      // Spin coins gently
      const tSec = now * 0.004;
      for (const c of coins) {
        if (!c.collected) {
          c.mesh.rotation.y = tSec;
          c.mesh.position.y = c.baseY + Math.sin(tSec + c.z) * 0.12;
        }
      }

      // Dynamic camera choreography: angled starting grid shot -> smooth chase cam + speed FOV
      const py = getTrackY(playerZ);
      const isCountdown = racePhase === 'countdown';
      const camTargetX = isCountdown ? 2.2 : playerX * 0.65;
      const camTargetY = isCountdown ? py + 3.0 : py + 4.1;
      const camTargetZ = isCountdown ? playerZ - 8.4 : playerZ - 9.8;

      camera.position.x += (camTargetX - camera.position.x) * Math.min(1, dt * 6);
      camera.position.y += (camTargetY - camera.position.y) * Math.min(1, dt * 6);
      camera.position.z += (camTargetZ - camera.position.z) * Math.min(1, dt * 8);

      const speedRatio = Math.min(1, playerSpeed / (baseMaxSpeed * 1.15));
      const targetFov = 0.78 + speedRatio * 0.13;
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);

      camera.setTarget(
        new Vector3(isCountdown ? 0 : playerX * 0.35, py + 1.45, playerZ + (isCountdown ? 9 : 14)),
      );
    });

    engine.runRenderLoop(() => {
      scene.render();
    });

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      scene.dispose();
      engine.dispose();
    };
  }, [raceRunId, vehicleType]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950">
      {/* Top Race HUD */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-slate-900/95 px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
            <Flag className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-amber-300">
              Balapan 5 Peserta · {vehicleLabel}
            </div>
            <div className="text-sm font-extrabold">{playerName}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-xs font-extrabold tabular-nums">
          <div className="rounded-xl bg-purple-600/90 px-3 py-1.5">
            Putaran: <span className="text-yellow-300">{hud.lap} / 2</span>
          </div>
          <div className="rounded-xl bg-blue-600/90 px-3 py-1.5">
            Posisi: <span className="text-yellow-300">{hud.rank} / 5</span>
          </div>
          <div className="rounded-xl bg-slate-800 px-3 py-1.5">
            Jarak: <span className="text-emerald-300">{hud.distance}m</span> / {TRACK_LENGTH}m
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-yellow-300">
            <Coins className="h-3.5 w-3.5" />
            <span>{hud.coins}</span>
          </div>
          <div className="hidden sm:block rounded-xl bg-slate-800 px-3 py-1.5 text-sky-300">
            {hud.speedKmh} km/j
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
        >
          <X className="h-4 w-4" />
          <span>Keluar</span>
        </button>
      </div>

      {/* 3D Canvas Container */}
      <div className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          onTouchStart={(e) => {
            if (e.touches[0]) touchStartXRef.current = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            touchStartXRef.current = null;
            if (startX === null || !e.changedTouches[0]) return;
            const diffX = e.changedTouches[0].clientX - startX;
            if (diffX < -24) shiftLaneRef.current(-1);
            else if (diffX > 24) shiftLaneRef.current(1);
          }}
          className="h-full w-full outline-none touch-none"
        />

        {webglLost && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/90 p-6 text-center text-white">
            <div className="max-w-sm space-y-2 rounded-2xl border border-white/15 bg-slate-900 p-6">
              <div className="text-base font-extrabold">Memulihkan Tampilan 3D Balapan</div>
              <p className="text-xs text-slate-300">
                Grafis sedang disegarkan ulang. Mohon tunggu sebentar.
              </p>
            </div>
          </div>
        )}

        {/* Progress Bar */}
        <div className="pointer-events-none absolute top-3 left-1/2 z-10 w-[86vw] max-w-md -translate-x-1/2 rounded-xl bg-slate-900/80 px-3 py-1.5 backdrop-blur-sm">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700">
            <div
              className="h-full bg-emerald-400 transition-all"
              style={{ width: `${Math.min(100, Math.round((hud.distance / TRACK_LENGTH) * 100))}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-bold text-slate-200">
            <span>PUTARAN 1</span>
            <span>Jalur Biru = Turbo · Hindari Tong &amp; Pasir</span>
            <span>FINISH (2 PUTARAN)</span>
          </div>
        </div>

        {/* Non-obstructive Starting Grid Countdown & Turbo Start Control (positioned high above the cars!) */}
        {hud.phase === 'countdown' && (
          <div className="pointer-events-none absolute top-16 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2.5">
            <div className="flex items-center gap-4 rounded-2xl border border-white/25 bg-slate-900/85 px-5 py-2.5 text-white shadow-xl backdrop-blur-md">
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-3.5 w-3.5 rounded-full ${
                    hud.lightStage >= 1 && hud.lightStage < 4 ? 'bg-red-500 shadow-[0_0_8px_#EF4444]' : 'bg-slate-700'
                  }`}
                />
                <span
                  className={`h-3.5 w-3.5 rounded-full ${
                    hud.lightStage >= 2 && hud.lightStage < 4 ? 'bg-red-500 shadow-[0_0_8px_#EF4444]' : 'bg-slate-700'
                  }`}
                />
                <span
                  className={`h-3.5 w-3.5 rounded-full ${
                    hud.lightStage === 3 ? 'bg-amber-400 shadow-[0_0_8px_#F59E0B]' : 'bg-slate-700'
                  }`}
                />
                <span
                  className={`h-3.5 w-3.5 rounded-full ${
                    hud.lightStage === 4 ? 'bg-emerald-400 shadow-[0_0_8px_#22C55E]' : 'bg-slate-700'
                  }`}
                />
              </div>
              <div className="h-5 w-px bg-white/20" />
              <div className="text-2xl font-black tracking-tight text-yellow-300 tabular-nums">
                {hud.countdownText}
              </div>
              <div className="text-xs font-semibold text-slate-200">
                {hud.lightStage < 3 ? 'Siap di Garis Start...' : 'Tekan Gas Turbo!'}
              </div>
            </div>

            {hud.lightStage >= 2 && (
              <button
                type="button"
                onClick={() => triggerBoostRef.current()}
                className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold shadow-lg transition-transform active:scale-95 cursor-pointer ${
                  hud.turboArmed
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                }`}
              >
                <Flame className="h-4 w-4" />
                <span>{hud.turboArmed ? 'Gas Turbo Siap Meluncur!' : 'Tekan GAS TURBO (Spasi)'}</span>
              </button>
            )}
          </div>
        )}

        {/* Turbo / Overtake Status Badge */}
        {(hud.statusBanner || hud.turboActive) && hud.phase === 'racing' && !hud.hitWarning && (
          <div className="pointer-events-none absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-xl border border-emerald-300 bg-emerald-500/95 px-4 py-1.5 text-xs font-extrabold text-slate-950 shadow-lg">
            {hud.statusBanner || 'Turbo Aktif! Melaju Cepat Menyalip Lawan!'}
          </div>
        )}

        {/* Obstacle Hit Warning */}
        {hud.hitWarning && hud.phase === 'racing' && (
          <div className="pointer-events-none absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-xl border-2 border-red-400 bg-red-600/95 px-4 py-2 text-xs font-extrabold text-white shadow-lg">
            {hud.hitWarning}
          </div>
        )}

        {/* Left & Right Touch / Click Lane Controls + Mid-Race Turbo Button */}
        {hud.phase !== 'finished' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex items-center justify-between px-4 sm:justify-center sm:gap-8">
            <button
              type="button"
              onClick={() => shiftLaneRef.current(-1)}
              className="pointer-events-auto flex h-16 w-28 sm:w-32 items-center justify-center gap-1.5 rounded-2xl border-2 border-white/40 bg-slate-900/85 text-sm font-extrabold text-white shadow-xl backdrop-blur-md active:scale-95 hover:bg-blue-700 cursor-pointer"
            >
              <ChevronLeft className="h-6 w-6 text-yellow-300" />
              <span>KIRI</span>
            </button>

            {hud.phase === 'racing' && (
              <button
                type="button"
                disabled={hud.turboCharges <= 0}
                onClick={() => triggerBoostRef.current()}
                className={`pointer-events-auto flex h-16 px-4 items-center justify-center gap-1.5 rounded-2xl border-2 text-xs font-extrabold shadow-xl transition-transform active:scale-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  hud.turboCharges > 0
                    ? 'border-amber-200 bg-amber-400 text-slate-950 hover:bg-amber-300'
                    : 'border-white/20 bg-slate-800/80 text-slate-300'
                }`}
              >
                <Flame className="h-4 w-4" />
                <span>TURBO ({hud.turboCharges})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => shiftLaneRef.current(1)}
              className="pointer-events-auto flex h-16 w-28 sm:w-32 items-center justify-center gap-1.5 rounded-2xl border-2 border-white/40 bg-slate-900/85 text-sm font-extrabold text-white shadow-xl backdrop-blur-md active:scale-95 hover:bg-blue-700 cursor-pointer"
            >
              <span>KANAN</span>
              <ChevronRight className="h-6 w-6 text-yellow-300" />
            </button>
          </div>
        )}

        {/* Finish Results Overlay */}
        {hud.phase === 'finished' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl space-y-5">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                    (summary?.rank ?? hud.rank) <= 3
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  <Trophy className="h-6 w-6" />
                </div>
                <div>
                  <div className="text-xs font-bold text-blue-700">
                    Balapan {vehicleLabel} Selesai!
                  </div>
                  <h2 className="text-2xl font-extrabold">
                    {(summary?.rank ?? hud.rank) === 1
                      ? 'Juara 1 Terbaik!'
                      : `Finish Posisi #${summary?.rank ?? hud.rank} dari 5`}
                  </h2>
                </div>
              </div>

              {submitting || !summary ? (
                <div className="rounded-xl bg-slate-100 p-4 text-center text-xs font-semibold text-slate-600">
                  Menghitung hadiah poin balapan &amp; koin...
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                    <div className="text-[11px] font-bold text-blue-700">Bonus XP</div>
                    <div className="mt-1 flex items-center justify-center gap-1 text-lg font-extrabold text-blue-900 tabular-nums">
                      <Sparkles className="h-4 w-4 text-blue-600" />+{summary.xpAwarded}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <div className="text-[11px] font-bold text-amber-700">Total Koin</div>
                    <div className="mt-1 flex items-center justify-center gap-1 text-lg font-extrabold text-amber-900 tabular-nums">
                      <Coins className="h-4 w-4 text-amber-600" />+{summary.coinsAwarded}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                    <div className="text-[11px] font-bold text-rose-700">Hati</div>
                    <div className="mt-1 flex items-center justify-center gap-1 text-lg font-extrabold text-rose-900 tabular-nums">
                      <Heart className="h-4 w-4 fill-rose-500 text-rose-500" />
                      {summary.heartBonus > 0 ? `+${summary.heartBonus}` : '0'}
                    </div>
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-600 leading-relaxed">
                Kamu mengumpulkan <strong>{hud.coins} koin lintasan</strong> sambil menaklukkan
                tanjakan, turunan, serta rintangan tong kayu dan tumpukan pasir!
              </p>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Kembali ke Pulau
                </button>
                <button
                  type="button"
                  onClick={() => setRaceRunId((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-blue-800 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Balapan Lagi</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
