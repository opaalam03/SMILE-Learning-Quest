import {
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PointLight,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { animateAvatarRig, applyVehiclePose, buildAvatarRig, type AvatarRig } from './avatarBuilder';
import { getMazeLayoutForIsland } from './mazeLayouts';
import { buildAllNewIslandLandmarks } from './newLandmarks';

export type VehicleType = 'bicycle' | 'scooter' | 'motorcycle' | 'car';

export interface PlatformCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  topY: number;
  solidHeight?: number;
  walkableOnly?: boolean;
  requiresStation?: string;
  lockUntilStation?: string;
}

export interface VehicleActor {
  id: string;
  vehicleType: VehicleType;
  label: string;
  speed: number;
  seatOffsetY: number;
  mesh: TransformNode;
  wheels: Mesh[];
  originPos: Vector3;
}

export type IslandShape = 'circle' | 'square' | 'diamond';

export interface PolylineActorPath {
  pts: [number, number][];
  cumLens: number[];
  totalLen: number;
  speed: number;
  offsetDist: number;
}

export interface MovingWorldActor {
  node: TransformNode;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  angularSpeed: number;
  phase: number;
  polylinePath?: PolylineActorPath;
  baseY?: number;
  bobAmp?: number;
  bobSpeed?: number;
  rollAmp?: number;
  wheels?: Mesh[];
  rig?: AvatarRig;
  vehiclePose?: 'bicycle' | 'scooter' | 'motorcycle';
  swimRig?: AvatarRig;
  syncHotspot?: InteractiveHotspot;
  syncMarker?: Mesh;
  syncHalo?: Mesh;
}

export interface InteractiveHotspot {
  id: string;
  kind:
    | 'npc'
    | 'portal'
    | 'board'
    | 'star'
    | 'habit'
    | 'math'
    | 'clock'
    | 'hospital'
    | 'library'
    | 'police'
    | 'fire'
    | 'vehicle'
    | 'coin'
    | 'key'
    | 'trash'
    | 'trash_bin'
    | 'tuan_guru'
    | 'tall_building'
    | 'maze_start'
    | 'maze_finish'
    | 'maze_coin'
    | 'fishing'
    | 'market'
    | 'boat_race'
    | 'english_village'
    | 'kite'
    | 'marble'
    | 'uks'
    | 'pmr'
    | 'pramuka'
    | 'lighthouse'
    | 'education_office'
    | 'study_house'
    | 'playground'
    | 'reading_corner'
    | 'observatory'
    | 'zoo'
    | 'sports_hall';
  label: string;
  sublabel: string;
  position: Vector3;
  radius: number;
  questCode?: string;
  targetIsland?: string;
  vehicleId?: string;
  vehicleType?: VehicleType;
  itemId?: string;
  trashCategory?: 'Organik' | 'Anorganik' | 'Kertas';
  autoOpenOnEnter?: boolean;
  mesh?: TransformNode | Mesh;
}

export interface EnterableInteriorZone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  maxY: number;
}

export interface PierZone {
  originX: number;
  originZ: number;
  dirX: number;
  dirZ: number;
  minAlong: number;
  maxAlong: number;
  halfWidth: number;
  topY: number;
}

export interface RadarPoint {
  id: string;
  kind: string;
  label: string;
  x: number;
  z: number;
  y?: number;
}

export interface IslandRadarSnapshot {
  islandRadius: number;
  islandShape: IslandShape;
  player: { x: number; y: number; z: number; ry: number };
  tuanGuru: { x: number; y: number; z: number } | null;
  buildings: RadarPoint[];
  vehicles: RadarPoint[];
  portals: RadarPoint[];
}

export interface BuiltIslandWorld {
  hotspots: InteractiveHotspot[];
  platforms: PlatformCollider[];
  enterableInteriors: EnterableInteriorZone[];
  pierZones: PierZone[];
  vehicles: VehicleActor[];
  npcRigs: AvatarRig[];
  animatedMeshes: {
    mesh: TransformNode | Mesh;
    speed: number;
    baseY: number;
    spin?: boolean;
    spinAxis?: 'x' | 'y' | 'z';
  }[];
  shadowGenerator: ShadowGenerator;
  islandRadius: number;
  islandShape: IslandShape;
  tallBuildingCenter: [number, number];
  mazeCenter: [number, number];
  updateClockDisplay: (now: Date) => void;
  updateWorldActors: (dt: number, timeAcc: number) => void;
  getRadarSnapshot: (playerPos: Vector3, playerRy: number) => IslandRadarSnapshot;
  setCompletedKinds: (completedKinds: Set<string>) => void;
}

function mat(scene: Scene, name: string, hex: string, emissiveHex?: string, alpha = 1): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.22, 0.22, 0.22);
  if (emissiveHex) m.emissiveColor = Color3.FromHexString(emissiveHex);
  if (alpha < 1) m.alpha = alpha;
  return m;
}

type NpcAcc = 'none' | 'backpack' | 'glasses' | 'explorer_hat' | 'headphones';

interface IslandVisualTheme {
  skyRgb: [number, number, number];
  oceanHex: string;
  shallowSeaHex: string;
  bikeHex: string;
  scooterDeckHex: string;
  scooterBarHex: string;
  motoHex: string;
  carHex: string;
  busBodyHex: string;
  busStripeHex: string;
  busSignBgHex: string;
  busSignTextHex: string;
  vanBodyHex: string;
  vanStripeHex: string;
  vanSignBgHex: string;
  vanSignTextHex: string;
  riderShirts: [string, string, string];
  riderPants: [string, string, string];
  riderAccessories: [NpcAcc, NpcAcc, NpcAcc];
  dragonBoats: [
    { hull: string; trim: string; shirt: string },
    { hull: string; trim: string; shirt: string },
    { hull: string; trim: string; shirt: string },
  ];
  jetSkis: [
    { hull: string; accent: string; shirt: string },
    { hull: string; accent: string; shirt: string },
    { hull: string; accent: string; shirt: string },
  ];
  tuanGuru: { shirt: string; pants: string; sash: string; peci: string; halo: string; stone: string };
  walker1: { shirt: string; pants: string; hair: string; gender: 'male' | 'female'; accessory: NpcAcc };
  walker2: { shirt: string; pants: string; hair: string; gender: 'male' | 'female'; accessory: NpcAcc };
  parkNpcs: [
    { shirt: string; pants: string; accessory: NpcAcc },
    { shirt: string; pants: string; accessory: NpcAcc },
  ];
  groveShirts: [string, string, string, string, string, string];
  groveMats: [string, string];
  eduStaffShirts: [string, string, string, string, string, string];
  eduOfficeColors: { frame: string; navy: string; glass: string; signBg: string };
  tallBuildingColors: { frame: string; accent: string; glass: string };
  lighthouseColors: { stripe: string; dome: string; rail: string; door: string; beamTint: string };
  fountainColors: {
    trim: string;
    water: string;
    plume: string;
    plaza: string;
    signBg: string;
    flowers: [string, string, string];
  };
  roadColors: { bikeLane: string; dash: string; curb: string };
  blossomColors: [string, string, string];
  flowerPalettes: [[string, string, string], [string, string, string], [string, string, string]];
}

const ISLAND_VISUAL_THEMES: Record<string, IslandVisualTheme> = {
  'smile-central': {
    skyRgb: [0.73, 0.91, 0.99],
    oceanHex: '#0284C7',
    shallowSeaHex: '#22D3EE',
    bikeHex: '#0284C7',
    scooterDeckHex: '#FACC15',
    scooterBarHex: '#0EA5E9',
    motoHex: '#DC2626',
    carHex: '#2563EB',
    busBodyHex: '#FACC15',
    busStripeHex: '#1E3A8A',
    busSignBgHex: '#1E3A8A',
    busSignTextHex: '#FDE047',
    vanBodyHex: '#FFFFFF',
    vanStripeHex: '#10B981',
    vanSignBgHex: '#047857',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#DC2626', '#0EA5E9', '#10B981'],
    riderPants: ['#0F172A', '#1E3A8A', '#334155'],
    riderAccessories: ['explorer_hat', 'glasses', 'headphones'],
    dragonBoats: [
      { hull: '#DC2626', trim: '#FACC15', shirt: '#EF4444' },
      { hull: '#059669', trim: '#FDE047', shirt: '#10B981' },
      { hull: '#1D4ED8', trim: '#F59E0B', shirt: '#0284C7' },
    ],
    jetSkis: [
      { hull: '#0EA5E9', accent: '#FACC15', shirt: '#F97316' },
      { hull: '#F43F5E', accent: '#FFFFFF', shirt: '#06B6D4' },
      { hull: '#10B981', accent: '#FDE047', shirt: '#3B82F6' },
    ],
    tuanGuru: { shirt: '#F8FAFC', pants: '#065F46', sash: '#F59E0B', peci: '#0F172A', halo: '#FACC15', stone: '#ECFDF5' },
    walker1: { shirt: '#10B981', pants: '#0F172A', hair: '#1E293B', gender: 'female', accessory: 'backpack' },
    walker2: { shirt: '#2563EB', pants: '#1E293B', hair: '#0F172A', gender: 'male', accessory: 'explorer_hat' },
    parkNpcs: [
      { shirt: '#0EA5E9', pants: '#1E293B', accessory: 'none' },
      { shirt: '#F59E0B', pants: '#0F172A', accessory: 'explorer_hat' },
    ],
    groveShirts: ['#0EA5E9', '#EC4899', '#10B981', '#F59E0B', '#6366F1', '#EF4444'],
    groveMats: ['#FEF3C7', '#DBEAFE'],
    eduStaffShirts: ['#0284C7', '#F59E0B', '#0F766E', '#1D4ED8', '#7C3AED', '#10B981'],
    eduOfficeColors: { frame: '#0F766E', navy: '#1E3A8A', glass: '#38BDF8', signBg: '#0F766E' },
    tallBuildingColors: { frame: '#1E3A8A', accent: '#F59E0B', glass: '#38BDF8' },
    lighthouseColors: { stripe: '#DC2626', dome: '#991B1B', rail: '#FACC15', door: '#7F1D1D', beamTint: '#FEF08A' },
    fountainColors: {
      trim: '#0284C7',
      water: '#38BDF8',
      plume: '#E0F2FE',
      plaza: '#F8FAFC',
      signBg: '#0369A1',
      flowers: ['#F43F5E', '#FACC15', '#FB923C'],
    },
    roadColors: { bikeLane: '#0F766E', dash: '#FACC15', curb: '#E2E8F0' },
    blossomColors: ['#F472B6', '#FACC15', '#FB7185'],
    flowerPalettes: [
      ['#F43F5E', '#FACC15', '#FB923C'],
      ['#A855F7', '#EC4899', '#38BDF8'],
      ['#F59E0B', '#F8FAFC', '#EF4444'],
    ],
  },
  'literacy-island': {
    skyRgb: [0.78, 0.92, 1.0],
    oceanHex: '#0369A1',
    shallowSeaHex: '#38BDF8',
    bikeHex: '#EC4899',
    scooterDeckHex: '#38BDF8',
    scooterBarHex: '#1D4ED8',
    motoHex: '#1D4ED8',
    carHex: '#0EA5E9',
    busBodyHex: '#38BDF8',
    busStripeHex: '#1E3A8A',
    busSignBgHex: '#1E3A8A',
    busSignTextHex: '#FFFFFF',
    vanBodyHex: '#EFF6FF',
    vanStripeHex: '#2563EB',
    vanSignBgHex: '#1D4ED8',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#2563EB', '#EC4899', '#6366F1'],
    riderPants: ['#1E3A8A', '#0F172A', '#312E81'],
    riderAccessories: ['glasses', 'headphones', 'backpack'],
    dragonBoats: [
      { hull: '#1D4ED8', trim: '#FDE047', shirt: '#3B82F6' },
      { hull: '#EC4899', trim: '#F8FAFC', shirt: '#F472B6' },
      { hull: '#0EA5E9', trim: '#FACC15', shirt: '#0284C7' },
    ],
    jetSkis: [
      { hull: '#2563EB', accent: '#F8FAFC', shirt: '#F472B6' },
      { hull: '#F472B6', accent: '#FDE047', shirt: '#1D4ED8' },
      { hull: '#38BDF8', accent: '#1E3A8A', shirt: '#EC4899' },
    ],
    tuanGuru: { shirt: '#EFF6FF', pants: '#1E3A8A', sash: '#38BDF8', peci: '#1E293B', halo: '#60A5FA', stone: '#EFF6FF' },
    walker1: { shirt: '#3B82F6', pants: '#0F172A', hair: '#451A03', gender: 'female', accessory: 'glasses' },
    walker2: { shirt: '#EC4899', pants: '#1E3A8A', hair: '#1E293B', gender: 'male', accessory: 'headphones' },
    parkNpcs: [
      { shirt: '#6366F1', pants: '#1E293B', accessory: 'glasses' },
      { shirt: '#F472B6', pants: '#1E3A8A', accessory: 'none' },
    ],
    groveShirts: ['#3B82F6', '#F472B6', '#0EA5E9', '#6366F1', '#1D4ED8', '#EC4899'],
    groveMats: ['#EFF6FF', '#FCE7F3'],
    eduStaffShirts: ['#1D4ED8', '#0EA5E9', '#6366F1', '#EC4899', '#0284C7', '#38BDF8'],
    eduOfficeColors: { frame: '#1D4ED8', navy: '#0284C7', glass: '#93C5FD', signBg: '#1E40AF' },
    tallBuildingColors: { frame: '#2563EB', accent: '#F472B6', glass: '#60A5FA' },
    lighthouseColors: { stripe: '#2563EB', dome: '#1E3A8A', rail: '#93C5FD', door: '#1E40AF', beamTint: '#E0F2FE' },
    fountainColors: {
      trim: '#2563EB',
      water: '#60A5FA',
      plume: '#EFF6FF',
      plaza: '#F8FAFC',
      signBg: '#1D4ED8',
      flowers: ['#F472B6', '#60A5FA', '#F8FAFC'],
    },
    roadColors: { bikeLane: '#1D4ED8', dash: '#F8FAFC', curb: '#DBEAFE' },
    blossomColors: ['#F9A8D4', '#F472B6', '#FFFFFF'],
    flowerPalettes: [
      ['#F472B6', '#60A5FA', '#FFFFFF'],
      ['#38BDF8', '#EC4899', '#A855F7'],
      ['#93C5FD', '#F9A8D4', '#FACC15'],
    ],
  },
  'numeracy-island': {
    skyRgb: [0.86, 0.94, 0.92],
    oceanHex: '#0D9488',
    shallowSeaHex: '#2DD4BF',
    bikeHex: '#EAB308',
    scooterDeckHex: '#F97316',
    scooterBarHex: '#78350F',
    motoHex: '#CA8A04',
    carHex: '#F59E0B',
    busBodyHex: '#F59E0B',
    busStripeHex: '#451A03',
    busSignBgHex: '#78350F',
    busSignTextHex: '#FEF08A',
    vanBodyHex: '#FEFCE8',
    vanStripeHex: '#D97706',
    vanSignBgHex: '#B45309',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#D97706', '#65A30D', '#EA580C'],
    riderPants: ['#451A03', '#1E293B', '#365314'],
    riderAccessories: ['headphones', 'explorer_hat', 'glasses'],
    dragonBoats: [
      { hull: '#D97706', trim: '#FEF08A', shirt: '#F59E0B' },
      { hull: '#65A30D', trim: '#FDE047', shirt: '#84CC16' },
      { hull: '#EA580C', trim: '#FFFFFF', shirt: '#FB923C' },
    ],
    jetSkis: [
      { hull: '#FACC15', accent: '#78350F', shirt: '#65A30D' },
      { hull: '#84CC16', accent: '#FEF08A', shirt: '#EA580C' },
      { hull: '#F97316', accent: '#FFFFFF', shirt: '#CA8A04' },
    ],
    tuanGuru: { shirt: '#FEFCE8', pants: '#854D0E', sash: '#EAB308', peci: '#451A03', halo: '#FDE047', stone: '#FEF9C3' },
    walker1: { shirt: '#CA8A04', pants: '#451A03', hair: '#0F172A', gender: 'male', accessory: 'glasses' },
    walker2: { shirt: '#65A30D', pants: '#1E293B', hair: '#451A03', gender: 'female', accessory: 'backpack' },
    parkNpcs: [
      { shirt: '#EAB308', pants: '#365314', accessory: 'explorer_hat' },
      { shirt: '#65A30D', pants: '#451A03', accessory: 'glasses' },
    ],
    groveShirts: ['#F59E0B', '#84CC16', '#EA580C', '#CA8A04', '#0D9488', '#D97706'],
    groveMats: ['#FEF9C3', '#ECFCCB'],
    eduStaffShirts: ['#D97706', '#65A30D', '#EAB308', '#EA580C', '#0D9488', '#854D0E'],
    eduOfficeColors: { frame: '#B45309', navy: '#15803D', glass: '#5EEAD4', signBg: '#92400E' },
    tallBuildingColors: { frame: '#CA8A04', accent: '#16A34A', glass: '#2DD4BF' },
    lighthouseColors: { stripe: '#D97706', dome: '#92400E', rail: '#FEF08A', door: '#78350F', beamTint: '#FEF08A' },
    fountainColors: {
      trim: '#CA8A04',
      water: '#2DD4BF',
      plume: '#CCFBF1',
      plaza: '#FEFCE8',
      signBg: '#B45309',
      flowers: ['#FACC15', '#FB923C', '#84CC16'],
    },
    roadColors: { bikeLane: '#65A30D', dash: '#FEF08A', curb: '#FEF3C7' },
    blossomColors: ['#FACC15', '#FDE047', '#FB923C'],
    flowerPalettes: [
      ['#FACC15', '#FB923C', '#84CC16'],
      ['#F59E0B', '#FEF08A', '#10B981'],
      ['#FB923C', '#EAB308', '#FFFFFF'],
    ],
  },
  'hots-island': {
    skyRgb: [0.81, 0.85, 0.99],
    oceanHex: '#1E3A8A',
    shallowSeaHex: '#6366F1',
    bikeHex: '#8B5CF6',
    scooterDeckHex: '#A855F7',
    scooterBarHex: '#312E81',
    motoHex: '#6D28D9',
    carHex: '#7C3AED',
    busBodyHex: '#7C3AED',
    busStripeHex: '#FDE047',
    busSignBgHex: '#4C1D95',
    busSignTextHex: '#FEF08A',
    vanBodyHex: '#F5F3FF',
    vanStripeHex: '#6D28D9',
    vanSignBgHex: '#5B21B6',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#7C3AED', '#C026D3', '#4F46E5'],
    riderPants: ['#1E1B4B', '#312E81', '#0F172A'],
    riderAccessories: ['glasses', 'headphones', 'explorer_hat'],
    dragonBoats: [
      { hull: '#7C3AED', trim: '#FDE047', shirt: '#A855F7' },
      { hull: '#4F46E5', trim: '#E0E7FF', shirt: '#6366F1' },
      { hull: '#C026D3', trim: '#FEF08A', shirt: '#E879F9' },
    ],
    jetSkis: [
      { hull: '#8B5CF6', accent: '#FEF08A', shirt: '#EC4899' },
      { hull: '#EC4899', accent: '#E0E7FF', shirt: '#6366F1' },
      { hull: '#38BDF8', accent: '#4C1D95', shirt: '#A855F7' },
    ],
    tuanGuru: { shirt: '#F5F3FF', pants: '#4C1D95', sash: '#A855F7', peci: '#1E1B4B', halo: '#C084FC', stone: '#EDE9FE' },
    walker1: { shirt: '#7C3AED', pants: '#1E1B4B', hair: '#1E293B', gender: 'female', accessory: 'headphones' },
    walker2: { shirt: '#4F46E5', pants: '#0F172A', hair: '#312E81', gender: 'male', accessory: 'glasses' },
    parkNpcs: [
      { shirt: '#8B5CF6', pants: '#1E1B4B', accessory: 'glasses' },
      { shirt: '#EC4899', pants: '#312E81', accessory: 'headphones' },
    ],
    groveShirts: ['#7C3AED', '#4F46E5', '#A855F7', '#EC4899', '#6366F1', '#8B5CF6'],
    groveMats: ['#EDE9FE', '#E0E7FF'],
    eduStaffShirts: ['#6D28D9', '#4F46E5', '#9333EA', '#C026D3', '#2563EB', '#A855F7'],
    eduOfficeColors: { frame: '#5B21B6', navy: '#312E81', glass: '#A5B4FC', signBg: '#4C1D95' },
    tallBuildingColors: { frame: '#6D28D9', accent: '#A855F7', glass: '#818CF8' },
    lighthouseColors: { stripe: '#7C3AED', dome: '#4C1D95', rail: '#DDD6FE', door: '#312E81', beamTint: '#E9D5FF' },
    fountainColors: {
      trim: '#7C3AED',
      water: '#818CF8',
      plume: '#EEF2FF',
      plaza: '#F5F3FF',
      signBg: '#5B21B6',
      flowers: ['#A855F7', '#818CF8', '#EC4899'],
    },
    roadColors: { bikeLane: '#4C1D95', dash: '#E9D5FF', curb: '#DDD6FE' },
    blossomColors: ['#C084FC', '#A855F7', '#F472B6'],
    flowerPalettes: [
      ['#A855F7', '#818CF8', '#EC4899'],
      ['#C084FC', '#38BDF8', '#F472B6'],
      ['#6366F1', '#E879F9', '#FEF08A'],
    ],
  },
  'life-skill-island': {
    skyRgb: [0.75, 0.94, 0.95],
    oceanHex: '#047857',
    shallowSeaHex: '#34D399',
    bikeHex: '#10B981',
    scooterDeckHex: '#14B8A6',
    scooterBarHex: '#064E3B',
    motoHex: '#059669',
    carHex: '#0D9488',
    busBodyHex: '#10B981',
    busStripeHex: '#FEF08A',
    busSignBgHex: '#065F46',
    busSignTextHex: '#FEF08A',
    vanBodyHex: '#ECFDF5',
    vanStripeHex: '#047857',
    vanSignBgHex: '#065F46',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#059669', '#0D9488', '#F59E0B'],
    riderPants: ['#064E3B', '#0F172A', '#1E293B'],
    riderAccessories: ['explorer_hat', 'backpack', 'glasses'],
    dragonBoats: [
      { hull: '#059669', trim: '#FEF08A', shirt: '#10B981' },
      { hull: '#0D9488', trim: '#FDE047', shirt: '#14B8A6' },
      { hull: '#F59E0B', trim: '#ECFDF5', shirt: '#CA8A04' },
    ],
    jetSkis: [
      { hull: '#10B981', accent: '#FEF08A', shirt: '#0D9488' },
      { hull: '#14B8A6', accent: '#FFFFFF', shirt: '#F59E0B' },
      { hull: '#FACC15', accent: '#064E3B', shirt: '#059669' },
    ],
    tuanGuru: { shirt: '#ECFDF5', pants: '#064E3B', sash: '#10B981', peci: '#022C22', halo: '#34D399', stone: '#D1FAE5' },
    walker1: { shirt: '#059669', pants: '#064E3B', hair: '#0F172A', gender: 'female', accessory: 'explorer_hat' },
    walker2: { shirt: '#0D9488', pants: '#1E293B', hair: '#451A03', gender: 'male', accessory: 'backpack' },
    parkNpcs: [
      { shirt: '#10B981', pants: '#064E3B', accessory: 'none' },
      { shirt: '#14B8A6', pants: '#0F172A', accessory: 'explorer_hat' },
    ],
    groveShirts: ['#059669', '#14B8A6', '#84CC16', '#0D9488', '#F59E0B', '#10B981'],
    groveMats: ['#D1FAE5', '#CCFBF1'],
    eduStaffShirts: ['#047857', '#0D9488', '#10B981', '#15803D', '#0284C7', '#CA8A04'],
    eduOfficeColors: { frame: '#047857', navy: '#0F766E', glass: '#6EE7B7', signBg: '#065F46' },
    tallBuildingColors: { frame: '#065F46', accent: '#34D399', glass: '#2DD4BF' },
    lighthouseColors: { stripe: '#059669', dome: '#064E3B', rail: '#A7F3D0', door: '#022C22', beamTint: '#D1FAE5' },
    fountainColors: {
      trim: '#059669',
      water: '#34D399',
      plume: '#ECFDF5',
      plaza: '#ECFDF5',
      signBg: '#047857',
      flowers: ['#10B981', '#FACC15', '#38BDF8'],
    },
    roadColors: { bikeLane: '#047857', dash: '#A7F3D0', curb: '#D1FAE5' },
    blossomColors: ['#6EE7B7', '#FACC15', '#34D399'],
    flowerPalettes: [
      ['#10B981', '#FACC15', '#38BDF8'],
      ['#34D399', '#FB923C', '#FFFFFF'],
      ['#2DD4BF', '#A3E635', '#FACC15'],
    ],
  },
  'harmony-island': {
    skyRgb: [0.92, 0.91, 0.85],
    oceanHex: '#0E7490',
    shallowSeaHex: '#2DD4BF',
    bikeHex: '#EA580C',
    scooterDeckHex: '#F59E0B',
    scooterBarHex: '#7C2D12',
    motoHex: '#B45309',
    carHex: '#0F766E',
    busBodyHex: '#D97706',
    busStripeHex: '#FEF3C7',
    busSignBgHex: '#7C2D12',
    busSignTextHex: '#FEF3C7',
    vanBodyHex: '#FFFBEB',
    vanStripeHex: '#0F766E',
    vanSignBgHex: '#0F766E',
    vanSignTextHex: '#FEF3C7',
    riderShirts: ['#EA580C', '#0F766E', '#D97706'],
    riderPants: ['#431407', '#1E293B', '#134E4A'],
    riderAccessories: ['explorer_hat', 'glasses', 'backpack'],
    dragonBoats: [
      { hull: '#B45309', trim: '#FEF3C7', shirt: '#EA580C' },
      { hull: '#0F766E', trim: '#FDE047', shirt: '#14B8A6' },
      { hull: '#DC2626', trim: '#FEF08A', shirt: '#F59E0B' },
    ],
    jetSkis: [
      { hull: '#F59E0B', accent: '#7C2D12', shirt: '#0F766E' },
      { hull: '#14B8A6', accent: '#FEF3C7', shirt: '#EA580C' },
      { hull: '#FB7185', accent: '#FFFFFF', shirt: '#B45309' },
    ],
    tuanGuru: { shirt: '#FFFBEB', pants: '#7C2D12', sash: '#F59E0B', peci: '#451A03', halo: '#FBBF24', stone: '#FEF3C7' },
    walker1: { shirt: '#0F766E', pants: '#134E4A', hair: '#451A03', gender: 'female', accessory: 'glasses' },
    walker2: { shirt: '#D97706', pants: '#431407', hair: '#0F172A', gender: 'male', accessory: 'explorer_hat' },
    parkNpcs: [
      { shirt: '#EA580C', pants: '#1E293B', accessory: 'none' },
      { shirt: '#0F766E', pants: '#451A03', accessory: 'glasses' },
    ],
    groveShirts: ['#D97706', '#0D9488', '#EA580C', '#10B981', '#F59E0B', '#0F766E'],
    groveMats: ['#FEF3C7', '#CCFBF1'],
    eduStaffShirts: ['#B45309', '#0F766E', '#D97706', '#047857', '#78350F', '#0284C7'],
    eduOfficeColors: { frame: '#9A3412', navy: '#0F766E', glass: '#5EEAD4', signBg: '#7C2D12' },
    tallBuildingColors: { frame: '#9A3412', accent: '#F59E0B', glass: '#2DD4BF' },
    lighthouseColors: { stripe: '#B45309', dome: '#78350F', rail: '#FDE68A', door: '#451A03', beamTint: '#FEF3C7' },
    fountainColors: {
      trim: '#0F766E',
      water: '#5EEAD4',
      plume: '#F0FDFA',
      plaza: '#FFFBEB',
      signBg: '#0F766E',
      flowers: ['#F97316', '#FEF08A', '#14B8A6'],
    },
    roadColors: { bikeLane: '#7C2D12', dash: '#FDE68A', curb: '#FEF3C7' },
    blossomColors: ['#FDBA74', '#FEF08A', '#FB7185'],
    flowerPalettes: [
      ['#F97316', '#FEF08A', '#14B8A6'],
      ['#F59E0B', '#FB7185', '#FFFFFF'],
      ['#2DD4BF', '#FDBA74', '#EAB308'],
    ],
  },
  'master-island': {
    skyRgb: [0.72, 0.86, 0.99],
    oceanHex: '#1E40AF',
    shallowSeaHex: '#38BDF8',
    bikeHex: '#1D4ED8',
    scooterDeckHex: '#64748B',
    scooterBarHex: '#0F172A',
    motoHex: '#1E3A8A',
    carHex: '#334155',
    busBodyHex: '#1E3A8A',
    busStripeHex: '#FACC15',
    busSignBgHex: '#0F172A',
    busSignTextHex: '#FACC15',
    vanBodyHex: '#F1F5F9',
    vanStripeHex: '#1D4ED8',
    vanSignBgHex: '#1E3A8A',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#1E3A8A', '#475569', '#0284C7'],
    riderPants: ['#0F172A', '#1E293B', '#172554'],
    riderAccessories: ['headphones', 'glasses', 'explorer_hat'],
    dragonBoats: [
      { hull: '#1E3A8A', trim: '#FACC15', shirt: '#2563EB' },
      { hull: '#475569', trim: '#E2E8F0', shirt: '#64748B' },
      { hull: '#0284C7', trim: '#FDE047', shirt: '#0EA5E9' },
    ],
    jetSkis: [
      { hull: '#1D4ED8', accent: '#FACC15', shirt: '#334155' },
      { hull: '#64748B', accent: '#38BDF8', shirt: '#1E3A8A' },
      { hull: '#FACC15', accent: '#0F172A', shirt: '#0284C7' },
    ],
    tuanGuru: { shirt: '#F1F5F9', pants: '#1E3A8A', sash: '#FACC15', peci: '#0F172A', halo: '#FACC15', stone: '#E2E8F0' },
    walker1: { shirt: '#1E3A8A', pants: '#0F172A', hair: '#1E293B', gender: 'male', accessory: 'explorer_hat' },
    walker2: { shirt: '#475569', pants: '#0F172A', hair: '#0F172A', gender: 'female', accessory: 'headphones' },
    parkNpcs: [
      { shirt: '#1D4ED8', pants: '#0F172A', accessory: 'glasses' },
      { shirt: '#64748B', pants: '#1E293B', accessory: 'none' },
    ],
    groveShirts: ['#1E40AF', '#0284C7', '#475569', '#2563EB', '#0F172A', '#334155'],
    groveMats: ['#E2E8F0', '#DBEAFE'],
    eduStaffShirts: ['#1E3A8A', '#334155', '#2563EB', '#0284C7', '#475569', '#0F172A'],
    eduOfficeColors: { frame: '#1E3A8A', navy: '#334155', glass: '#60A5FA', signBg: '#0F172A' },
    tallBuildingColors: { frame: '#0F172A', accent: '#38BDF8', glass: '#60A5FA' },
    lighthouseColors: { stripe: '#1E3A8A', dome: '#0F172A', rail: '#E2E8F0', door: '#172554', beamTint: '#FEF08A' },
    fountainColors: {
      trim: '#1E40AF',
      water: '#38BDF8',
      plume: '#E0F2FE',
      plaza: '#F1F5F9',
      signBg: '#0F172A',
      flowers: ['#2563EB', '#F8FAFC', '#FACC15'],
    },
    roadColors: { bikeLane: '#1E3A8A', dash: '#E2E8F0', curb: '#CBD5E1' },
    blossomColors: ['#93C5FD', '#E2E8F0', '#FACC15'],
    flowerPalettes: [
      ['#2563EB', '#F8FAFC', '#FACC15'],
      ['#38BDF8', '#CBD5E1', '#1D4ED8'],
      ['#FACC15', '#60A5FA', '#E2E8F0'],
    ],
  },
  'innovation-island': {
    skyRgb: [0.78, 0.95, 0.99],
    oceanHex: '#0E7490',
    shallowSeaHex: '#67E8F9',
    bikeHex: '#06B6D4',
    scooterDeckHex: '#22D3EE',
    scooterBarHex: '#0F172A',
    motoHex: '#0284C7',
    carHex: '#0891B2',
    busBodyHex: '#0891B2',
    busStripeHex: '#FFFFFF',
    busSignBgHex: '#155E75',
    busSignTextHex: '#A5F3FC',
    vanBodyHex: '#ECFEFF',
    vanStripeHex: '#06B6D4',
    vanSignBgHex: '#0E7490',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#0891B2', '#0284C7', '#4F46E5'],
    riderPants: ['#083344', '#0F172A', '#1E1B4B'],
    riderAccessories: ['headphones', 'glasses', 'backpack'],
    dragonBoats: [
      { hull: '#0891B2', trim: '#A5F3FC', shirt: '#06B6D4' },
      { hull: '#0284C7', trim: '#FEF08A', shirt: '#38BDF8' },
      { hull: '#6366F1', trim: '#67E8F9', shirt: '#818CF8' },
    ],
    jetSkis: [
      { hull: '#06B6D4', accent: '#FFFFFF', shirt: '#4F46E5' },
      { hull: '#38BDF8', accent: '#0F172A', shirt: '#0891B2' },
      { hull: '#A855F7', accent: '#67E8F9', shirt: '#0284C7' },
    ],
    tuanGuru: { shirt: '#ECFEFF', pants: '#155E75', sash: '#22D3EE', peci: '#083344', halo: '#67E8F9', stone: '#CFFAFE' },
    walker1: { shirt: '#06B6D4', pants: '#083344', hair: '#0F172A', gender: 'female', accessory: 'headphones' },
    walker2: { shirt: '#0284C7', pants: '#0F172A', hair: '#334155', gender: 'male', accessory: 'glasses' },
    parkNpcs: [
      { shirt: '#0891B2', pants: '#0F172A', accessory: 'headphones' },
      { shirt: '#6366F1', pants: '#083344', accessory: 'glasses' },
    ],
    groveShirts: ['#06B6D4', '#38BDF8', '#4F46E5', '#0891B2', '#10B981', '#818CF8'],
    groveMats: ['#CFFAFE', '#E0E7FF'],
    eduStaffShirts: ['#0891B2', '#0284C7', '#06B6D4', '#6366F1', '#0F766E', '#38BDF8'],
    eduOfficeColors: { frame: '#0E7490', navy: '#0284C7', glass: '#67E8F9', signBg: '#155E75' },
    tallBuildingColors: { frame: '#0891B2', accent: '#22D3EE', glass: '#67E8F9' },
    lighthouseColors: { stripe: '#0284C7', dome: '#155E75', rail: '#67E8F9', door: '#083344', beamTint: '#CFFAFE' },
    fountainColors: {
      trim: '#06B6D4',
      water: '#67E8F9',
      plume: '#ECFEFF',
      plaza: '#ECFEFF',
      signBg: '#0E7490',
      flowers: ['#06B6D4', '#F8FAFC', '#6366F1'],
    },
    roadColors: { bikeLane: '#0E7490', dash: '#67E8F9', curb: '#CFFAFE' },
    blossomColors: ['#67E8F9', '#A5F3FC', '#818CF8'],
    flowerPalettes: [
      ['#06B6D4', '#F8FAFC', '#6366F1'],
      ['#22D3EE', '#A855F7', '#38BDF8'],
      ['#818CF8', '#67E8F9', '#FACC15'],
    ],
  },
  'summit-island': {
    skyRgb: [0.95, 0.91, 0.8],
    oceanHex: '#1D4ED8',
    shallowSeaHex: '#38BDF8',
    bikeHex: '#B91C1C',
    scooterDeckHex: '#FACC15',
    scooterBarHex: '#7F1D1D',
    motoHex: '#F59E0B',
    carHex: '#991B1B',
    busBodyHex: '#CA8A04',
    busStripeHex: '#7F1D1D',
    busSignBgHex: '#7F1D1D',
    busSignTextHex: '#FEF08A',
    vanBodyHex: '#FEFCE8',
    vanStripeHex: '#B91C1C',
    vanSignBgHex: '#991B1B',
    vanSignTextHex: '#FEF08A',
    riderShirts: ['#B91C1C', '#CA8A04', '#1E3A8A'],
    riderPants: ['#450A0A', '#0F172A', '#1E293B'],
    riderAccessories: ['explorer_hat', 'glasses', 'headphones'],
    dragonBoats: [
      { hull: '#B91C1C', trim: '#FACC15', shirt: '#DC2626' },
      { hull: '#CA8A04', trim: '#FFFFFF', shirt: '#EAB308' },
      { hull: '#1E3A8A', trim: '#FDE047', shirt: '#2563EB' },
    ],
    jetSkis: [
      { hull: '#DC2626', accent: '#FACC15', shirt: '#1E3A8A' },
      { hull: '#FACC15', accent: '#7F1D1D', shirt: '#B91C1C' },
      { hull: '#1D4ED8', accent: '#FDE047', shirt: '#CA8A04' },
    ],
    tuanGuru: { shirt: '#FEF9C3', pants: '#7F1D1D', sash: '#FACC15', peci: '#450A0A', halo: '#FACC15', stone: '#FEF3C7' },
    walker1: { shirt: '#CA8A04', pants: '#450A0A', hair: '#0F172A', gender: 'female', accessory: 'explorer_hat' },
    walker2: { shirt: '#991B1B', pants: '#1E293B', hair: '#1E293B', gender: 'male', accessory: 'glasses' },
    parkNpcs: [
      { shirt: '#B91C1C', pants: '#0F172A', accessory: 'none' },
      { shirt: '#FACC15', pants: '#450A0A', accessory: 'explorer_hat' },
    ],
    groveShirts: ['#CA8A04', '#DC2626', '#1D4ED8', '#F59E0B', '#B91C1C', '#0F766E'],
    groveMats: ['#FEF9C3', '#FEE2E2'],
    eduStaffShirts: ['#B91C1C', '#CA8A04', '#7F1D1D', '#D97706', '#1E3A8A', '#F59E0B'],
    eduOfficeColors: { frame: '#991B1B', navy: '#CA8A04', glass: '#FDE68A', signBg: '#7F1D1D' },
    tallBuildingColors: { frame: '#7F1D1D', accent: '#FACC15', glass: '#FDE047' },
    lighthouseColors: { stripe: '#CA8A04', dome: '#78350F', rail: '#FEF08A', door: '#450A0A', beamTint: '#FEF08A' },
    fountainColors: {
      trim: '#B91C1C',
      water: '#38BDF8',
      plume: '#FEF9C3',
      plaza: '#FEFCE8',
      signBg: '#991B1B',
      flowers: ['#DC2626', '#FACC15', '#F8FAFC'],
    },
    roadColors: { bikeLane: '#991B1B', dash: '#FACC15', curb: '#FEF08A' },
    blossomColors: ['#FDE047', '#F87171', '#FBBF24'],
    flowerPalettes: [
      ['#DC2626', '#FACC15', '#F8FAFC'],
      ['#F59E0B', '#EF4444', '#FEF08A'],
      ['#B91C1C', '#FDE047', '#2563EB'],
    ],
  },
  'bonus-sky-arena': {
    skyRgb: [0.98, 0.84, 0.78],
    oceanHex: '#0369A1',
    shallowSeaHex: '#FB923C',
    bikeHex: '#F97316',
    scooterDeckHex: '#FB923C',
    scooterBarHex: '#7C2D12',
    motoHex: '#EA580C',
    carHex: '#F43F5E',
    busBodyHex: '#EA580C',
    busStripeHex: '#FEF08A',
    busSignBgHex: '#9A3412',
    busSignTextHex: '#FEF08A',
    vanBodyHex: '#FFF7ED',
    vanStripeHex: '#F97316',
    vanSignBgHex: '#C2410C',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#EA580C', '#F43F5E', '#EAB308'],
    riderPants: ['#431407', '#4C0519', '#0F172A'],
    riderAccessories: ['headphones', 'explorer_hat', 'glasses'],
    dragonBoats: [
      { hull: '#EA580C', trim: '#FEF08A', shirt: '#F97316' },
      { hull: '#F43F5E', trim: '#FFFFFF', shirt: '#FB7185' },
      { hull: '#FACC15', trim: '#9A3412', shirt: '#EAB308' },
    ],
    jetSkis: [
      { hull: '#F97316', accent: '#FEF08A', shirt: '#F43F5E' },
      { hull: '#E11D48', accent: '#FFFFFF', shirt: '#FACC15' },
      { hull: '#FDE047', accent: '#9A3412', shirt: '#EA580C' },
    ],
    tuanGuru: { shirt: '#FFF7ED', pants: '#9A3412', sash: '#F97316', peci: '#431407', halo: '#FB923C', stone: '#FFEDD5' },
    walker1: { shirt: '#F97316', pants: '#431407', hair: '#1E293B', gender: 'male', accessory: 'headphones' },
    walker2: { shirt: '#E11D48', pants: '#0F172A', hair: '#451A03', gender: 'female', accessory: 'explorer_hat' },
    parkNpcs: [
      { shirt: '#EA580C', pants: '#431407', accessory: 'glasses' },
      { shirt: '#F43F5E', pants: '#1E293B', accessory: 'headphones' },
    ],
    groveShirts: ['#F97316', '#FB7185', '#FACC15', '#EA580C', '#E11D48', '#F59E0B'],
    groveMats: ['#FFEDD5', '#FFE4E6'],
    eduStaffShirts: ['#EA580C', '#F43F5E', '#F59E0B', '#E11D48', '#D97706', '#FB923C'],
    eduOfficeColors: { frame: '#C2410C', navy: '#E11D48', glass: '#FDBA74', signBg: '#9A3412' },
    tallBuildingColors: { frame: '#9A3412', accent: '#FB923C', glass: '#FDBA74' },
    lighthouseColors: { stripe: '#EA580C', dome: '#9A3412', rail: '#FED7AA', door: '#7C2D12', beamTint: '#FFEDD5' },
    fountainColors: {
      trim: '#EA580C',
      water: '#38BDF8',
      plume: '#FFEDD5',
      plaza: '#FFF7ED',
      signBg: '#C2410C',
      flowers: ['#F97316', '#F43F5E', '#FEF08A'],
    },
    roadColors: { bikeLane: '#C2410C', dash: '#FED7AA', curb: '#FFEDD5' },
    blossomColors: ['#FB923C', '#FB7185', '#FDE047'],
    flowerPalettes: [
      ['#F97316', '#F43F5E', '#FEF08A'],
      ['#FB7185', '#FDBA74', '#FFFFFF'],
      ['#FACC15', '#EA580C', '#E11D48'],
    ],
  },
  'bonus-galaxy-festival': {
    skyRgb: [0.82, 0.8, 0.96],
    oceanHex: '#312E81',
    shallowSeaHex: '#A78BFA',
    bikeHex: '#EC4899',
    scooterDeckHex: '#F472B6',
    scooterBarHex: '#4C1D95',
    motoHex: '#DB2777',
    carHex: '#9333EA',
    busBodyHex: '#DB2777',
    busStripeHex: '#A5F3FC',
    busSignBgHex: '#701A75',
    busSignTextHex: '#F5D0FE',
    vanBodyHex: '#FDF2F8',
    vanStripeHex: '#9333EA',
    vanSignBgHex: '#86198F',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#EC4899', '#8B5CF6', '#06B6D4'],
    riderPants: ['#500724', '#2E1065', '#083344'],
    riderAccessories: ['headphones', 'glasses', 'explorer_hat'],
    dragonBoats: [
      { hull: '#EC4899', trim: '#A5F3FC', shirt: '#F472B6' },
      { hull: '#8B5CF6', trim: '#FDE047', shirt: '#A855F7' },
      { hull: '#06B6D4', trim: '#F5D0FE', shirt: '#22D3EE' },
    ],
    jetSkis: [
      { hull: '#DB2777', accent: '#67E8F9', shirt: '#8B5CF6' },
      { hull: '#7C3AED', accent: '#F472B6', shirt: '#22D3EE' },
      { hull: '#22D3EE', accent: '#F5D0FE', shirt: '#EC4899' },
    ],
    tuanGuru: { shirt: '#FDF2F8', pants: '#701A75', sash: '#EC4899', peci: '#3B0764', halo: '#F472B6', stone: '#FCE7F3' },
    walker1: { shirt: '#EC4899', pants: '#3B0764', hair: '#0F172A', gender: 'female', accessory: 'headphones' },
    walker2: { shirt: '#7C3AED', pants: '#0F172A', hair: '#1E293B', gender: 'male', accessory: 'glasses' },
    parkNpcs: [
      { shirt: '#DB2777', pants: '#2E1065', accessory: 'headphones' },
      { shirt: '#06B6D4', pants: '#3B0764', accessory: 'none' },
    ],
    groveShirts: ['#EC4899', '#8B5CF6', '#22D3EE', '#DB2777', '#A855F7', '#6366F1'],
    groveMats: ['#FCE7F3', '#EDE9FE'],
    eduStaffShirts: ['#DB2777', '#7C3AED', '#06B6D4', '#A855F7', '#EC4899', '#4F46E5'],
    eduOfficeColors: { frame: '#86198F', navy: '#4C1D95', glass: '#F0ABFC', signBg: '#701A75' },
    tallBuildingColors: { frame: '#701A75', accent: '#22D3EE', glass: '#C084FC' },
    lighthouseColors: { stripe: '#BE185D', dome: '#701A75', rail: '#F5D0FE', door: '#500724', beamTint: '#F5D0FE' },
    fountainColors: {
      trim: '#DB2777',
      water: '#A78BFA',
      plume: '#FAE8FF',
      plaza: '#FDF2F8',
      signBg: '#86198F',
      flowers: ['#EC4899', '#A855F7', '#22D3EE'],
    },
    roadColors: { bikeLane: '#86198F', dash: '#F5D0FE', curb: '#FAE8FF' },
    blossomColors: ['#F472B6', '#C084FC', '#67E8F9'],
    flowerPalettes: [
      ['#EC4899', '#A855F7', '#22D3EE'],
      ['#F472B6', '#67E8F9', '#FDE047'],
      ['#C084FC', '#EC4899', '#FFFFFF'],
    ],
  },
  'english-island': {
    skyRgb: [0.79, 0.9, 0.98],
    oceanHex: '#0F766E',
    shallowSeaHex: '#2DD4BF',
    bikeHex: '#15803D',
    scooterDeckHex: '#DC2626',
    scooterBarHex: '#1E3A8A',
    motoHex: '#1E3A8A',
    carHex: '#B91C1C',
    busBodyHex: '#B91C1C',
    busStripeHex: '#FEF08A',
    busSignBgHex: '#7F1D1D',
    busSignTextHex: '#FEF08A',
    vanBodyHex: '#F8FAFC',
    vanStripeHex: '#1E3A8A',
    vanSignBgHex: '#1E3A8A',
    vanSignTextHex: '#FFFFFF',
    riderShirts: ['#B91C1C', '#15803D', '#1E3A8A'],
    riderPants: ['#1E293B', '#0F172A', '#172554'],
    riderAccessories: ['explorer_hat', 'glasses', 'backpack'],
    dragonBoats: [
      { hull: '#B91C1C', trim: '#FEF08A', shirt: '#DC2626' },
      { hull: '#1E3A8A', trim: '#FFFFFF', shirt: '#2563EB' },
      { hull: '#15803D', trim: '#FDE047', shirt: '#16A34A' },
    ],
    jetSkis: [
      { hull: '#DC2626', accent: '#FFFFFF', shirt: '#1E3A8A' },
      { hull: '#1D4ED8', accent: '#FEF08A', shirt: '#B91C1C' },
      { hull: '#059669', accent: '#FFFFFF', shirt: '#15803D' },
    ],
    tuanGuru: { shirt: '#FEF2F2', pants: '#1E3A8A', sash: '#B91C1C', peci: '#172554', halo: '#FACC15', stone: '#F1F5F9' },
    walker1: { shirt: '#B91C1C', pants: '#1E3A8A', hair: '#92400E', gender: 'female', accessory: 'backpack' },
    walker2: { shirt: '#15803D', pants: '#1E293B', hair: '#451A03', gender: 'male', accessory: 'glasses' },
    parkNpcs: [
      { shirt: '#15803D', pants: '#1E293B', accessory: 'glasses' },
      { shirt: '#B91C1C', pants: '#1E3A8A', accessory: 'explorer_hat' },
    ],
    groveShirts: ['#15803D', '#1E3A8A', '#B91C1C', '#0F766E', '#CA8A04', '#334155'],
    groveMats: ['#FEE2E2', '#DCFCE7'],
    eduStaffShirts: ['#1E3A8A', '#B91C1C', '#15803D', '#334155', '#0F766E', '#CA8A04'],
    eduOfficeColors: { frame: '#15803D', navy: '#1E3A8A', glass: '#5EEAD4', signBg: '#14532D' },
    tallBuildingColors: { frame: '#1E3A8A', accent: '#B91C1C', glass: '#60A5FA' },
    lighthouseColors: { stripe: '#B91C1C', dome: '#1E3A8A', rail: '#FFFFFF', door: '#172554', beamTint: '#FEF08A' },
    fountainColors: {
      trim: '#15803D',
      water: '#2DD4BF',
      plume: '#F0FDFA',
      plaza: '#F8FAFC',
      signBg: '#14532D',
      flowers: ['#DC2626', '#FFFFFF', '#2563EB'],
    },
    roadColors: { bikeLane: '#15803D', dash: '#FFFFFF', curb: '#E2E8F0' },
    blossomColors: ['#FCA5A5', '#FFFFFF', '#F472B6'],
    flowerPalettes: [
      ['#DC2626', '#FFFFFF', '#2563EB'],
      ['#15803D', '#FACC15', '#F8FAFC'],
      ['#B91C1C', '#F472B6', '#FFFFFF'],
    ],
  },
};

function getIslandVisualTheme(islandSlug: string): IslandVisualTheme {
  return ISLAND_VISUAL_THEMES[islandSlug] || ISLAND_VISUAL_THEMES['smile-central'];
}

const ISLAND_INDEX_MAP: Record<string, number> = {
  'smile-central': 0,
  'english-island': 1,
  'literacy-island': 2,
  'numeracy-island': 3,
  'hots-island': 4,
  'life-skill-island': 5,
  'harmony-island': 6,
  'master-island': 7,
  'innovation-island': 8,
  'summit-island': 9,
  'bonus-sky-arena': 10,
  'bonus-galaxy-festival': 11,
};

function getIslandIndex(islandSlug: string): number {
  return ISLAND_INDEX_MAP[islandSlug] ?? 0;
}

export function getIslandShape(islandSlug: string): IslandShape {
  if (islandSlug === 'bonus-sky-arena' || islandSlug === 'bonus-galaxy-festival') {
    return 'diamond';
  }
  if (
    islandSlug === 'hots-island' ||
    islandSlug === 'life-skill-island' ||
    islandSlug === 'harmony-island' ||
    islandSlug === 'master-island' ||
    islandSlug === 'innovation-island' ||
    islandSlug === 'summit-island'
  ) {
    return 'square';
  }
  return 'circle';
}

function getShapeRadiusAtAngle(shape: IslandShape, radius: number, angle: number): number {
  if (shape === 'square') {
    const denom = Math.max(0.001, Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))));
    return radius / denom;
  }
  if (shape === 'diamond') {
    const denom = Math.max(0.001, Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
    return radius / denom;
  }
  return radius;
}

function getCoastalPoint(
  shape: IslandShape,
  radius: number,
  angle: number,
  inset = 0,
): [number, number] {
  const r = Math.max(8, getShapeRadiusAtAngle(shape, radius, angle) - inset);
  return [Math.round(Math.cos(angle) * r * 10) / 10, Math.round(Math.sin(angle) * r * 10) / 10];
}

function getShoreOutwardAngle(shape: IslandShape, x: number, z: number): number {
  if (shape === 'square') {
    if (Math.abs(x) >= Math.abs(z)) {
      return x >= 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    return z >= 0 ? 0 : Math.PI;
  }
  if (shape === 'diamond') {
    const sx = x >= 0 ? 1 : -1;
    const sz = z >= 0 ? 1 : -1;
    return Math.atan2(sx, sz);
  }
  return Math.atan2(x, z);
}

function isInsideShape(shape: IslandShape, x: number, z: number, limitRadius: number): boolean {
  if (shape === 'square') {
    return Math.max(Math.abs(x), Math.abs(z)) <= limitRadius;
  }
  if (shape === 'diamond') {
    return Math.abs(x) + Math.abs(z) <= limitRadius;
  }
  return Math.hypot(x, z) <= limitRadius;
}

function rotateArrayByIndex<T>(arr: T[], shift: number): T[] {
  if (arr.length <= 1) return arr;
  const s = ((shift % arr.length) + arr.length) % arr.length;
  return [...arr.slice(s), ...arr.slice(0, s)];
}

function makePolylineActorPath(
  pts: [number, number][],
  speed: number,
  offsetDist = 0,
): PolylineActorPath {
  const cumLens: number[] = [0];
  let totalLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    totalLen += Math.hypot(x2 - x1, z2 - z1);
    cumLens.push(totalLen);
  }
  return { pts, cumLens, totalLen: Math.max(1, totalLen), speed, offsetDist };
}

function samplePolylineLoop(path: PolylineActorPath, timeAcc: number): { x: number; z: number; dx: number; dz: number } {
  const raw = (path.offsetDist + timeAcc * path.speed) % path.totalLen;
  const dist = raw < 0 ? raw + path.totalLen : raw;
  let seg = 0;
  for (let i = 0; i < path.pts.length; i++) {
    if (dist <= path.cumLens[i + 1] || i === path.pts.length - 1) {
      seg = i;
      break;
    }
  }
  const segStart = path.cumLens[seg];
  const segEnd = path.cumLens[seg + 1];
  const segLen = Math.max(0.001, segEnd - segStart);
  const t = Math.max(0, Math.min(1, (dist - segStart) / segLen));
  const [x1, z1] = path.pts[seg];
  const [x2, z2] = path.pts[(seg + 1) % path.pts.length];
  const sign = path.speed >= 0 ? 1 : -1;
  return {
    x: x1 + (x2 - x1) * t,
    z: z1 + (z2 - z1) * t,
    dx: ((x2 - x1) / segLen) * sign,
    dz: ((z2 - z1) / segLen) * sign,
  };
}

function getPeriodLabel(hour: number, isEng = false): string {
  if (isEng) {
    if (hour >= 4 && hour < 11) return 'Morning';
    if (hour >= 11 && hour < 15) return 'Noon';
    if (hour >= 15 && hour < 18) return 'Afternoon';
    return 'Night';
  }
  if (hour >= 4 && hour < 11) return 'Pagi';
  if (hour >= 11 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 18) return 'Sore';
  return 'Malam';
}

function makeSignPlane(
  scene: Scene,
  id: string,
  text: string,
  bgHex: string,
  textHex: string,
  width = 3.6,
  height = 0.85,
): Mesh {
  const plane = MeshBuilder.CreatePlane(`sign_${id}`, { width, height }, scene);
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;

  const tex = new DynamicTexture(`signTex_${id}`, { width: 512, height: 128 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.roundRect(14, 16, 484, 96, 22);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = textHex;
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 26), 256, 65);
  tex.update();

  const m = new StandardMaterial(`signMat_${id}`, scene);
  m.diffuseTexture = tex;
  m.emissiveColor = Color3.White();
  m.disableLighting = true;
  m.useAlphaFromDiffuseTexture = true;
  plane.material = m;
  return plane;
}

function buildPalmTree(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const tree = new TransformNode(`palm_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const trunkMat = mat(scene, `trunk_${x}_${z}`, '#92400E');
  const leafMat = mat(scene, `leaf_${x}_${z}`, '#10B981');

  const trunk = MeshBuilder.CreateCylinder(
    `t_${x}_${z}`,
    { diameterTop: 0.35 * scale, diameterBottom: 0.55 * scale, height: 3.6 * scale, tessellation: 6 },
    scene,
  );
  trunk.position.y = 1.8 * scale;
  trunk.material = trunkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const frond = MeshBuilder.CreateBox(
      `frond_${x}_${z}_${i}`,
      { width: 0.7 * scale, height: 0.15 * scale, depth: 2.3 * scale },
      scene,
    );
    frond.position = new Vector3(
      Math.sin(angle) * 1.05 * scale,
      3.6 * scale,
      Math.cos(angle) * 1.05 * scale,
    );
    frond.rotation.y = angle;
    frond.rotation.x = 0.35;
    frond.material = leafMat;
    frond.parent = tree;
    shadow.addShadowCaster(frond);
  }
}

function buildPineTree(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const tree = new TransformNode(`pine_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const trunkMat = mat(scene, `pTrunk_${x}_${z}`, '#78350F');
  const tierColors = ['#064E3B', '#065F46', '#047857', '#059669'];

  const trunk = MeshBuilder.CreateCylinder(
    `pt_${x}_${z}`,
    { diameterTop: 0.35 * scale, diameterBottom: 0.6 * scale, height: 2.4 * scale, tessellation: 7 },
    scene,
  );
  trunk.position.y = 1.2 * scale;
  trunk.material = trunkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  for (let i = 0; i < 4; i++) {
    const cone = MeshBuilder.CreateCylinder(
      `pCone_${x}_${z}_${i}`,
      {
        diameterTop: 0.15 * scale,
        diameterBottom: (3.2 - i * 0.55) * scale,
        height: (2.1 - i * 0.2) * scale,
        tessellation: 8,
      },
      scene,
    );
    cone.position.y = (2.3 + i * 1.15) * scale;
    cone.material = mat(scene, `pConeM_${x}_${z}_${i}`, tierColors[i]);
    cone.parent = tree;
    shadow.addShadowCaster(cone);
  }
}

function buildLushCanopyTree(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const tree = new TransformNode(`lush_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const trunkMat = mat(scene, `lTrunk_${x}_${z}`, '#7C2D12');

  const trunk = MeshBuilder.CreateCylinder(
    `lt_${x}_${z}`,
    { diameterTop: 0.5 * scale, diameterBottom: 0.85 * scale, height: 2.8 * scale, tessellation: 8 },
    scene,
  );
  trunk.position.y = 1.4 * scale;
  trunk.material = trunkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  const canopyOffsets: [number, number, number, number, string][] = [
    [0, 3.6, 0, 3.0, '#15803D'],
    [-0.95, 3.1, 0.75, 2.2, '#16A34A'],
    [1.0, 3.15, -0.65, 2.25, '#22C55E'],
    [0.2, 4.35, 0.25, 2.0, '#4ADE80'],
  ];
  canopyOffsets.forEach(([ox, oy, oz, diam, hex], idx) => {
    const puff = MeshBuilder.CreateSphere(
      `lPuff_${x}_${z}_${idx}`,
      { diameter: diam * scale, segments: 7 },
      scene,
    );
    puff.position = new Vector3(ox * scale, oy * scale, oz * scale);
    puff.material = mat(scene, `lPuffM_${x}_${z}_${idx}`, hex);
    puff.parent = tree;
    shadow.addShadowCaster(puff);
  });
}

function buildDenseShadeTree(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const tree = new TransformNode(`denseTree_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const trunkMat = mat(scene, `dtTrunk_${x}_${z}`, '#6B2F12');

  const trunk = MeshBuilder.CreateCylinder(
    `dtTr_${x}_${z}`,
    { diameterTop: 0.68 * scale, diameterBottom: 1.15 * scale, height: 3.1 * scale, tessellation: 10 },
    scene,
  );
  trunk.position.y = 1.55 * scale;
  trunk.material = trunkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  // Two angled support boughs so the wide leafy canopy looks lush and grounded
  [-1, 1].forEach((side) => {
    const bough = MeshBuilder.CreateCylinder(
      `dtBough_${x}_${z}_${side}`,
      { diameterTop: 0.22 * scale, diameterBottom: 0.36 * scale, height: 1.65 * scale, tessellation: 7 },
      scene,
    );
    bough.position = new Vector3(side * 0.55 * scale, 2.75 * scale, side * 0.25 * scale);
    bough.rotation.z = -side * 0.58;
    bough.material = trunkMat;
    bough.parent = tree;
  });

  // 7 multi-tiered overlapping foliage spheres forming a dense shady crown
  const canopyOffsets: [number, number, number, number, string][] = [
    [0, 3.85, 0, 3.9, '#14532D'],
    [-1.45, 3.35, 0.85, 2.95, '#15803D'],
    [1.48, 3.4, -0.75, 2.95, '#16A34A'],
    [0.85, 3.3, 1.35, 2.75, '#15803D'],
    [-0.95, 3.45, -1.3, 2.75, '#166534'],
    [0.15, 4.85, 0.1, 2.85, '#22C55E'],
    [-0.55, 4.45, 0.55, 2.25, '#4ADE80'],
  ];
  canopyOffsets.forEach(([ox, oy, oz, diam, hex], idx) => {
    const puff = MeshBuilder.CreateSphere(
      `dtPuff_${x}_${z}_${idx}`,
      { diameter: diam * scale, segments: 8 },
      scene,
    );
    puff.position = new Vector3(ox * scale, oy * scale, oz * scale);
    puff.material = mat(scene, `dtPuffM_${x}_${z}_${idx}`, hex);
    puff.isPickable = false;
    puff.parent = tree;
    shadow.addShadowCaster(puff);
  });
}

function buildFloweringBush(
  scene: Scene,
  x: number,
  z: number,
  scale: number,
  flowerHex: string,
) {
  const bush = new TransformNode(`bush_${x}_${z}`, scene);
  bush.position = new Vector3(x, 0, z);

  const greenMat = mat(scene, `bGreen_${x}_${z}`, '#15803D');
  const flowerMat = mat(scene, `bFl_${x}_${z}`, flowerHex, flowerHex);

  const puffs: [number, number, number, number][] = [
    [0, 0.48, 0, 1.25],
    [-0.5, 0.36, 0.32, 0.9],
    [0.52, 0.38, -0.26, 0.92],
  ];
  puffs.forEach(([ox, oy, oz, diam], idx) => {
    const s = MeshBuilder.CreateSphere(`bPuff_${x}_${z}_${idx}`, { diameter: diam * scale, segments: 6 }, scene);
    s.position = new Vector3(ox * scale, oy * scale, oz * scale);
    s.material = greenMat;
    s.parent = bush;
  });

  const blooms: [number, number, number][] = [
    [-0.25, 0.88, 0.2],
    [0.32, 0.82, -0.18],
    [0.05, 0.65, 0.45],
    [-0.45, 0.62, -0.2],
  ];
  blooms.forEach(([bx, by, bz], idx) => {
    const fl = MeshBuilder.CreateSphere(`bBloom_${x}_${z}_${idx}`, { diameter: 0.22 * scale, segments: 5 }, scene);
    fl.position = new Vector3(bx * scale, by * scale, bz * scale);
    fl.material = flowerMat;
    fl.parent = bush;
  });
}

function buildBambooCluster(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const cluster = new TransformNode(`bamboo_${x}_${z}`, scene);
  cluster.position = new Vector3(x, 0, z);
  const stalkMat = mat(scene, `bamSt_${x}_${z}`, '#65A30D');
  const leafMat = mat(scene, `bamLf_${x}_${z}`, '#22C55E');

  const stalks: [number, number, number][] = [
    [0, 0, 4.4],
    [0.45, 0.3, 3.8],
    [-0.4, 0.25, 4.1],
    [0.2, -0.42, 3.5],
  ];
  stalks.forEach(([sx, sz, h], idx) => {
    const stalk = MeshBuilder.CreateCylinder(
      `bam_${x}_${z}_${idx}`,
      { diameter: 0.2 * scale, height: h * scale, tessellation: 6 },
      scene,
    );
    stalk.position = new Vector3(sx * scale, (h * scale) / 2, sz * scale);
    stalk.material = stalkMat;
    stalk.parent = cluster;
    shadow.addShadowCaster(stalk);

    const tuft = MeshBuilder.CreateBox(
      `bamTuft_${x}_${z}_${idx}`,
      { width: 0.9 * scale, height: 0.22 * scale, depth: 0.9 * scale },
      scene,
    );
    tuft.position = new Vector3(sx * scale, h * scale, sz * scale);
    tuft.rotation.y = idx * 0.8;
    tuft.material = leafMat;
    tuft.parent = cluster;
  });
}

function buildBanyanTree(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const tree = new TransformNode(`banyan_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const barkMat = mat(scene, `banBark_${x}_${z}`, '#5C3A21');
  const rootMat = mat(scene, `banRoot_${x}_${z}`, '#78350F');
  const leafDark = mat(scene, `banLeafD_${x}_${z}`, '#14532D');
  const leafMid = mat(scene, `banLeafM_${x}_${z}`, '#15803D');
  const leafTop = mat(scene, `banLeafT_${x}_${z}`, '#22C55E');

  const trunk = MeshBuilder.CreateCylinder(
    `banTr_${x}_${z}`,
    { diameterTop: 0.95 * scale, diameterBottom: 1.55 * scale, height: 3.4 * scale, tessellation: 10 },
    scene,
  );
  trunk.position.y = 1.7 * scale;
  trunk.material = barkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  // Aerial prop roots hanging down from broad boughs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const rad = 1.55 * scale;
    const aerial = MeshBuilder.CreateCylinder(
      `banAir_${x}_${z}_${i}`,
      { diameter: 0.14 * scale, height: 3.1 * scale, tessellation: 6 },
      scene,
    );
    aerial.position = new Vector3(Math.cos(a) * rad, 1.55 * scale, Math.sin(a) * rad);
    aerial.material = rootMat;
    aerial.isPickable = false;
    aerial.parent = tree;
  }

  const puffs: [number, number, number, number, StandardMaterial][] = [
    [0, 4.1, 0, 4.6, leafDark],
    [-1.65, 3.6, 0.9, 3.3, leafMid],
    [1.65, 3.65, -0.85, 3.3, leafMid],
    [0.85, 3.55, 1.55, 3.0, leafMid],
    [-0.95, 3.6, -1.5, 3.0, leafDark],
    [0, 5.1, 0, 3.4, leafTop],
  ];
  puffs.forEach(([ox, oy, oz, diam, m], idx) => {
    const sph = MeshBuilder.CreateSphere(`banPuff_${x}_${z}_${idx}`, { diameter: diam * scale, segments: 8 }, scene);
    sph.position = new Vector3(ox * scale, oy * scale, oz * scale);
    sph.scaling = new Vector3(1.15, 0.72, 1.15);
    sph.material = m;
    sph.isPickable = false;
    sph.parent = tree;
    shadow.addShadowCaster(sph);
  });
}

function buildCypressTree(scene: Scene, x: number, z: number, scale: number, shadow: ShadowGenerator) {
  const tree = new TransformNode(`cypress_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const trunkMat = mat(scene, `cypTr_${x}_${z}`, '#6B2F12');
  const folDark = mat(scene, `cypFD_${x}_${z}`, '#065F46');
  const folBright = mat(scene, `cypFB_${x}_${z}`, '#047857');

  const trunk = MeshBuilder.CreateCylinder(
    `cypBase_${x}_${z}`,
    { diameterTop: 0.28 * scale, diameterBottom: 0.45 * scale, height: 1.5 * scale, tessellation: 7 },
    scene,
  );
  trunk.position.y = 0.75 * scale;
  trunk.material = trunkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  for (let i = 0; i < 5; i++) {
    const tier = MeshBuilder.CreateSphere(
      `cypTier_${x}_${z}_${i}`,
      { diameter: (1.65 - i * 0.22) * scale, segments: 7 },
      scene,
    );
    tier.position.y = (2.0 + i * 1.15) * scale;
    tier.scaling = new Vector3(0.88, 1.45, 0.88);
    tier.material = i % 2 === 0 ? folDark : folBright;
    tier.isPickable = false;
    tier.parent = tree;
    shadow.addShadowCaster(tier);
  }
}

function buildBlossomTree(
  scene: Scene,
  x: number,
  z: number,
  scale: number,
  bloomHex: string,
  shadow: ShadowGenerator,
) {
  const tree = new TransformNode(`blossom_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  const trunkMat = mat(scene, `blTr_${x}_${z}`, '#78350F');
  const leafMat = mat(scene, `blLf_${x}_${z}`, '#22C55E');
  const bloomMat = mat(scene, `blFl_${x}_${z}`, bloomHex);

  const trunk = MeshBuilder.CreateCylinder(
    `blBase_${x}_${z}`,
    { diameterTop: 0.36 * scale, diameterBottom: 0.62 * scale, height: 2.7 * scale, tessellation: 8 },
    scene,
  );
  trunk.position.y = 1.35 * scale;
  trunk.material = trunkMat;
  trunk.parent = tree;
  shadow.addShadowCaster(trunk);

  const puffs: [number, number, number, number, boolean][] = [
    [0, 3.6, 0, 2.9, true],
    [-1.1, 3.25, 0.7, 2.2, true],
    [1.15, 3.3, -0.6, 2.25, true],
    [0.2, 4.35, 0.25, 2.15, true],
    [-0.45, 2.9, -0.65, 1.8, false],
    [0.55, 2.95, 0.65, 1.8, false],
  ];
  puffs.forEach(([ox, oy, oz, diam, isBloom], idx) => {
    const sph = MeshBuilder.CreateSphere(`blP_${x}_${z}_${idx}`, { diameter: diam * scale, segments: 7 }, scene);
    sph.position = new Vector3(ox * scale, oy * scale, oz * scale);
    sph.material = isBloom ? bloomMat : leafMat;
    sph.isPickable = false;
    sph.parent = tree;
    shadow.addShadowCaster(sph);
  });
}

function buildBentCoconutPalm(
  scene: Scene,
  x: number,
  z: number,
  scale: number,
  leanAngle: number,
  shadow: ShadowGenerator,
) {
  const tree = new TransformNode(`bentPalm_${x}_${z}`, scene);
  tree.position = new Vector3(x, 0, z);
  tree.rotation.y = leanAngle;
  const trunkMat = mat(scene, `bpTr_${x}_${z}`, '#92400E');
  const leafMat = mat(scene, `bpLf_${x}_${z}`, '#16A34A');
  const nutMat = mat(scene, `bpNut_${x}_${z}`, '#713F12');

  let curZ = 0;
  let curY = 0;
  for (let s = 0; s < 5; s++) {
    const seg = MeshBuilder.CreateCylinder(
      `bpSeg_${x}_${z}_${s}`,
      { diameterTop: (0.44 - s * 0.04) * scale, diameterBottom: (0.5 - s * 0.04) * scale, height: 0.95 * scale, tessellation: 7 },
      scene,
    );
    curY += 0.82 * scale;
    curZ += s * 0.16 * scale;
    seg.position = new Vector3(0, curY - 0.4 * scale, curZ);
    seg.rotation.x = 0.08 * (s + 1);
    seg.material = trunkMat;
    seg.parent = tree;
    shadow.addShadowCaster(seg);
  }

  for (let c = 0; c < 3; c++) {
    const ca = (c / 3) * Math.PI * 2;
    const nut = MeshBuilder.CreateSphere(`bpN_${x}_${z}_${c}`, { diameter: 0.34 * scale, segments: 6 }, scene);
    nut.position = new Vector3(Math.cos(ca) * 0.28 * scale, curY - 0.15 * scale, curZ + Math.sin(ca) * 0.28 * scale);
    nut.material = nutMat;
    nut.isPickable = false;
    nut.parent = tree;
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const frond = MeshBuilder.CreateBox(
      `bpFr_${x}_${z}_${i}`,
      { width: 0.65 * scale, height: 0.12 * scale, depth: 2.35 * scale },
      scene,
    );
    frond.position = new Vector3(Math.sin(a) * 1.1 * scale, curY + 0.1 * scale, curZ + Math.cos(a) * 1.1 * scale);
    frond.rotation.y = a;
    frond.rotation.x = 0.36;
    frond.material = leafMat;
    frond.isPickable = false;
    frond.parent = tree;
    shadow.addShadowCaster(frond);
  }
}

function buildFlowerPlanterBed(
  scene: Scene,
  x: number,
  z: number,
  radius: number,
  palette: string[],
  count = 6,
) {
  const bed = new TransformNode(`flowerBed_${x.toFixed(1)}_${z.toFixed(1)}`, scene);
  bed.position = new Vector3(x, 0, z);

  const soil = MeshBuilder.CreateCylinder(
    `fbSoil_${x.toFixed(1)}_${z.toFixed(1)}`,
    { diameter: radius * 2, height: 0.14, tessellation: 10 },
    scene,
  );
  soil.position.y = 0.05;
  soil.material = mat(scene, `fbSoilM_${x.toFixed(1)}_${z.toFixed(1)}`, '#166534');
  soil.isPickable = false;
  soil.parent = bed;

  const rim = MeshBuilder.CreateTorus(
    `fbRim_${x.toFixed(1)}_${z.toFixed(1)}`,
    { diameter: radius * 2.02, thickness: 0.12, tessellation: 12 },
    scene,
  );
  rim.position.y = 0.08;
  rim.material = mat(scene, `fbRimM_${x.toFixed(1)}_${z.toFixed(1)}`, '#E2E8F0');
  rim.isPickable = false;
  rim.parent = bed;

  const centerMat = mat(scene, `fbCenM_${x.toFixed(1)}_${z.toFixed(1)}`, '#FEF08A');
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.3;
    const dist = i === 0 ? 0 : radius * 0.56;
    const fx = Math.cos(a) * dist;
    const fz = Math.sin(a) * dist;
    const petalCol = palette[i % palette.length];

    const blossom = MeshBuilder.CreateSphere(
      `fbFl_${x.toFixed(1)}_${z.toFixed(1)}_${i}`,
      { diameter: 0.34, segments: 5 },
      scene,
    );
    blossom.position = new Vector3(fx, 0.24, fz);
    blossom.scaling = new Vector3(1.15, 0.55, 1.15);
    blossom.material = mat(scene, `fbFlM_${x.toFixed(1)}_${z.toFixed(1)}_${i}`, petalCol);
    blossom.isPickable = false;
    blossom.parent = bed;

    const cen = MeshBuilder.CreateSphere(
      `fbCt_${x.toFixed(1)}_${z.toFixed(1)}_${i}`,
      { diameter: 0.14, segments: 4 },
      scene,
    );
    cen.position = new Vector3(fx, 0.31, fz);
    cen.material = centerMat;
    cen.isPickable = false;
    cen.parent = bed;
  }
}

function surroundBuildingWithFlowers(
  scene: Scene,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  isClearFn: (tx: number, tz: number) => boolean,
  customPalettes?: [[string, string, string], [string, string, string], [string, string, string]],
) {
  const palettes = customPalettes || [
    ['#F43F5E', '#FACC15', '#FB923C'],
    ['#A855F7', '#EC4899', '#38BDF8'],
    ['#F59E0B', '#F8FAFC', '#EF4444'],
  ];
  const corners: [number, number][] = [
    [cx - halfW - 0.9, cz - halfD - 0.85],
    [cx + halfW + 0.9, cz - halfD - 0.85],
    [cx - halfW - 0.9, cz + halfD + 0.85],
    [cx + halfW + 0.9, cz + halfD + 0.85],
  ];
  corners.forEach(([fx, fz], idx) => {
    if (isClearFn(fx, fz)) {
      buildFlowerPlanterBed(scene, fx, fz, 0.72, palettes[idx % palettes.length], 5);
    }
  });
}

interface BuiltTuanGuruHandle {
  hotspot: InteractiveHotspot;
  rig: AvatarRig;
  markerAnim: { mesh: TransformNode | Mesh; speed: number; baseY: number; spin?: boolean };
  halo: Mesh;
  startPos: Vector3;
}

function buildTuanGuruNpc(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  isRoadBeltFn?: (tx: number, tz: number) => boolean,
): BuiltTuanGuruHandle {
  const isClearRoad = (tx: number, tz: number) => {
    const r = Math.hypot(tx, tz);
    if (r < 6.8) return false;
    if (r >= 9.4 && r <= 17.4) return false;
    if (isRoadBeltFn && isRoadBeltFn(tx, tz)) return false;
    if (!isRoadBeltFn && r >= 56.2 && r <= 71.2) return false;
    return true;
  };
  // Scenic resting grove landmark so players know where Tuan Guru's base sanctuary is
  if (isClearRoad(x - 3.6, z - 2.8)) buildPineTree(scene, x - 3.6, z - 2.8, 1.15, shadow);
  if (isClearRoad(x + 3.8, z - 2.6)) buildPineTree(scene, x + 3.8, z - 2.6, 1.05, shadow);
  if (isClearRoad(x - 3.8, z + 2.8)) buildLushCanopyTree(scene, x - 3.8, z + 2.8, 1.05, shadow);
  if (isClearRoad(x + 3.4, z + 3.1)) buildLushCanopyTree(scene, x + 3.4, z + 3.1, 0.95, shadow);
  if (isClearRoad(x, z - 4.2)) buildBambooCluster(scene, x, z - 4.2, 1.0, shadow);
  if (isClearRoad(x - 2.2, z + 0.5)) buildFloweringBush(scene, x - 2.2, z + 0.5, 0.9, '#FACC15');
  if (isClearRoad(x + 2.2, z + 0.6)) buildFloweringBush(scene, x + 2.2, z + 0.6, 0.9, '#FB7185');

  const matStone = MeshBuilder.CreateCylinder(
    `tgStone_${islandSlug}`,
    { diameter: 4.2, height: 0.14, tessellation: 16 },
    scene,
  );
  const tgTheme = getIslandVisualTheme(islandSlug).tuanGuru;
  matStone.position = new Vector3(x, 0.05, z);
  matStone.material = mat(scene, `tgStoneM_${islandSlug}`, tgTheme.stone);
  matStone.receiveShadows = true;

  const isEng = islandSlug === 'english-island';
  const startX = x;
  const startZ = z;

  const halo = MeshBuilder.CreateTorus(
    `tgHalo_${islandSlug}`,
    { diameter: 3.1, thickness: 0.14, tessellation: 18 },
    scene,
  );
  halo.position = new Vector3(startX, 0.12, startZ);
  halo.material = mat(scene, `tgHaloM_${islandSlug}`, tgTheme.halo, tgTheme.sash);

  const tgRig = buildAvatarRig(
    scene,
    `npc_tuan_guru_${islandSlug}`,
    {
      gender: 'male',
      hairStyle: 'short',
      hairColor: '#E2E8F0',
      shirtColor: tgTheme.shirt,
      pantsColor: tgTheme.pants,
      shoeColor: '#78350F',
      skinColor: '#E5B28A',
      accessory: 'glasses',
      characterName: isEng ? 'Master Tutor' : 'Tuan Guru',
    },
    isEng ? 'Master Tutor · Exploring' : 'Tuan Guru · Jelajah Pulau',
    shadow,
  );
  tgRig.root.position = new Vector3(startX, 0, startZ);

  const peci = MeshBuilder.CreateCylinder(
    `tgPeci_${islandSlug}`,
    { diameterTop: 0.44, diameterBottom: 0.48, height: 0.24, tessellation: 10 },
    scene,
  );
  peci.position = new Vector3(0, 0.36, 0);
  peci.material = mat(scene, `tgPeciM_${islandSlug}`, tgTheme.peci);
  peci.parent = tgRig.headNode;

  const sash = MeshBuilder.CreateBox(
    `tgSash_${islandSlug}`,
    { width: 0.18, height: 0.82, depth: 0.42 },
    scene,
  );
  sash.position = new Vector3(-0.22, 1.12, 0.02);
  sash.material = mat(scene, `tgSashM_${islandSlug}`, tgTheme.sash);
  sash.parent = tgRig.bodyGroup;

  // Floating golden star marker high above Tuan Guru so explorer can spot him anywhere (even on rooftops!)
  const marker = MeshBuilder.CreatePolyhedron(`tgMarker_${islandSlug}`, { type: 1, size: 0.48 }, scene);
  marker.position = new Vector3(startX, 4.2, startZ);
  marker.material = mat(scene, `tgMarkerM_${islandSlug}`, '#FACC15', '#EAB308');
  const markerAnim: BuiltTuanGuruHandle['markerAnim'] = {
    mesh: marker,
    speed: 2.3,
    baseY: 4.2,
    spin: true,
  };
  animatedMeshes.push(markerAnim);

  const hotspot: InteractiveHotspot = {
    id: 'npc_tuan_guru',
    kind: 'tuan_guru',
    label: isEng ? 'Master Tutor (Exploring Island)' : 'Tuan Guru (Sedang Berkeliling Pulau)',
    sublabel: isEng
      ? 'You met the Master Tutor! Press [E] for advice & special missions.'
      : 'Kamu bertemu Tuan Guru! Tekan [E] untuk mendengar nasehat & menjalankan misi khusus.',
    position: new Vector3(startX, 0, startZ),
    radius: 4.2,
    autoOpenOnEnter: true,
    mesh: tgRig.root,
  };

  return {
    hotspot,
    rig: tgRig,
    markerAnim,
    halo,
    startPos: new Vector3(startX, 0, startZ),
  };
}

function buildPortal(
  scene: Scene,
  id: string,
  x: number,
  z: number,
  colorHex: string,
  label: string,
  targetIsland: string,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  isEng = false,
): InteractiveHotspot {
  const group = new TransformNode(`portal_${id}`, scene);
  group.position = new Vector3(x, 0, z);

  const base = MeshBuilder.CreateCylinder(
    `portalBase_${id}`,
    { diameter: 4.0, height: 0.4, tessellation: 14 },
    scene,
  );
  base.position.y = 0.2;
  base.material = mat(scene, `pBaseMat_${id}`, '#E2E8F0');
  base.parent = group;

  const arch = MeshBuilder.CreateTorus(
    `portalArch_${id}`,
    { diameter: 3.4, thickness: 0.34, tessellation: 18 },
    scene,
  );
  arch.position.y = 2.1;
  arch.material = mat(scene, `pArchMat_${id}`, colorHex, colorHex);
  arch.parent = group;

  const core = MeshBuilder.CreateDisc(`portalCore_${id}`, { radius: 1.45, tessellation: 16 }, scene);
  core.position.y = 2.1;
  core.material = mat(scene, `pCoreMat_${id}`, colorHex, colorHex, 0.48);
  core.material.backFaceCulling = false;
  core.parent = group;

  animatedMeshes.push({ mesh: arch, speed: 1.8, baseY: 2.1, spin: true });

  return {
    id,
    kind: 'portal',
    label: isEng ? `Portal to ${label}` : `Portal ke ${label}`,
    sublabel: isEng
      ? 'Press [E] or tap Action to travel to this island'
      : 'Tekan [E] atau ketuk Aksi untuk berpindah pulau',
    position: new Vector3(x, 0, z),
    radius: 3.5,
    targetIsland,
    mesh: group,
  };
}

function buildHabitBooth(
  scene: Scene,
  id: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  platforms?: PlatformCollider[],
): InteractiveHotspot {
  const group = new TransformNode(`habitBooth_${id}`, scene);
  group.position = new Vector3(x, 0, z);

  const base = MeshBuilder.CreateBox(`hbBase_${id}`, { width: 3.8, height: 0.35, depth: 3.0 }, scene);
  base.position.y = 0.175;
  base.material = mat(scene, `hbBaseMat_${id}`, '#F8FAFC');
  base.parent = group;

  const counter = MeshBuilder.CreateBox(`hbCounter_${id}`, { width: 2.8, height: 1.1, depth: 1.0 }, scene);
  counter.position = new Vector3(0, 0.72, 0.35);
  counter.material = mat(scene, `hbCountMat_${id}`, '#059669');
  counter.parent = group;
  shadow.addShadowCaster(counter);

  const canopy = MeshBuilder.CreateBox(`hbCanopy_${id}`, { width: 3.8, height: 0.28, depth: 3.0 }, scene);
  canopy.position.y = 2.8;
  canopy.material = mat(scene, `hbCanMat_${id}`, '#FACC15');
  canopy.parent = group;
  shadow.addShadowCaster(canopy);

  const pillarMat = mat(scene, `hbPilMat_${id}`, '#E2E8F0');
  const trimMat = mat(scene, `hbPilTrim_${id}`, '#047857');
  for (const [px, pz] of [
    [-1.68, -1.28],
    [1.68, -1.28],
    [-1.68, 1.28],
    [1.68, 1.28],
  ] as [number, number][]) {
    const pillar = MeshBuilder.CreateCylinder(
      `hbPil_${id}_${px}_${pz}`,
      { diameter: 0.18, height: 2.38, tessellation: 10 },
      scene,
    );
    pillar.position = new Vector3(px, 1.52, pz);
    pillar.material = pillarMat;
    pillar.parent = group;
    shadow.addShadowCaster(pillar);

    const collar = MeshBuilder.CreateCylinder(
      `hbPilCol_${id}_${px}_${pz}`,
      { diameter: 0.24, height: 0.14, tessellation: 10 },
      scene,
    );
    collar.position = new Vector3(px, 0.42, pz);
    collar.material = trimMat;
    collar.parent = group;
  }

  const star = MeshBuilder.CreatePolyhedron(`hbStar_${id}`, { type: 1, size: 0.5 }, scene);
  star.position = new Vector3(0, 3.5, 0);
  star.material = mat(scene, `hbStarMat_${id}`, '#10B981', '#059669');
  star.parent = group;
  animatedMeshes.push({ mesh: star, speed: 2.2, baseY: 3.5, spin: true });

  const isEng = id === 'english-island';
  const sign = makeSignPlane(
    scene,
    `hbSign_${id}`,
    isEng ? '7 GREAT HABITS STATION' : 'POS 7 KEBIASAAN HEBAT',
    '#065F46',
    '#FEF08A',
    3.8,
    0.8,
  );
  sign.position = new Vector3(0, 4.35, 0);
  sign.parent = group;

  platforms?.push({
    id: `hb_col_${id}`,
    minX: x - 1.55,
    maxX: x + 1.55,
    minZ: z - 0.35,
    maxZ: z + 0.95,
    minY: 0,
    topY: 1.45,
  });

  return {
    id,
    kind: 'habit',
    label: isEng ? '7 Great Habits Station' : 'Pos 7 Kebiasaan Anak Indonesia Hebat',
    sublabel: isEng
      ? "Approach or press [E] — Automatic daily habit mission!"
      : 'Hampiri atau tekan [E] — Misi 7 Kebiasaan otomatis sesuai waktu/acak!',
    position: new Vector3(x, 0, z),
    radius: 3.6,
    autoOpenOnEnter: true,
    mesh: group,
  };
}

function buildMathChallengeBooth(
  scene: Scene,
  id: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  platforms?: PlatformCollider[],
): InteractiveHotspot {
  const group = new TransformNode(`mathBooth_${id}`, scene);
  group.position = new Vector3(x, 0, z);

  const base = MeshBuilder.CreateCylinder(
    `mbBase_${id}`,
    { diameter: 4.2, height: 0.35, tessellation: 8 },
    scene,
  );
  base.position.y = 0.175;
  base.material = mat(scene, `mbBaseMat_${id}`, '#EFF6FF');
  base.parent = group;

  const desk = MeshBuilder.CreateBox(`mbDesk_${id}`, { width: 2.6, height: 1.15, depth: 1.1 }, scene);
  desk.position = new Vector3(0, 0.75, 0.25);
  desk.material = mat(scene, `mbDeskMat_${id}`, '#1D4ED8');
  desk.parent = group;
  shadow.addShadowCaster(desk);

  const roof = MeshBuilder.CreateCylinder(
    `mbRoof_${id}`,
    { diameterTop: 0.3, diameterBottom: 4.2, height: 1.3, tessellation: 6 },
    scene,
  );
  roof.position.y = 3.2;
  roof.material = mat(scene, `mbRoofMat_${id}`, '#F59E0B');
  roof.parent = group;
  shadow.addShadowCaster(roof);

  const mbPilMat = mat(scene, `mbPilMat_${id}`, '#CBD5E1');
  const mbPilCapMat = mat(scene, `mbPilCap_${id}`, '#1D4ED8');
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const px = Math.cos(ang) * 1.68;
    const pz = Math.sin(ang) * 1.68;
    const pillar = MeshBuilder.CreateCylinder(
      `mbPil_${id}_${i}`,
      { diameter: 0.18, height: 2.28, tessellation: 10 },
      scene,
    );
    pillar.position = new Vector3(px, 1.47, pz);
    pillar.material = mbPilMat;
    pillar.parent = group;
    shadow.addShadowCaster(pillar);

    const cap = MeshBuilder.CreateCylinder(
      `mbPilCap_${id}_${i}`,
      { diameter: 0.24, height: 0.14, tessellation: 10 },
      scene,
    );
    cap.position = new Vector3(px, 0.41, pz);
    cap.material = mbPilCapMat;
    cap.parent = group;
  }

  const cube = MeshBuilder.CreateBox(`mbCube_${id}`, { size: 0.75 }, scene);
  cube.position = new Vector3(0, 4.25, 0);
  cube.material = mat(scene, `mbCubeMat_${id}`, '#FACC15', '#CA8A04');
  cube.parent = group;
  animatedMeshes.push({ mesh: cube, speed: 2.4, baseY: 4.25, spin: true });

  const isEng = id === 'english-island';
  const sign = makeSignPlane(
    scene,
    `mbSign_${id}`,
    isEng ? 'QUICK MATH ARENA' : 'ARENA HITUNG CEPAT',
    '#1E3A8A',
    '#FDE047',
    3.6,
    0.8,
  );
  sign.position = new Vector3(0, 5.1, 0);
  sign.parent = group;

  platforms?.push({
    id: `mb_col_${id}`,
    minX: x - 1.4,
    maxX: x + 1.4,
    minZ: z - 0.4,
    maxZ: z + 0.9,
    minY: 0,
    topY: 1.45,
  });

  return {
    id: `math_${id}`,
    kind: 'math',
    label: isEng ? 'Quick Math Arena (+ − × ÷)' : 'Arena Hitung Cepat (+ − × ÷)',
    sublabel: isEng
      ? 'Approach or press [E] for 5 Quick Math questions & earn XP/Coins!'
      : 'Hampiri atau tekan [E] untuk Tantangan 5 Soal Dasar & tambah XP/Koin!',
    position: new Vector3(x, 0, z),
    radius: 3.6,
    autoOpenOnEnter: true,
    mesh: group,
  };
}

function buildIslandClockTower(
  scene: Scene,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  isEng = false,
  platforms?: PlatformCollider[],
): { hotspot: InteractiveHotspot; updateClock: (now: Date) => void } {
  const tower = new TransformNode('clockTowerRoot', scene);
  tower.position = new Vector3(x, 0, z);

  const plinth = MeshBuilder.CreateBox('ctPlinth', { width: 4.2, height: 0.6, depth: 4.2 }, scene);
  plinth.position.y = 0.3;
  plinth.material = mat(scene, 'ctPlinthMat', '#E2E8F0');
  plinth.parent = tower;
  plinth.receiveShadows = true;

  const column = MeshBuilder.CreateBox('ctColumn', { width: 2.6, height: 5.8, depth: 2.6 }, scene);
  column.position.y = 3.4;
  column.material = mat(scene, 'ctColMat', '#1E3A8A');
  column.parent = tower;
  shadow.addShadowCaster(column);

  const cap = MeshBuilder.CreateCylinder(
    'ctCap',
    { diameterTop: 0.2, diameterBottom: 3.8, height: 1.9, tessellation: 4 },
    scene,
  );
  cap.position.y = 7.25;
  cap.rotation.y = Math.PI / 4;
  cap.material = mat(scene, 'ctCapMat', '#FACC15');
  cap.parent = tower;
  shadow.addShadowCaster(cap);

  const clockTex = new DynamicTexture('islandClockTex', { width: 512, height: 256 }, scene, true);
  clockTex.hasAlpha = false;
  const clockMat = new StandardMaterial('islandClockFaceMat', scene);
  clockMat.diffuseTexture = clockTex;
  clockMat.emissiveTexture = clockTex;
  clockMat.specularColor = Color3.Black();

  for (const [zOff, rotY] of [
    [1.36, 0],
    [-1.36, Math.PI],
  ]) {
    const face = MeshBuilder.CreatePlane(`ctFace_${zOff}`, { width: 2.4, height: 1.2 }, scene);
    face.position = new Vector3(0, 5.1, zOff);
    face.rotation.y = rotY;
    face.material = clockMat;
    face.parent = tower;
  }

  let lastRenderedSec = -1;
  const updateClock = (now: Date) => {
    const sec = now.getSeconds();
    if (sec === lastRenderedSec) return;
    lastRenderedSec = sec;

    const ctx = clockTex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 236);

    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    const period = getPeriodLabel(now.getHours(), isEng);

    ctx.fillStyle = '#93C5FD';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isEng ? `ISLAND TIME · ${period.toUpperCase()}` : `WAKTU PULAU · ${period.toUpperCase()}`,
      256,
      56,
    );

    ctx.fillStyle = '#FACC15';
    ctx.font = 'bold 88px monospace';
    ctx.fillText(`${hh}:${mm}:${ss}`, 256, 146);

    ctx.fillStyle = '#34D399';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(isEng ? 'SYNCED WITH LIVE CLOCK' : 'SELARAS WAKTU SEKARANG', 256, 214);

    clockTex.update();
  };

  updateClock(new Date());

  platforms?.push({
    id: 'clock_tower_col',
    minX: x - 2.15,
    maxX: x + 2.15,
    minZ: z - 2.15,
    maxZ: z + 2.15,
    minY: 0,
    topY: 6.5,
  });

  return {
    hotspot: {
      id: 'island_clock_tower',
      kind: 'clock',
      label: isEng ? 'Clock Tower & Daily Schedule' : 'Menara Waktu & Jadwal 7 Kebiasaan',
      sublabel: isEng
        ? "Press [E] to view today's automatic 7 Habits schedule"
        : 'Tekan [E] untuk melihat Jadwal Otomatis 7 Kebiasaan Hari Ini',
      position: new Vector3(x, 0, z),
      radius: 4.0,
      mesh: tower,
    },
    updateClock,
  };
}

function buildCoinPickup(
  scene: Scene,
  id: string,
  itemId: string,
  x: number,
  y: number,
  z: number,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  isEng = false,
): InteractiveHotspot {
  const coin = MeshBuilder.CreateCylinder(
    `coin_${id}`,
    { diameter: 0.9, height: 0.2, tessellation: 16 },
    scene,
  );
  coin.rotation.x = Math.PI / 2;
  coin.position = new Vector3(x, y, z);
  coin.material = mat(scene, `coinMat_${id}`, '#FACC15', '#EAB308');
  animatedMeshes.push({ mesh: coin, speed: 3.2, baseY: y, spin: true });

  return {
    id,
    kind: 'coin',
    label: isEng ? 'Bonus Coin (+5 Coins)' : 'Koin Bonus (+5 Koin)',
    sublabel: isEng ? 'Touch to collect bonus coin!' : 'Sentuh untuk mengambil koin bonus!',
    position: new Vector3(x, y, z),
    radius: 2.35,
    itemId,
    mesh: coin,
  };
}

function buildKeyPickup(
  scene: Scene,
  id: string,
  itemId: string,
  label: string,
  x: number,
  y: number,
  z: number,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  isEng = false,
): InteractiveHotspot {
  const root = new TransformNode(`keyRoot_${id}`, scene);
  root.position = new Vector3(x, y, z);

  const keyMat = mat(scene, `keyMat_${id}`, '#FDE047', '#CA8A04');
  const ring = MeshBuilder.CreateTorus(`keyRing_${id}`, { diameter: 0.72, thickness: 0.16, tessellation: 12 }, scene);
  ring.position.y = 0.38;
  ring.material = keyMat;
  ring.parent = root;

  const shaft = MeshBuilder.CreateBox(`keyShaft_${id}`, { width: 0.16, height: 0.78, depth: 0.16 }, scene);
  shaft.position.y = -0.18;
  shaft.material = keyMat;
  shaft.parent = root;

  const tooth = MeshBuilder.CreateBox(`keyTooth_${id}`, { width: 0.32, height: 0.16, depth: 0.16 }, scene);
  tooth.position = new Vector3(0.16, -0.42, 0);
  tooth.material = keyMat;
  tooth.parent = root;

  animatedMeshes.push({ mesh: root, speed: 2.5, baseY: y, spin: true });

  return {
    id,
    kind: 'key',
    label,
    sublabel: isEng ? 'Map Puzzle Key — touch to collect!' : 'Kunci Teka-Teki Peta — sentuh untuk mengumpulkan!',
    position: new Vector3(x, y, z),
    radius: 2.5,
    itemId,
    mesh: root,
  };
}

function buildFiveStoryJumpTower(
  scene: Scene,
  islandSlug: string,
  originX: number,
  originZ: number,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
) {
  // 5-story spiral-stepped tower: each floor rises by 1.15 units (comfortably jumpable with max jump height 1.68)
  const floors = [
    { id: 'lt1', x: originX - 4.2, z: originZ - 1.2, w: 3.8, d: 3.8, topY: 1.15, color: '#38BDF8', hasCoin: true },
    { id: 'lt2', x: originX - 0.6, z: originZ - 1.2, w: 3.8, d: 3.8, topY: 2.3, color: '#3B82F6', hasCoin: true },
    { id: 'lt3', x: originX + 3.0, z: originZ - 1.2, w: 3.8, d: 3.8, topY: 3.45, color: '#6366F1', hasCoin: true },
    { id: 'lt4', x: originX + 3.0, z: originZ + 2.4, w: 3.8, d: 3.8, topY: 4.6, color: '#8B5CF6', hasCoin: true },
    { id: 'lt5', x: originX - 1.0, z: originZ + 2.4, w: 4.8, d: 4.2, topY: 5.75, color: '#F59E0B', hasCoin: false },
  ];

  const isEng = islandSlug === 'english-island';
  floors.forEach((f, idx) => {
    const box = MeshBuilder.CreateBox(`tower5_${f.id}`, { width: f.w, height: f.topY, depth: f.d }, scene);
    box.position = new Vector3(f.x, f.topY / 2, f.z);
    box.material = mat(scene, `tower5Mat_${f.id}`, f.color);
    box.receiveShadows = true;
    shadow.addShadowCaster(box);

    // Subtle floor trim ring so each story level looks architectural
    const trim = MeshBuilder.CreateBox(
      `tower5Trim_${f.id}`,
      { width: f.w + 0.14, height: 0.16, depth: f.d + 0.14 },
      scene,
    );
    trim.position = new Vector3(f.x, f.topY - 0.08, f.z);
    trim.material = mat(scene, `tower5TrimMat_${f.id}`, '#F8FAFC');

    platforms.push({
      id: `tower5_${f.id}`,
      minX: f.x - f.w / 2,
      maxX: f.x + f.w / 2,
      minZ: f.z - f.d / 2,
      maxZ: f.z + f.d / 2,
      topY: f.topY,
      solidHeight: f.topY,
    });

    if (f.hasCoin) {
      hotspots.push(
        buildCoinPickup(
          scene,
          `coin_${islandSlug}_lt${idx + 1}`,
          `coin_${islandSlug}_lt${idx + 1}`,
          f.x,
          f.topY + 0.9,
          f.z,
          animatedMeshes,
          isEng,
        ),
      );
    }
  });

  const sign = makeSignPlane(
    scene,
    'jumpTower5Sign',
    isEng ? '5-FLOOR TOWER · COINS & KEY' : 'GEDUNG 5 LANTAI · KOIN & KUNCI',
    '#1E3A8A',
    '#FDE047',
    4.4,
    0.85,
  );
  sign.position = new Vector3(originX - 1.0, 8.0, originZ + 2.4);

  hotspots.push(
    buildKeyPickup(
      scene,
      `key_${islandSlug}_tower`,
      `key_${islandSlug}_tower`,
      isEng ? '5th Floor Map Key' : 'Kunci Peta Lantai 5',
      originX - 1.0,
      6.7,
      originZ + 2.4,
      animatedMeshes,
      isEng,
    ),
  );
}

interface CivicPlacementConfig {
  hospitalPos: [number, number];
  libraryPos: [number, number];
  policePos: [number, number];
  firePos: [number, number];
  parkKeyPos: [number, number];
  groundCoins: [number, number][];
}

function buildCivicBuildings(
  scene: Scene,
  islandSlug: string,
  placement: CivicPlacementConfig,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
) {
  const isEng = islandSlug === 'english-island';
  // 1. Rumah Sakit / Pos Medis (Berongga Bisa Dimasuki + Atap Helipad Tetap Bisa Dinaiki!)
  const [hx, hz] = placement.hospitalPos;
  const hosp = new TransformNode('hospitalRoot', scene);
  hosp.position = new Vector3(hx, 0, hz);

  const hospWallMat = mat(scene, `hospWallMat_${islandSlug}`, '#FFFFFF');
  const hospTrimMat = mat(scene, `hospTrimMat_${islandSlug}`, '#EF4444');
  const hospGlassMat = mat(scene, `hospGlassMat_${islandSlug}`, '#BAE6FD', '#0EA5E9', 0.25);
  const hospFloorMat = mat(scene, `hospFloorMat_${islandSlug}`, '#E2E8F0');
  const hospSheetMat = mat(scene, `hospSheetMat_${islandSlug}`, '#38BDF8');
  const hospPillowMat = mat(scene, `hospPillowMat_${islandSlug}`, '#F8FAFC');
  const hospDeskMat = mat(scene, `hospDeskMat_${islandSlug}`, '#0284C7');
  const hospCrossMat = mat(scene, `hospCrossMat_${islandSlug}`, '#DC2626', '#B91C1C');
  const hospLampMat = mat(scene, `hospLampMat_${islandSlug}`, '#FEF9C3', '#FEF08A');

  const hFloor = MeshBuilder.CreateBox(`hospFloor_${islandSlug}`, { width: 7.8, height: 0.12, depth: 6.4 }, scene);
  hFloor.position.y = 0.03;
  hFloor.material = hospFloorMat;
  hFloor.receiveShadows = true;
  hFloor.parent = hosp;

  // Side walls X = ±3.65 with panoramic clinic windows
  [-3.65, 3.65].forEach((wx, wi) => {
    for (const wz of [-2.15, 2.15]) {
      const pil = MeshBuilder.CreateBox(`hospSPil_${wi}_${wz}`, { width: 0.4, height: 3.45, depth: 1.9 }, scene);
      pil.position = new Vector3(wx, 1.725, wz);
      pil.material = hospWallMat;
      pil.parent = hosp;
      shadow.addShadowCaster(pil);
    }
    const win = MeshBuilder.CreateBox(`hospSWin_${wi}`, { width: 0.14, height: 2.3, depth: 2.4 }, scene);
    win.position = new Vector3(wx, 1.75, 0);
    win.material = hospGlassMat;
    win.isPickable = false;
    win.parent = hosp;

    const sill = MeshBuilder.CreateBox(`hospSSill_${wi}`, { width: 0.42, height: 0.65, depth: 2.4 }, scene);
    sill.position = new Vector3(wx, 0.325, 0);
    sill.material = hospWallMat;
    sill.parent = hosp;

    platforms.push({
      id: `hosp_swall_${wi}`,
      minX: hx + wx - 0.25,
      maxX: hx + wx + 0.25,
      minZ: hz - 3.1,
      maxZ: hz + 3.1,
      minY: 0,
      topY: 3.74,
    });
  });

  // Front (-Z) & Back (+Z) Walls with Wide Open 2.4m Walk-In Doors
  [-2.95, 2.95].forEach((wz, fi) => {
    [-2.45, 2.45].forEach((px, pi) => {
      const pil = MeshBuilder.CreateBox(`hospFPil_${fi}_${pi}`, { width: 2.5, height: 3.45, depth: 0.4 }, scene);
      pil.position = new Vector3(px, 1.725, wz);
      pil.material = hospWallMat;
      pil.parent = hosp;
      shadow.addShadowCaster(pil);

      platforms.push({
        id: `hosp_fpil_${fi}_${pi}`,
        minX: hx + px - 1.25,
        maxX: hx + px + 1.25,
        minZ: hz + wz - 0.24,
        maxZ: hz + wz + 0.24,
        minY: 0,
        topY: 3.74,
      });
    });

    const lintel = MeshBuilder.CreateBox(`hospLint_${fi}`, { width: 2.5, height: 0.96, depth: 0.4 }, scene);
    lintel.position = new Vector3(0, 2.97, wz);
    lintel.material = hospWallMat;
    lintel.parent = hosp;

    const doorFrame = MeshBuilder.CreateBox(`hospDFrame_${fi}`, { width: 2.55, height: 0.16, depth: 0.56 }, scene);
    doorFrame.position = new Vector3(0, 2.48, wz);
    doorFrame.material = hospTrimMat;
    doorFrame.parent = hosp;

    const doorMat = MeshBuilder.CreateBox(`hospMat_${fi}`, { width: 2.1, height: 0.04, depth: 0.9 }, scene);
    doorMat.position = new Vector3(0, 0.08, wz + (wz < 0 ? -0.25 : 0.25));
    doorMat.material = hospTrimMat;
    doorMat.isPickable = false;
    doorMat.parent = hosp;

    platforms.push({
      id: `hosp_lintel_${fi}`,
      minX: hx - 1.25,
      maxX: hx + 1.25,
      minZ: hz + wz - 0.24,
      maxZ: hz + wz + 0.24,
      minY: 2.4,
      topY: 3.74,
    });

    // Red Cross mounted safely above open doorway lintel
    const crossV = MeshBuilder.CreateBox(`hospCrossV_${fi}`, { width: 0.24, height: 0.72, depth: 0.14 }, scene);
    crossV.position = new Vector3(0, 3.0, wz + (wz < 0 ? -0.24 : 0.24));
    crossV.material = hospCrossMat;
    crossV.parent = hosp;

    const crossH = MeshBuilder.CreateBox(`hospCrossH_${fi}`, { width: 0.72, height: 0.24, depth: 0.14 }, scene);
    crossH.position = new Vector3(0, 3.0, wz + (wz < 0 ? -0.24 : 0.24));
    crossH.material = hospCrossMat;
    crossH.parent = hosp;
  });

  // Interior Clinic Furniture (Center aisle X ∈ [-1.1, +1.1] clear for walk-through)
  const hospLamp = MeshBuilder.CreateBox(`hospLamp_${islandSlug}`, { width: 2.2, height: 0.1, depth: 1.0 }, scene);
  hospLamp.position = new Vector3(0, 3.36, 0);
  hospLamp.material = hospLampMat;
  hospLamp.isPickable = false;
  hospLamp.parent = hosp;

  const hospDesk = MeshBuilder.CreateBox(`hospDesk_${islandSlug}`, { width: 1.35, height: 0.95, depth: 2.3 }, scene);
  hospDesk.position = new Vector3(-2.35, 0.475, 0);
  hospDesk.material = hospDeskMat;
  hospDesk.parent = hosp;
  const hospMonitor = MeshBuilder.CreateBox(`hospMon_${islandSlug}`, { width: 0.16, height: 0.45, depth: 0.65 }, scene);
  hospMonitor.position = new Vector3(-2.45, 1.18, 0.2);
  hospMonitor.material = hospGlassMat;
  hospMonitor.parent = hosp;
  platforms.push({
    id: `hosp_desk`,
    minX: hx - 3.05,
    maxX: hx - 1.65,
    minZ: hz - 1.15,
    maxZ: hz + 1.15,
    minY: 0,
    topY: 1.02,
  });

  [-1.35, 1.35].forEach((bz, bi) => {
    const bedFrame = MeshBuilder.CreateBox(`hospBed_${bi}`, { width: 1.85, height: 0.56, depth: 1.15 }, scene);
    bedFrame.position = new Vector3(2.25, 0.28, bz);
    bedFrame.material = hospSheetMat;
    bedFrame.parent = hosp;
    const pillow = MeshBuilder.CreateBox(`hospPillow_${bi}`, { width: 0.45, height: 0.18, depth: 0.78 }, scene);
    pillow.position = new Vector3(2.85, 0.63, bz);
    pillow.material = hospPillowMat;
    pillow.parent = hosp;
    platforms.push({
      id: `hosp_bed_${bi}`,
      minX: hx + 1.3,
      maxX: hx + 3.2,
      minZ: hz + bz - 0.6,
      maxZ: hz + bz + 0.6,
      minY: 0,
      topY: 0.66,
    });
  });

  const medCab = MeshBuilder.CreateBox(`hospMedCab_${islandSlug}`, { width: 0.65, height: 1.85, depth: 1.1 }, scene);
  medCab.position = new Vector3(3.0, 0.925, 0);
  medCab.material = hospWallMat;
  medCab.parent = hosp;
  platforms.push({
    id: `hosp_medcab`,
    minX: hx + 2.65,
    maxX: hx + 3.35,
    minZ: hz - 0.55,
    maxZ: hz + 0.55,
    minY: 0,
    topY: 1.9,
  });

  const hRoof = MeshBuilder.CreateBox('hospRoof', { width: 7.9, height: 0.34, depth: 6.5 }, scene);
  hRoof.position.y = 3.57;
  hRoof.material = hospTrimMat;
  hRoof.parent = hosp;

  // Climbable side steps leading up to Hospital rooftop (y=1.18 -> y=2.36 -> rooftop y=3.74)
  const hStep1 = MeshBuilder.CreateBox('hospStep1', { width: 2.1, height: 1.18, depth: 2.2 }, scene);
  hStep1.position = new Vector3(4.95, 0.59, 1.3);
  hStep1.material = mat(scene, 'hospStep1Mat', '#CBD5E1');
  hStep1.parent = hosp;

  const hStep2 = MeshBuilder.CreateBox('hospStep2', { width: 2.1, height: 2.36, depth: 2.2 }, scene);
  hStep2.position = new Vector3(4.95, 1.18, -1.0);
  hStep2.material = mat(scene, 'hospStep2Mat', '#94A3B8');
  hStep2.parent = hosp;

  platforms.push(
    { id: 'hosp_step1', minX: hx + 3.9, maxX: hx + 6.0, minZ: hz + 0.2, maxZ: hz + 2.4, topY: 1.18 },
    { id: 'hosp_step2', minX: hx + 3.9, maxX: hx + 6.0, minZ: hz - 2.1, maxZ: hz + 0.1, topY: 2.36 },
    { id: 'hosp_roof', minX: hx - 3.95, maxX: hx + 3.95, minZ: hz - 3.25, maxZ: hz + 3.25, minY: 3.3, topY: 3.74 },
  );
  hotspots.push(
    buildCoinPickup(
      scene,
      `coin_${islandSlug}_hosp_roof`,
      `coin_${islandSlug}_hosp_roof`,
      hx,
      4.65,
      hz,
      animatedMeshes,
      isEng,
    ),
  );

  const hospSign = makeSignPlane(
    scene,
    'hospSign',
    isEng ? 'MEDICAL CLINIC · WALK INSIDE' : 'RUMAH SAKIT · BISA MASUK',
    '#991B1B',
    '#FFFFFF',
    4.4,
    0.85,
  );
  hospSign.position = new Vector3(0, 5.2, 0);
  hospSign.parent = hosp;

  hotspots.push({
    id: 'civic_hospital',
    kind: 'hospital',
    label: isEng ? 'Medical Clinic & Health Post' : 'Rumah Sakit & Pos Medis',
    sublabel: isEng
      ? 'Walk inside to the reception desk & press [E] to restore full Hearts!'
      : 'Masuk lewat pintu lalu tekan [E] di meja dokter untuk mengisi penuh Nyawa!',
    position: new Vector3(hx - 1.3, 0, hz),
    radius: 2.35,
    autoOpenOnEnter: false,
    mesh: hosp,
  });

  // 2. Perpustakaan (Berongga Bisa Dimasuki + Rak Buku + Atap Tetap Bisa Dinaiki!)
  const [lx, lz] = placement.libraryPos;
  const lib = new TransformNode('libraryRoot', scene);
  lib.position = new Vector3(lx, 0, lz);

  const libWallMat = mat(scene, `libWallMat_${islandSlug}`, '#FEF3C7');
  const libBlueMat = mat(scene, `libBlueMat_${islandSlug}`, '#1D4ED8');
  const libFloorMat = mat(scene, `libFloorMat_${islandSlug}`, '#B45309');
  const libWoodMat = mat(scene, `libWoodMat_${islandSlug}`, '#78350F');
  const libGlassMat = mat(scene, `libGlassMat_${islandSlug}`, '#BFDBFE', '#60A5FA', 0.25);
  const libLampMat = mat(scene, `libLampMat_${islandSlug}`, '#FEF9C3', '#FDE047');
  const bookPalette = ['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#A855F7'];

  const lFloor = MeshBuilder.CreateBox(`libFloor_${islandSlug}`, { width: 7.8, height: 0.12, depth: 6.4 }, scene);
  lFloor.position.y = 0.03;
  lFloor.material = libFloorMat;
  lFloor.receiveShadows = true;
  lFloor.parent = lib;

  [-3.65, 3.65].forEach((wx, wi) => {
    for (const wz of [-2.15, 2.15]) {
      const pil = MeshBuilder.CreateBox(`libSPil_${wi}_${wz}`, { width: 0.4, height: 3.35, depth: 1.9 }, scene);
      pil.position = new Vector3(wx, 1.675, wz);
      pil.material = libWallMat;
      pil.parent = lib;
      shadow.addShadowCaster(pil);
    }
    const win = MeshBuilder.CreateBox(`libSWin_${wi}`, { width: 0.14, height: 2.2, depth: 2.4 }, scene);
    win.position = new Vector3(wx, 1.72, 0);
    win.material = libGlassMat;
    win.isPickable = false;
    win.parent = lib;

    const sill = MeshBuilder.CreateBox(`libSSill_${wi}`, { width: 0.42, height: 0.65, depth: 2.4 }, scene);
    sill.position = new Vector3(wx, 0.325, 0);
    sill.material = libWallMat;
    sill.parent = lib;

    platforms.push({
      id: `lib_swall_${wi}`,
      minX: lx + wx - 0.25,
      maxX: lx + wx + 0.25,
      minZ: lz - 3.1,
      maxZ: lz + 3.1,
      minY: 0,
      topY: 3.64,
    });
  });

  [-2.95, 2.95].forEach((wz, fi) => {
    [-2.45, 2.45].forEach((px, pi) => {
      const pil = MeshBuilder.CreateBox(`libFPil_${fi}_${pi}`, { width: 2.5, height: 3.35, depth: 0.4 }, scene);
      pil.position = new Vector3(px, 1.675, wz);
      pil.material = libWallMat;
      pil.parent = lib;
      shadow.addShadowCaster(pil);

      platforms.push({
        id: `lib_fpil_${fi}_${pi}`,
        minX: lx + px - 1.25,
        maxX: lx + px + 1.25,
        minZ: lz + wz - 0.24,
        maxZ: lz + wz + 0.24,
        minY: 0,
        topY: 3.64,
      });
    });

    const lintel = MeshBuilder.CreateBox(`libLint_${fi}`, { width: 2.5, height: 0.88, depth: 0.4 }, scene);
    lintel.position = new Vector3(0, 2.91, wz);
    lintel.material = libWallMat;
    lintel.parent = lib;

    const archTrim = MeshBuilder.CreateBox(`libArch_${fi}`, { width: 2.55, height: 0.16, depth: 0.56 }, scene);
    archTrim.position = new Vector3(0, 2.44, wz);
    archTrim.material = libBlueMat;
    archTrim.parent = lib;

    const rug = MeshBuilder.CreateBox(`libMat_${fi}`, { width: 2.1, height: 0.04, depth: 0.9 }, scene);
    rug.position = new Vector3(0, 0.08, wz + (wz < 0 ? -0.25 : 0.25));
    rug.material = libBlueMat;
    rug.isPickable = false;
    rug.parent = lib;

    platforms.push({
      id: `lib_lintel_${fi}`,
      minX: lx - 1.25,
      maxX: lx + 1.25,
      minZ: lz + wz - 0.24,
      maxZ: lz + wz + 0.24,
      minY: 2.38,
      topY: 3.64,
    });
  });

  // Interior Library Furniture: Librarian Desk (Left) + Colorful Bookshelves & Reading Table (Right)
  const libLamp = MeshBuilder.CreateBox(`libLamp_${islandSlug}`, { width: 2.2, height: 0.1, depth: 1.0 }, scene);
  libLamp.position = new Vector3(0, 3.24, 0);
  libLamp.material = libLampMat;
  libLamp.isPickable = false;
  libLamp.parent = lib;

  const libDesk = MeshBuilder.CreateBox(`libDesk_${islandSlug}`, { width: 1.35, height: 0.95, depth: 2.2 }, scene);
  libDesk.position = new Vector3(-2.3, 0.475, 0);
  libDesk.material = libWoodMat;
  libDesk.parent = lib;
  const bookStack = MeshBuilder.CreateBox(`libBStack_${islandSlug}`, { width: 0.42, height: 0.28, depth: 0.55 }, scene);
  bookStack.position = new Vector3(-2.2, 1.09, -0.35);
  bookStack.material = mat(scene, `libStackMat_${islandSlug}`, '#EF4444');
  bookStack.parent = lib;
  platforms.push({
    id: `lib_desk`,
    minX: lx - 3.0,
    maxX: lx - 1.6,
    minZ: lz - 1.1,
    maxZ: lz + 1.1,
    minY: 0,
    topY: 1.02,
  });

  [-1.55, 1.55].forEach((sz, si) => {
    const shelf = MeshBuilder.CreateBox(`libShelf_${si}`, { width: 0.72, height: 2.35, depth: 1.65 }, scene);
    shelf.position = new Vector3(2.85, 1.175, sz);
    shelf.material = libWoodMat;
    shelf.parent = lib;

    for (let r = 0; r < 3; r++) {
      const bookRow = MeshBuilder.CreateBox(`libBooks_${si}_${r}`, { width: 0.48, height: 0.34, depth: 1.4 }, scene);
      bookRow.position = new Vector3(2.74, 0.58 + r * 0.65, sz);
      bookRow.material = mat(scene, `libBookMat_${si}_${r}`, bookPalette[(si * 2 + r) % bookPalette.length]);
      bookRow.parent = lib;
    }

    platforms.push({
      id: `lib_shelf_${si}`,
      minX: lx + 2.45,
      maxX: lx + 3.25,
      minZ: lz + sz - 0.85,
      maxZ: lz + sz + 0.85,
      minY: 0,
      topY: 2.42,
    });
  });

  const readTable = MeshBuilder.CreateBox(`libRTable_${islandSlug}`, { width: 1.15, height: 0.78, depth: 1.35 }, scene);
  readTable.position = new Vector3(1.8, 0.39, 0);
  readTable.material = libWoodMat;
  readTable.parent = lib;
  platforms.push({
    id: `lib_rtable`,
    minX: lx + 1.2,
    maxX: lx + 2.4,
    minZ: lz - 0.7,
    maxZ: lz + 0.7,
    minY: 0,
    topY: 0.85,
  });

  const lDeck = MeshBuilder.CreateBox('libDeck', { width: 7.9, height: 0.34, depth: 6.5 }, scene);
  lDeck.position.y = 3.47;
  lDeck.material = libBlueMat;
  lDeck.parent = lib;

  const lStep1 = MeshBuilder.CreateBox('libStep1', { width: 2.1, height: 1.15, depth: 2.2 }, scene);
  lStep1.position = new Vector3(-4.95, 0.575, 1.2);
  lStep1.material = mat(scene, 'libStep1Mat', '#93C5FD');
  lStep1.parent = lib;

  const lStep2 = MeshBuilder.CreateBox('libStep2', { width: 2.1, height: 2.3, depth: 2.2 }, scene);
  lStep2.position = new Vector3(-4.95, 1.15, -1.1);
  lStep2.material = mat(scene, 'libStep2Mat', '#60A5FA');
  lStep2.parent = lib;

  platforms.push(
    { id: 'lib_step1', minX: lx - 6.0, maxX: lx - 3.9, minZ: lz + 0.1, maxZ: lz + 2.3, topY: 1.15 },
    { id: 'lib_step2', minX: lx - 6.0, maxX: lx - 3.9, minZ: lz - 2.2, maxZ: lz, topY: 2.3 },
    { id: 'lib_roof', minX: lx - 3.95, maxX: lx + 3.95, minZ: lz - 3.25, maxZ: lz + 3.25, minY: 3.2, topY: 3.64 },
  );

  hotspots.push(
    buildKeyPickup(
      scene,
      `key_${islandSlug}_library`,
      `key_${islandSlug}_library`,
      isEng ? 'Library Roof Map Key' : 'Kunci Peta Atap Perpustakaan',
      lx,
      4.55,
      lz,
      animatedMeshes,
      isEng,
    ),
  );

  const libSign = makeSignPlane(
    scene,
    'libSign',
    isEng ? 'LIBRARY · WALK INSIDE' : 'PERPUSTAKAAN · BISA MASUK',
    '#1E3A8A',
    '#FDE047',
    4.4,
    0.85,
  );
  libSign.position = new Vector3(0, 5.4, 0);
  libSign.parent = lib;

  hotspots.push({
    id: 'civic_library',
    kind: 'library',
    label: isEng ? 'Kampung Inggris Library' : 'Perpustakaan Daerah Pulau',
    sublabel: isEng
      ? 'Walk inside to the librarian desk & press [E] for Homework & Map Keys!'
      : 'Masuk lewat pintu lalu tekan [E] di meja pustakawan untuk Misi PR & Kunci Peta',
    position: new Vector3(lx - 1.3, 0, lz),
    radius: 2.35,
    autoOpenOnEnter: false,
    mesh: lib,
  });

  const [pkx, pkz] = placement.parkKeyPos;
  hotspots.push(
    buildKeyPickup(
      scene,
      `key_${islandSlug}_park`,
      `key_${islandSlug}_park`,
      isEng ? 'Island Park Map Key' : 'Kunci Peta Taman Pulau',
      pkx,
      1.1,
      pkz,
      animatedMeshes,
      isEng,
    ),
  );

  placement.groundCoins.forEach(([cx, cz], i) => {
    const idx = i + 1;
    hotspots.push(
      buildCoinPickup(
        scene,
        `coin_${islandSlug}_ground_${idx}`,
        `coin_${islandSlug}_ground_${idx}`,
        cx,
        0.95,
        cz,
        animatedMeshes,
        isEng,
      ),
    );
  });

  // 3. Pos Polisi
  const [px, pz] = placement.policePos;
  const pol = new TransformNode('policeRoot', scene);
  pol.position = new Vector3(px, 0, pz);

  const pBody = MeshBuilder.CreateBox('polBody', { width: 4.6, height: 2.8, depth: 3.8 }, scene);
  pBody.position.y = 1.4;
  pBody.material = mat(scene, 'polBodyMat', '#EFF6FF');
  pBody.parent = pol;
  shadow.addShadowCaster(pBody);

  const pRoof = MeshBuilder.CreateBox('polRoof', { width: 4.9, height: 0.45, depth: 4.1 }, scene);
  pRoof.position.y = 3.0;
  pRoof.material = mat(scene, 'polRoofMat', '#1E40AF');
  pRoof.parent = pol;

  const siren = MeshBuilder.CreateBox('polSiren', { width: 1.0, height: 0.35, depth: 0.4 }, scene);
  siren.position.y = 3.4;
  siren.material = mat(scene, 'polSirenMat', '#3B82F6', '#2563EB');
  siren.parent = pol;

  const polSign = makeSignPlane(
    scene,
    'polSign',
    isEng ? 'SAFETY POST · ANTI-DRUGS' : 'POS POLISI · ANTI NARKOBA',
    '#1E3A8A',
    '#FFFFFF',
    3.6,
    0.78,
  );
  polSign.position = new Vector3(0, 4.3, 0);
  polSign.parent = pol;

  platforms.push({
    id: `pol_col_${islandSlug}`,
    minX: px - 2.35,
    maxX: px + 2.35,
    minZ: pz - 1.95,
    maxZ: pz + 1.95,
    minY: 0,
    topY: 3.3,
  });

  hotspots.push({
    id: 'civic_police',
    kind: 'police',
    label: isEng ? 'School Safety & Police Post' : 'Pos Polisi Keamanan Sekolah',
    sublabel: isEng
      ? 'Press [E] for traffic safety, anti-drug & crime prevention quiz!'
      : 'Tekan [E] untuk Kuis Lalu Lintas, Anti-Narkoba & Pencegahan Kejahatan!',
    position: new Vector3(px, 0, pz),
    radius: 4.0,
    mesh: pol,
  });

  // 4. Pos Pemadam Kebakaran (Climbable Watchtower Rooftop!)
  const [fx, fz] = placement.firePos;
  const fire = new TransformNode('fireRoot', scene);
  fire.position = new Vector3(fx, 0, fz);

  const fBody = MeshBuilder.CreateBox('fireBody', { width: 5.0, height: 3.1, depth: 4.2 }, scene);
  fBody.position.y = 1.55;
  fBody.material = mat(scene, 'fireBodyMat', '#DC2626');
  fBody.parent = fire;
  shadow.addShadowCaster(fBody);

  const fDoor = MeshBuilder.CreateBox('fireDoor', { width: 2.6, height: 2.2, depth: 0.2 }, scene);
  fDoor.position = new Vector3(0, 1.1, 2.12);
  fDoor.material = mat(scene, 'fireDoorMat', '#E2E8F0');
  fDoor.parent = fire;

  const fRoof = MeshBuilder.CreateBox('fireRoof', { width: 5.3, height: 0.35, depth: 4.5 }, scene);
  fRoof.position.y = 3.25;
  fRoof.material = mat(scene, 'fireRoofMat', '#FACC15');
  fRoof.parent = fire;

  const fStep1 = MeshBuilder.CreateBox('fireStep1', { width: 2.0, height: 1.15, depth: 2.0 }, scene);
  fStep1.position = new Vector3(3.6, 0.575, 1.0);
  fStep1.material = mat(scene, 'fireStep1Mat', '#FCA5A5');
  fStep1.parent = fire;

  const fStep2 = MeshBuilder.CreateBox('fireStep2', { width: 2.0, height: 2.3, depth: 2.0 }, scene);
  fStep2.position = new Vector3(3.6, 1.15, -1.1);
  fStep2.material = mat(scene, 'fireStep2Mat', '#F87171');
  fStep2.parent = fire;

  platforms.push(
    { id: 'fire_step1', minX: fx + 2.6, maxX: fx + 4.6, minZ: fz, maxZ: fz + 2.0, topY: 1.15 },
    { id: 'fire_step2', minX: fx + 2.6, maxX: fx + 4.6, minZ: fz - 2.1, maxZ: fz - 0.1, topY: 2.3 },
    { id: 'fire_roof', minX: fx - 2.65, maxX: fx + 2.65, minZ: fz - 2.25, maxZ: fz + 2.25, topY: 3.42 },
  );
  hotspots.push(
    buildCoinPickup(
      scene,
      `coin_${islandSlug}_fire_roof`,
      `coin_${islandSlug}_fire_roof`,
      fx,
      4.3,
      fz,
      animatedMeshes,
      isEng,
    ),
  );

  const fireSign = makeSignPlane(
    scene,
    'fireSign',
    isEng ? 'FIRE STATION · CLIMB ROOF' : 'POS DAMKAR · ATAP BISA NAIK',
    '#991B1B',
    '#FEF08A',
    4.0,
    0.78,
  );
  fireSign.position = new Vector3(0, 4.9, 0);
  fireSign.parent = fire;

  hotspots.push({
    id: 'civic_fire',
    kind: 'fire',
    label: isEng ? 'Fire & Rescue Station' : 'Pos Pemadam Kebakaran (Damkar)',
    sublabel: isEng
      ? 'Press [E] for fire extinguishing & disaster readiness quiz!'
      : 'Tekan [E] untuk Kuis Memadamkan Api & Siaga Bencana!',
    position: new Vector3(fx, 0, fz),
    radius: 4.0,
    mesh: fire,
  });
}

function buildRingRoad(scene: Scene, centerRadius: number, islandSlug = 'smile-central') {
  const segments = 56;
  const rCol = getIslandVisualTheme(islandSlug).roadColors;
  const roadMat = mat(scene, 'ringRoadMat', '#334155');
  const twoWheelLaneMat = mat(scene, 'ringBikeLaneMat', rCol.bikeLane);
  const bikeStripeMat = mat(scene, 'ringBikeStripeMat', '#ECFDF5');
  const lineMat = mat(scene, 'ringLineMat', rCol.dash);
  const segArc = (2 * Math.PI * (centerRadius + 3.8)) / segments + 0.42;
  const twoWheelRadius = centerRadius - 2.6;
  const dividerRadius = centerRadius - 1.65;
  const yellowCenterRadius = centerRadius + 0.8;

  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * centerRadius;
    const z = Math.sin(a) * centerRadius;

    // Widened asphalt road holding Two-Wheeler Lane + Car Lane + Bus/Truck Lane
    const slab = MeshBuilder.CreateBox(
      `roadSlab_${i}`,
      { width: 7.4, height: 0.05, depth: segArc },
      scene,
    );
    slab.position = new Vector3(x, 0.02, z);
    slab.rotation.y = -a;
    slab.material = roadMat;
    slab.receiveShadows = true;

    // Dedicated painted Two-Wheeler asphalt strip for Scooters, Motorcycles & Bicycles
    const bikeStrip = MeshBuilder.CreateBox(
      `roadTwoWheelStrip_${i}`,
      { width: 1.85, height: 0.056, depth: segArc * 0.96 },
      scene,
    );
    bikeStrip.position = new Vector3(Math.cos(a) * twoWheelRadius, 0.024, Math.sin(a) * twoWheelRadius);
    bikeStrip.rotation.y = -a;
    bikeStrip.material = twoWheelLaneMat;
    bikeStrip.receiveShadows = true;

    // Crisp white lane divider separating Two-Wheelers from Cars/Buses
    const bikeDivider = MeshBuilder.CreateBox(
      `roadBikeDiv_${i}`,
      { width: 0.16, height: 0.06, depth: segArc * 0.96 },
      scene,
    );
    bikeDivider.position = new Vector3(Math.cos(a) * dividerRadius, 0.028, Math.sin(a) * dividerRadius);
    bikeDivider.rotation.y = -a;
    bikeDivider.material = bikeStripeMat;

    if (i % 2 === 0) {
      const dash = MeshBuilder.CreateBox(
        `roadDash_${i}`,
        { width: 0.25, height: 0.06, depth: segArc * 0.55 },
        scene,
      );
      dash.position = new Vector3(Math.cos(a) * yellowCenterRadius, 0.03, Math.sin(a) * yellowCenterRadius);
      dash.rotation.y = -a;
      dash.material = lineMat;
    }
  }
}

function buildCenterRingRoad(scene: Scene, centerRadius: number, islandSlug = 'smile-central') {
  const segments = 36;
  const rCol = getIslandVisualTheme(islandSlug).roadColors;
  const roadMat = mat(scene, 'cRoadMat', '#334155');
  const curbMat = mat(scene, 'cRoadCurbMat', rCol.curb);
  const dashMat = mat(scene, 'cRoadDashMat', rCol.dash);
  const zebraMat = mat(scene, 'cRoadZebraMat', '#FFFFFF');
  const segArc = (2 * Math.PI * (centerRadius + 2.6)) / segments + 0.34;

  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * centerRadius;
    const z = Math.sin(a) * centerRadius;

    const slab = MeshBuilder.CreateBox(`cRoadSlab_${i}`, { width: 5.2, height: 0.055, depth: segArc }, scene);
    slab.position = new Vector3(x, 0.022, z);
    slab.rotation.y = -a;
    slab.material = roadMat;
    slab.receiveShadows = true;

    for (const curbOff of [-2.65, 2.65]) {
      const cr = centerRadius + curbOff;
      const curb = MeshBuilder.CreateBox(`cRoadCurb_${i}_${curbOff}`, { width: 0.28, height: 0.09, depth: segArc }, scene);
      curb.position = new Vector3(Math.cos(a) * cr, 0.04, Math.sin(a) * cr);
      curb.rotation.y = -a;
      curb.material = curbMat;
      curb.receiveShadows = true;
    }

    if (i % 2 === 0) {
      const dash = MeshBuilder.CreateBox(`cRoadDash_${i}`, { width: 0.2, height: 0.062, depth: segArc * 0.52 }, scene);
      dash.position = new Vector3(x, 0.03, z);
      dash.rotation.y = -a;
      dash.material = dashMat;
    }
  }

  // 4 cardinal zebra crosswalks connecting the central fountain plaza to the town
  for (const ang of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    for (let s = -2; s <= 2; s++) {
      const strip = MeshBuilder.CreateBox(`cZebra_${ang.toFixed(1)}_${s}`, { width: 3.6, height: 0.066, depth: 0.42 }, scene);
      const rOff = centerRadius;
      const perp = s * 0.72;
      strip.position = new Vector3(
        Math.cos(ang) * rOff - Math.sin(ang) * perp,
        0.032,
        Math.sin(ang) * rOff + Math.cos(ang) * perp,
      );
      strip.rotation.y = -ang;
      strip.material = zebraMat;
    }
  }
}

function buildTrafficLightPole(
  scene: Scene,
  id: string,
  x: number,
  z: number,
  rotY: number,
  phaseOffset: number,
  platforms: PlatformCollider[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
) {
  const root = new TransformNode(`tl_${id}`, scene);
  root.position = new Vector3(x, 0, z);
  root.rotation.y = rotY;

  const poleMat = mat(scene, `tlPoleM_${id}`, '#1E293B');
  const boxMat = mat(scene, `tlBoxM_${id}`, '#0F172A');

  const base = MeshBuilder.CreateCylinder(`tlBase_${id}`, { diameter: 0.56, height: 0.25, tessellation: 10 }, scene);
  base.position.y = 0.125;
  base.material = poleMat;
  base.parent = root;

  const post = MeshBuilder.CreateCylinder(`tlPost_${id}`, { diameter: 0.24, height: 4.8, tessellation: 10 }, scene);
  post.position.y = 2.4;
  post.material = poleMat;
  post.parent = root;

  const arm = MeshBuilder.CreateBox(`tlArm_${id}`, { width: 2.1, height: 0.16, depth: 0.16 }, scene);
  arm.position = new Vector3(0.95, 4.65, 0);
  arm.material = poleMat;
  arm.parent = root;

  const housing = MeshBuilder.CreateBox(`tlHouse_${id}`, { width: 0.52, height: 1.45, depth: 0.44 }, scene);
  housing.position = new Vector3(1.55, 4.2, 0);
  housing.material = boxMat;
  housing.parent = root;

  const redMat = mat(scene, `tlRedM_${id}`, '#7F1D1D', '#EF4444');
  const yelMat = mat(scene, `tlYelM_${id}`, '#713F12', '#FACC15');
  const grnMat = mat(scene, `tlGrnM_${id}`, '#14532D', '#22C55E');

  const redLens = MeshBuilder.CreateSphere(`tlRed_${id}`, { diameter: 0.34, segments: 8 }, scene);
  redLens.position = new Vector3(1.55, 4.65, 0.04);
  redLens.scaling.z = 0.55;
  redLens.material = redMat;
  redLens.parent = root;

  const yelLens = MeshBuilder.CreateSphere(`tlYel_${id}`, { diameter: 0.34, segments: 8 }, scene);
  yelLens.position = new Vector3(1.55, 4.2, 0.04);
  yelLens.scaling.z = 0.55;
  yelLens.material = yelMat;
  yelLens.parent = root;

  const grnLens = MeshBuilder.CreateSphere(`tlGrn_${id}`, { diameter: 0.34, segments: 8 }, scene);
  grnLens.position = new Vector3(1.55, 3.75, 0.04);
  grnLens.scaling.z = 0.55;
  grnLens.material = grnMat;
  grnLens.parent = root;

  platforms.push({
    id: `tl_col_${id}`,
    minX: x - 0.36,
    maxX: x + 0.36,
    minZ: z - 0.36,
    maxZ: z + 0.36,
    minY: 0,
    topY: 4.9,
  });

  customAnimators.push((_dt, timeAcc) => {
    const t = (timeAcc + phaseOffset) % 12;
    const isGreen = t < 5.0;
    const isYellow = t >= 5.0 && t < 6.2;
    const isRed = t >= 6.2;
    grnMat.emissiveColor = isGreen ? Color3.FromHexString('#22C55E') : Color3.FromHexString('#052E16');
    yelMat.emissiveColor = isYellow ? Color3.FromHexString('#FACC15') : Color3.FromHexString('#271A04');
    redMat.emissiveColor = isRed ? Color3.FromHexString('#EF4444') : Color3.FromHexString('#2D0909');
  });
}

function buildCrossroadArms(
  scene: Scene,
  islandSlug: string,
  armStart: number,
  armEnd: number,
  platforms: PlatformCollider[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  outerLightOffset: number,
) {
  const rCol = getIslandVisualTheme(islandSlug).roadColors;
  const roadMat = mat(scene, `crRoadM_${islandSlug}`, '#334155');
  const dashMat = mat(scene, `crDashM_${islandSlug}`, rCol.dash);
  const curbMat = mat(scene, `crCurbM_${islandSlug}`, rCol.curb);
  const zebraMat = mat(scene, `crZebraM_${islandSlug}`, '#FFFFFF');

  const armLen = Math.max(8, armEnd - armStart);
  const mid = (armStart + armEnd) / 2;

  const arms: { x: number; z: number; rotY: number }[] = [
    { x: 0, z: mid, rotY: 0 },
    { x: 0, z: -mid, rotY: Math.PI },
    { x: mid, z: 0, rotY: Math.PI / 2 },
    { x: -mid, z: 0, rotY: -Math.PI / 2 },
  ];

  arms.forEach((arm, ai) => {
    const slab = MeshBuilder.CreateBox(`crSlab_${islandSlug}_${ai}`, { width: 6.8, height: 0.052, depth: armLen }, scene);
    slab.position = new Vector3(arm.x, 0.022, arm.z);
    slab.rotation.y = arm.rotY;
    slab.material = roadMat;
    slab.receiveShadows = true;

    for (const side of [-3.52, 3.52]) {
      const curb = MeshBuilder.CreateBox(`crCurb_${islandSlug}_${ai}_${side}`, { width: 0.28, height: 0.09, depth: armLen }, scene);
      curb.position = new Vector3(
        arm.x + Math.cos(arm.rotY) * side,
        0.04,
        arm.z - Math.sin(arm.rotY) * side,
      );
      curb.rotation.y = arm.rotY;
      curb.material = curbMat;
      curb.receiveShadows = true;
    }

    const dashCount = Math.floor(armLen / 3.8);
    for (let d = 0; d < dashCount; d++) {
      const along = armStart + 1.8 + d * 3.8;
      const dash = MeshBuilder.CreateBox(`crDash_${islandSlug}_${ai}_${d}`, { width: 0.22, height: 0.062, depth: 1.9 }, scene);
      dash.position = new Vector3(Math.sin(arm.rotY) * along, 0.031, Math.cos(arm.rotY) * along);
      dash.rotation.y = arm.rotY;
      dash.material = dashMat;
    }

    // Zebra crossing near the outer junction
    const zAlong = armEnd - 5.2;
    for (let s = -2; s <= 2; s++) {
      const strip = MeshBuilder.CreateBox(`crZeb_${islandSlug}_${ai}_${s}`, { width: 0.55, height: 0.065, depth: 2.2 }, scene);
      const perp = s * 1.1;
      strip.position = new Vector3(
        Math.sin(arm.rotY) * zAlong + Math.cos(arm.rotY) * perp,
        0.032,
        Math.cos(arm.rotY) * zAlong - Math.sin(arm.rotY) * perp,
      );
      strip.rotation.y = arm.rotY;
      strip.material = zebraMat;
    }
  });

  // 8 animated Traffic Lights: 4 at central roundabout crossroad + 4 at outer crossroad junctions
  const tlSpecs: [string, number, number, number, number][] = [
    ['ns_n', 4.6, 17.5, Math.PI, 0],
    ['ns_s', -4.6, -17.5, 0, 0],
    ['ew_e', 17.5, -4.6, -Math.PI / 2, 6.0],
    ['ew_w', -17.5, 4.6, Math.PI / 2, 6.0],
    ['out_n', -4.6, outerLightOffset, 0, 0],
    ['out_s', 4.6, -outerLightOffset, Math.PI, 0],
    ['out_e', outerLightOffset, 4.6, Math.PI / 2, 6.0],
    ['out_w', -outerLightOffset, -4.6, -Math.PI / 2, 6.0],
  ];
  tlSpecs.forEach(([tag, tx, tz, ry, phase]) => {
    buildTrafficLightPole(scene, `${islandSlug}_${tag}`, tx, tz, ry, phase, platforms, customAnimators);
  });
}

function buildSquareAndCrossRoads(
  scene: Scene,
  islandSlug: string,
  platforms: PlatformCollider[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
) {
  buildCenterRingRoad(scene, 13.5, islandSlug);
  buildCrossroadArms(scene, islandSlug, 15.8, 59.5, platforms, customAnimators, 56.5);

  const rCol = getIslandVisualTheme(islandSlug).roadColors;
  const roadMat = mat(scene, `sqRoadM_${islandSlug}`, '#334155');
  const bikeMat = mat(scene, `sqBikeM_${islandSlug}`, rCol.bikeLane);
  const bikeDivMat = mat(scene, `sqBikeDiv_${islandSlug}`, '#ECFDF5');
  const dashMat = mat(scene, `sqDashM_${islandSlug}`, rCol.dash);

  const halfSide = 62.0;
  const fullEdge = halfSide * 2 + 7.4;
  const innerBikeHalf = halfSide - 2.6;
  const innerDivHalf = halfSide - 1.65;

  const sides: { x: number; z: number; rotY: number; bx: number; bz: number; dx: number; dz: number }[] = [
    { x: 0, z: halfSide, rotY: Math.PI / 2, bx: 0, bz: innerBikeHalf, dx: 0, dz: innerDivHalf },
    { x: 0, z: -halfSide, rotY: Math.PI / 2, bx: 0, bz: -innerBikeHalf, dx: 0, dz: -innerDivHalf },
    { x: halfSide, z: 0, rotY: 0, bx: innerBikeHalf, bz: 0, dx: innerDivHalf, dz: 0 },
    { x: -halfSide, z: 0, rotY: 0, bx: -innerBikeHalf, bz: 0, dx: -innerDivHalf, dz: 0 },
  ];

  sides.forEach((s, si) => {
    const slab = MeshBuilder.CreateBox(`sqSlab_${islandSlug}_${si}`, { width: 7.4, height: 0.05, depth: fullEdge }, scene);
    slab.position = new Vector3(s.x, 0.02, s.z);
    slab.rotation.y = s.rotY;
    slab.material = roadMat;
    slab.receiveShadows = true;

    const bikeStrip = MeshBuilder.CreateBox(`sqBike_${islandSlug}_${si}`, { width: 1.85, height: 0.056, depth: fullEdge - 7.4 }, scene);
    bikeStrip.position = new Vector3(s.bx, 0.024, s.bz);
    bikeStrip.rotation.y = s.rotY;
    bikeStrip.material = bikeMat;
    bikeStrip.receiveShadows = true;

    const div = MeshBuilder.CreateBox(`sqDiv_${islandSlug}_${si}`, { width: 0.16, height: 0.06, depth: fullEdge - 7.4 }, scene);
    div.position = new Vector3(s.dx, 0.028, s.dz);
    div.rotation.y = s.rotY;
    div.material = bikeDivMat;

    for (let t = -halfSide + 5; t <= halfSide - 5; t += 6.2) {
      const dash = MeshBuilder.CreateBox(`sqDash_${islandSlug}_${si}_${t}`, { width: 0.25, height: 0.06, depth: 2.8 }, scene);
      dash.position =
        s.rotY === 0 ? new Vector3(s.x + (s.x > 0 ? 0.8 : -0.8), 0.03, t) : new Vector3(t, 0.03, s.z + (s.z > 0 ? 0.8 : -0.8));
      dash.rotation.y = s.rotY;
      dash.material = dashMat;
    }
  });
}

function buildDiamondMobaRoads(
  scene: Scene,
  islandSlug: string,
  platforms: PlatformCollider[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
) {
  buildCenterRingRoad(scene, 13.5, islandSlug);
  buildCrossroadArms(scene, islandSlug, 15.8, 63.0, platforms, customAnimators, 58.0);

  const rCol = getIslandVisualTheme(islandSlug).roadColors;
  const roadMat = mat(scene, `dmRoadM_${islandSlug}`, '#334155');
  const bikeMat = mat(scene, `dmBikeM_${islandSlug}`, rCol.bikeLane);
  const bikeDivMat = mat(scene, `dmBikeDiv_${islandSlug}`, '#ECFDF5');
  const dashMat = mat(scene, `dmDashM_${islandSlug}`, rCol.dash);
  const accentMat = mat(scene, `dmAccM_${islandSlug}`, rCol.curb, rCol.bikeLane);

  const cornerD = 66.0;
  const edgeLen = cornerD * Math.SQRT2 + 2.2;
  const edges: [number, number, number][] = [
    [cornerD * 0.5, cornerD * 0.5, -Math.PI / 4],
    [cornerD * 0.5, -cornerD * 0.5, Math.PI / 4],
    [-cornerD * 0.5, -cornerD * 0.5, -Math.PI / 4],
    [-cornerD * 0.5, cornerD * 0.5, Math.PI / 4],
  ];

  edges.forEach(([ex, ez, rotY], ei) => {
    const len = Math.hypot(ex, ez) || 1;
    const nx = ex / len;
    const nz = ez / len;

    const slab = MeshBuilder.CreateBox(`dmSlab_${islandSlug}_${ei}`, { width: 7.4, height: 0.052, depth: edgeLen }, scene);
    slab.position = new Vector3(ex, 0.022, ez);
    slab.rotation.y = rotY;
    slab.material = roadMat;
    slab.receiveShadows = true;

    const bike = MeshBuilder.CreateBox(`dmBike_${islandSlug}_${ei}`, { width: 1.85, height: 0.057, depth: edgeLen - 6.0 }, scene);
    bike.position = new Vector3(ex - nx * 2.55, 0.025, ez - nz * 2.55);
    bike.rotation.y = rotY;
    bike.material = bikeMat;
    bike.receiveShadows = true;

    const div = MeshBuilder.CreateBox(`dmDiv_${islandSlug}_${ei}`, { width: 0.16, height: 0.06, depth: edgeLen - 6.0 }, scene);
    div.position = new Vector3(ex - nx * 1.6, 0.029, ez - nz * 1.6);
    div.rotation.y = rotY;
    div.material = bikeDivMat;

    const steps = 12;
    for (let d = 0; d < steps; d++) {
      const f = (d + 0.5) / steps - 0.5;
      const dirZ = Math.cos(rotY);
      const dirX = Math.sin(rotY);
      const dash = MeshBuilder.CreateBox(`dmDash_${islandSlug}_${ei}_${d}`, { width: 0.24, height: 0.062, depth: 2.6 }, scene);
      dash.position = new Vector3(ex + nx * 0.8 + dirX * f * (edgeLen - 8), 0.031, ez + nz * 0.8 + dirZ * f * (edgeLen - 8));
      dash.rotation.y = rotY;
      dash.material = dashMat;
    }
  });

  // 4 Mobile-Legends style glowing corner junction medallions at (±66, 0) & (0, ±66)
  for (const [cx, cz] of [
    [0, cornerD],
    [cornerD, 0],
    [0, -cornerD],
    [-cornerD, 0],
  ] as [number, number][]) {
    const pad = MeshBuilder.CreateCylinder(`dmPad_${islandSlug}_${cx}_${cz}`, { diameter: 9.8, height: 0.065, tessellation: 8 }, scene);
    pad.position = new Vector3(cx, 0.028, cz);
    pad.material = roadMat;
    pad.receiveShadows = true;

    const ring = MeshBuilder.CreateTorus(`dmRing_${islandSlug}_${cx}_${cz}`, { diameter: 8.6, thickness: 0.22, tessellation: 16 }, scene);
    ring.position = new Vector3(cx, 0.055, cz);
    ring.material = accentMat;
  }
}

function buildNightFireworksFestival(
  scene: Scene,
  islandSlug: string,
  islandRadius: number,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
) {
  const palette = ['#F43F5E', '#FACC15', '#38BDF8', '#A855F7', '#10B981', '#FB923C'];
  const fireworkCount = 6;
  const starCount = 14;

  const dirVecs: Vector3[] = [];
  for (let s = 0; s < starCount; s++) {
    const phi = Math.acos(1 - (2 * (s + 0.5)) / starCount);
    const theta = Math.PI * (1 + Math.sqrt(5)) * s;
    dirVecs.push(new Vector3(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)));
  }

  for (let i = 0; i < fireworkCount; i++) {
    const ang = (i / fireworkCount) * Math.PI * 2 + 0.35;
    const rad = islandRadius * (0.48 + (i % 2) * 0.2);
    const lx = Math.cos(ang) * rad;
    const lz = Math.sin(ang) * rad;
    const peakY = 27 + (i % 3) * 6.5;
    const cycleSec = 4.6 + (i % 3) * 0.75;
    const offsetSec = i * 1.15;
    const colHex = palette[i % palette.length];
    const col2Hex = palette[(i + 2) % palette.length];

    const fwMat = mat(scene, `fwMat_${islandSlug}_${i}`, colHex, colHex);
    const fwMat2 = mat(scene, `fwMat2_${islandSlug}_${i}`, col2Hex, col2Hex);
    fwMat.disableLighting = true;
    fwMat2.disableLighting = true;

    const rocket = MeshBuilder.CreateSphere(`fwRkt_${islandSlug}_${i}`, { diameter: 0.55, segments: 6 }, scene);
    rocket.material = fwMat;
    rocket.isPickable = false;

    const stars: Mesh[] = [];
    for (let s = 0; s < starCount; s++) {
      const star = MeshBuilder.CreateSphere(`fwStar_${islandSlug}_${i}_${s}`, { diameter: 0.65, segments: 6 }, scene);
      star.material = s % 2 === 0 ? fwMat : fwMat2;
      star.isPickable = false;
      stars.push(star);
    }

    customAnimators.push((_dt, timeAcc) => {
      const t = ((timeAcc + offsetSec) % cycleSec) / cycleSec; // 0..1
      if (t < 0.34) {
        // Rising rocket streak
        const riseP = t / 0.34;
        const ease = 1 - (1 - riseP) * (1 - riseP);
        rocket.isVisible = true;
        rocket.position.set(lx, 1.5 + ease * (peakY - 1.5), lz);
        const rs = 0.8 + Math.sin(timeAcc * 22) * 0.2;
        rocket.scaling.set(rs, rs * 1.9, rs);
        for (let s = 0; s < starCount; s++) stars[s].isVisible = false;
      } else if (t < 0.88) {
        // Starburst explosion & glittering fall
        rocket.isVisible = false;
        const burstP = (t - 0.34) / 0.54;
        const spread = 11.5 * Math.sin(burstP * Math.PI * 0.52);
        const dropY = burstP * burstP * 5.2;
        const fadeScale = Math.max(0.05, 1.25 * (1 - burstP * 0.88));
        for (let s = 0; s < starCount; s++) {
          const d = dirVecs[s];
          const st = stars[s];
          st.isVisible = true;
          st.position.set(lx + d.x * spread, peakY + d.y * spread - dropY, lz + d.z * spread);
          st.scaling.setAll(fadeScale);
        }
      } else {
        rocket.isVisible = false;
        for (let s = 0; s < starCount; s++) stars[s].isVisible = false;
      }
    });
  }
}

interface FountainVariantConfig {
  tiersCount: number;
  basinTess: number;
  basinRotY: number;
  artifact:
    | 'star_crest'
    | 'globe_book'
    | 'open_book'
    | 'abacus_cube'
    | 'logic_prism'
    | 'compass_leaf'
    | 'peace_lotus'
    | 'master_crown'
    | 'orbital_rocket'
    | 'champion_trophy'
    | 'aero_wing'
    | 'galaxy_star';
  titleId: string;
  titleEn: string;
}

const FOUNTAIN_VARIANTS: Record<string, FountainVariantConfig> = {
  'smile-central': {
    tiersCount: 4,
    basinTess: 28,
    basinRotY: 0,
    artifact: 'star_crest',
    titleId: 'AIR MANCUR BINTANG HARAPAN · 4 TINGKAT',
    titleEn: 'STAR OF HOPE FOUNTAIN · 4 TIERS',
  },
  'english-island': {
    tiersCount: 3,
    basinTess: 28,
    basinRotY: 0,
    artifact: 'globe_book',
    titleId: 'AIR MANCUR GLOBE INGGRIS · 3 TINGKAT',
    titleEn: 'GLOBAL ENGLISH FOUNTAIN · 3 TIERS',
  },
  'literacy-island': {
    tiersCount: 3,
    basinTess: 24,
    basinRotY: 0,
    artifact: 'open_book',
    titleId: 'AIR MANCUR PUSTAKA · 3 TINGKAT',
    titleEn: 'LIBRARY SCROLL FOUNTAIN · 3 TIERS',
  },
  'numeracy-island': {
    tiersCount: 4,
    basinTess: 8,
    basinRotY: Math.PI / 8,
    artifact: 'abacus_cube',
    titleId: 'AIR MANCUR KUBUS NUMERASI · 4 TINGKAT',
    titleEn: 'NUMERACY CUBE FOUNTAIN · 4 TIERS',
  },
  'hots-island': {
    tiersCount: 5,
    basinTess: 4,
    basinRotY: 0,
    artifact: 'logic_prism',
    titleId: 'AIR MANCUR KRISTAL LOGIKA · 5 TINGKAT',
    titleEn: 'HOTS CRYSTAL FOUNTAIN · 5 TIERS',
  },
  'life-skill-island': {
    tiersCount: 3,
    basinTess: 8,
    basinRotY: 0,
    artifact: 'compass_leaf',
    titleId: 'AIR MANCUR KOMPAS KARYA · 3 TINGKAT',
    titleEn: 'LIFE COMPASS FOUNTAIN · 3 TIERS',
  },
  'harmony-island': {
    tiersCount: 4,
    basinTess: 12,
    basinRotY: 0,
    artifact: 'peace_lotus',
    titleId: 'AIR MANCUR TERATAI HARMONI · 4 TINGKAT',
    titleEn: 'HARMONY LOTUS FOUNTAIN · 4 TIERS',
  },
  'master-island': {
    tiersCount: 5,
    basinTess: 8,
    basinRotY: Math.PI / 8,
    artifact: 'master_crown',
    titleId: 'AIR MANCUR MAHKOTA MASTER · 5 TINGKAT',
    titleEn: 'MASTER CROWN FOUNTAIN · 5 TIERS',
  },
  'innovation-island': {
    tiersCount: 4,
    basinTess: 4,
    basinRotY: 0,
    artifact: 'orbital_rocket',
    titleId: 'AIR MANCUR ROKET INOVASI · 4 TINGKAT',
    titleEn: 'INNOVATION ROCKET FOUNTAIN · 4 TIERS',
  },
  'summit-island': {
    tiersCount: 5,
    basinTess: 10,
    basinRotY: 0,
    artifact: 'champion_trophy',
    titleId: 'AIR MANCUR PIALA PUNCAK · 5 TINGKAT',
    titleEn: 'SUMMIT TROPHY FOUNTAIN · 5 TIERS',
  },
  'bonus-sky-arena': {
    tiersCount: 2,
    basinTess: 4,
    basinRotY: Math.PI / 4,
    artifact: 'aero_wing',
    titleId: 'AIR MANCUR SAYAP LANGIT · 2 TINGKAT',
    titleEn: 'SKY WING FOUNTAIN · 2 TIERS',
  },
  'bonus-galaxy-festival': {
    tiersCount: 5,
    basinTess: 4,
    basinRotY: Math.PI / 4,
    artifact: 'galaxy_star',
    titleId: 'AIR MANCUR GALAKSI BINTANG · 5 TINGKAT',
    titleEn: 'GALAXY STAR FOUNTAIN · 5 TIERS',
  },
};

function buildCenterFourTierFountain(
  scene: Scene,
  islandSlug: string,
  platforms: PlatformCollider[],
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  isEng = false,
) {
  const root = new TransformNode(`centerFountain_${islandSlug}`, scene);
  root.position = new Vector3(0, 0, 0);

  const variant = FOUNTAIN_VARIANTS[islandSlug] || FOUNTAIN_VARIANTS['smile-central'];
  const fCol = getIslandVisualTheme(islandSlug).fountainColors;
  const stoneLight = mat(scene, `cfStoneL_${islandSlug}`, '#F1F5F9');
  const stoneMid = mat(scene, `cfStoneM_${islandSlug}`, '#CBD5E1');
  const stoneTrim = mat(scene, `cfTrim_${islandSlug}`, fCol.trim);
  const waterMat = mat(scene, `cfWater_${islandSlug}`, fCol.water, fCol.trim, 0.78);
  const plumeMat = mat(scene, `cfPlume_${islandSlug}`, fCol.plume, fCol.water, 0.85);
  const goldMat = mat(scene, `cfGold_${islandSlug}`, '#FACC15', '#CA8A04');

  // Stone plaza apron inside the central circular road (R <= 10.2)
  const plazaBase = MeshBuilder.CreateCylinder(
    `cfPlaza_${islandSlug}`,
    { diameter: 20.4, height: 0.1, tessellation: variant.basinTess === 4 ? 4 : 32 },
    scene,
  );
  plazaBase.position.y = 0.025;
  plazaBase.rotation.y = variant.basinRotY;
  plazaBase.material = mat(scene, `cfPlazaM_${islandSlug}`, fCol.plaza);
  plazaBase.receiveShadows = true;
  plazaBase.parent = root;

  // Main ground-level fountain pool basin (outer radius ~5m)
  const poolBase = MeshBuilder.CreateCylinder(
    `cfPoolBase_${islandSlug}`,
    { diameter: 9.8, height: 0.46, tessellation: variant.basinTess },
    scene,
  );
  poolBase.position.y = 0.23;
  poolBase.rotation.y = variant.basinRotY;
  poolBase.material = stoneLight;
  poolBase.receiveShadows = true;
  poolBase.parent = root;
  shadow.addShadowCaster(poolBase);

  const poolRim = MeshBuilder.CreateTorus(
    `cfPoolRim_${islandSlug}`,
    { diameter: 9.5, thickness: 0.44, tessellation: Math.max(8, variant.basinTess) },
    scene,
  );
  poolRim.position.y = 0.54;
  poolRim.rotation.y = variant.basinRotY;
  poolRim.material = stoneTrim;
  poolRim.parent = root;

  const poolWater = MeshBuilder.CreateCylinder(
    `cfPoolWater_${islandSlug}`,
    { diameter: 8.85, height: 0.14, tessellation: variant.basinTess },
    scene,
  );
  poolWater.position.y = 0.48;
  poolWater.rotation.y = variant.basinRotY;
  poolWater.material = waterMat;
  poolWater.parent = root;

  // Varied N-Tier Cascading Fountain Bowls (2 to 5 tiers per island)
  const allTiers: { y: number; bowlDiam: number; colDiam: number; colH: number; waterDiam: number }[] = [];
  for (let idx = 0; idx < variant.tiersCount; idx++) {
    const frac = idx / Math.max(1, variant.tiersCount - 1);
    const bowlDiam = 7.2 - frac * 5.0;
    allTiers.push({
      y: 1.2 + idx * 0.96,
      bowlDiam,
      colDiam: 2.35 - frac * 1.45,
      colH: idx === 0 ? 0.85 : 0.95,
      waterDiam: bowlDiam * 0.88,
    });
  }

  const tierWaterRings: Mesh[] = [];
  const tierStreams: Mesh[] = [];
  allTiers.forEach((t, idx) => {
    const col = MeshBuilder.CreateCylinder(
      `cfCol_${islandSlug}_${idx}`,
      { diameter: t.colDiam, height: t.colH, tessellation: Math.min(16, Math.max(6, variant.basinTess)) },
      scene,
    );
    col.position.y = t.y - t.colH / 2;
    col.rotation.y = variant.basinRotY;
    col.material = stoneMid;
    col.parent = root;
    shadow.addShadowCaster(col);

    const bowl = MeshBuilder.CreateCylinder(
      `cfBowl_${islandSlug}_${idx}`,
      { diameterTop: t.bowlDiam, diameterBottom: t.bowlDiam * 0.62, height: 0.32, tessellation: variant.basinTess },
      scene,
    );
    bowl.position.y = t.y;
    bowl.rotation.y = variant.basinRotY;
    bowl.material = stoneLight;
    bowl.parent = root;
    shadow.addShadowCaster(bowl);

    const rimBand = MeshBuilder.CreateTorus(
      `cfTierRim_${islandSlug}_${idx}`,
      { diameter: t.bowlDiam * 0.96, thickness: 0.13, tessellation: Math.max(8, variant.basinTess) },
      scene,
    );
    rimBand.position.y = t.y + 0.16;
    rimBand.rotation.y = variant.basinRotY;
    rimBand.material = stoneTrim;
    rimBand.parent = root;

    const wDisc = MeshBuilder.CreateCylinder(
      `cfTierW_${islandSlug}_${idx}`,
      { diameter: t.waterDiam, height: 0.08, tessellation: variant.basinTess },
      scene,
    );
    wDisc.position.y = t.y + 0.15;
    wDisc.rotation.y = variant.basinRotY;
    wDisc.material = waterMat;
    wDisc.isPickable = false;
    wDisc.parent = root;
    tierWaterRings.push(wDisc);

    const curtainH = idx === 0 ? 0.7 : 0.88;
    const cascade = MeshBuilder.CreateCylinder(
      `cfCasc_${islandSlug}_${idx}`,
      { diameterTop: t.waterDiam * 0.97, diameterBottom: t.waterDiam * 1.03, height: curtainH, tessellation: Math.max(8, variant.basinTess) },
      scene,
    );
    cascade.position.y = t.y - curtainH / 2 + 0.06;
    cascade.rotation.y = variant.basinRotY;
    cascade.material = plumeMat;
    cascade.isPickable = false;
    cascade.parent = root;
    tierStreams.push(cascade);
  });

  const topTierY = allTiers[allTiers.length - 1].y;

  // Golden Statue Pedestal + Side Water Jet Plumes
  const spire = MeshBuilder.CreateCylinder(
    `cfSpire_${islandSlug}`,
    { diameterTop: 0.62, diameterBottom: 0.92, height: 0.9, tessellation: 12 },
    scene,
  );
  spire.position.y = topTierY + 0.55;
  spire.material = goldMat;
  spire.parent = root;

  const sidePlumes: Mesh[] = [];
  for (let j = 0; j < 4; j++) {
    const ja = (j * Math.PI) / 2;
    const sp = MeshBuilder.CreateCylinder(
      `cfSideJet_${islandSlug}_${j}`,
      { diameterTop: 0.28, diameterBottom: 0.12, height: 1.1, tessellation: 8 },
      scene,
    );
    sp.position = new Vector3(Math.cos(ja) * 0.95, topTierY + 0.58, Math.sin(ja) * 0.95);
    sp.rotation.z = -Math.cos(ja) * 0.25;
    sp.rotation.x = Math.sin(ja) * 0.25;
    sp.material = plumeMat;
    sp.isPickable = false;
    sp.parent = root;
    sidePlumes.push(sp);
  }

  // Unique Sculpted Island Statue / Artifact / Symbol on Top of the Fountain
  const artNode = new TransformNode(`cfArt_${islandSlug}`, scene);
  const artBaseY = topTierY + 1.55;
  artNode.position.y = artBaseY;
  artNode.parent = root;

  const accentEmissive = mat(scene, `cfArtAcc_${islandSlug}`, fCol.trim, fCol.water);
  const whiteArt = mat(scene, `cfArtW_${islandSlug}`, '#FFFFFF');
  const darkArt = mat(scene, `cfArtD_${islandSlug}`, '#1E293B');

  switch (variant.artifact) {
    case 'star_crest': {
      for (let i = 0; i < 3; i++) {
        const bar = MeshBuilder.CreateBox(`cfStarB_${islandSlug}_${i}`, { width: 1.75, height: 0.42, depth: 0.34 }, scene);
        bar.rotation.z = (i * Math.PI) / 3;
        bar.material = goldMat;
        bar.parent = artNode;
      }
      const halo = MeshBuilder.CreateTorus(`cfStarH_${islandSlug}`, { diameter: 2.25, thickness: 0.16, tessellation: 20 }, scene);
      halo.material = accentEmissive;
      halo.parent = artNode;
      break;
    }
    case 'globe_book': {
      const globe = MeshBuilder.CreateSphere(`cfGlobe_${islandSlug}`, { diameter: 1.55, segments: 12 }, scene);
      globe.position.y = 0.25;
      globe.material = accentEmissive;
      globe.parent = artNode;
      const ring = MeshBuilder.CreateTorus(`cfGlRing_${islandSlug}`, { diameter: 2.0, thickness: 0.12, tessellation: 18 }, scene);
      ring.rotation.x = 0.6;
      ring.position.y = 0.25;
      ring.material = goldMat;
      ring.parent = artNode;
      break;
    }
    case 'open_book': {
      const lp = MeshBuilder.CreateBox(`cfBkL_${islandSlug}`, { width: 1.05, height: 0.18, depth: 1.35 }, scene);
      lp.position = new Vector3(-0.48, 0.15, 0);
      lp.rotation.z = 0.32;
      lp.material = whiteArt;
      lp.parent = artNode;
      const rp = MeshBuilder.CreateBox(`cfBkR_${islandSlug}`, { width: 1.05, height: 0.18, depth: 1.35 }, scene);
      rp.position = new Vector3(0.48, 0.15, 0);
      rp.rotation.z = -0.32;
      rp.material = whiteArt;
      rp.parent = artNode;
      const quill = MeshBuilder.CreateCylinder(`cfQuill_${islandSlug}`, { diameterTop: 0.08, diameterBottom: 0.26, height: 1.5, tessellation: 8 }, scene);
      quill.position = new Vector3(0.25, 0.72, 0);
      quill.rotation.z = -0.35;
      quill.material = goldMat;
      quill.parent = artNode;
      break;
    }
    case 'abacus_cube': {
      const cube = MeshBuilder.CreateBox(`cfCube_${islandSlug}`, { size: 1.3 }, scene);
      cube.rotation.set(0.45, 0.6, 0.25);
      cube.position.y = 0.2;
      cube.material = goldMat;
      cube.parent = artNode;
      const orb = MeshBuilder.CreateTorus(`cfCubeRing_${islandSlug}`, { diameter: 2.1, thickness: 0.14, tessellation: 18 }, scene);
      orb.rotation.x = Math.PI / 3;
      orb.position.y = 0.2;
      orb.material = accentEmissive;
      orb.parent = artNode;
      break;
    }
    case 'logic_prism': {
      const topCone = MeshBuilder.CreateCylinder(`cfPrismT_${islandSlug}`, { diameterTop: 0.05, diameterBottom: 1.35, height: 1.3, tessellation: 6 }, scene);
      topCone.position.y = 0.65;
      topCone.material = accentEmissive;
      topCone.parent = artNode;
      const botCone = MeshBuilder.CreateCylinder(`cfPrismB_${islandSlug}`, { diameterTop: 1.35, diameterBottom: 0.05, height: 0.9, tessellation: 6 }, scene);
      botCone.position.y = -0.45;
      botCone.material = goldMat;
      botCone.parent = artNode;
      break;
    }
    case 'compass_leaf': {
      const dial = MeshBuilder.CreateCylinder(`cfCompD_${islandSlug}`, { diameter: 1.65, height: 0.24, tessellation: 16 }, scene);
      dial.rotation.x = Math.PI / 2;
      dial.position.y = 0.25;
      dial.material = goldMat;
      dial.parent = artNode;
      const needle = MeshBuilder.CreateBox(`cfCompN_${islandSlug}`, { width: 0.26, height: 1.85, depth: 0.34 }, scene);
      needle.position.y = 0.25;
      needle.material = accentEmissive;
      needle.parent = artNode;
      break;
    }
    case 'peace_lotus': {
      for (let p = 0; p < 6; p++) {
        const pa = (p / 6) * Math.PI * 2;
        const petal = MeshBuilder.CreateBox(`cfLotP_${islandSlug}_${p}`, { width: 0.48, height: 0.92, depth: 0.22 }, scene);
        petal.position = new Vector3(Math.cos(pa) * 0.62, 0.15, Math.sin(pa) * 0.62);
        petal.rotation.y = -pa;
        petal.rotation.z = -0.45;
        petal.material = p % 2 === 0 ? accentEmissive : whiteArt;
        petal.parent = artNode;
      }
      const pearl = MeshBuilder.CreateSphere(`cfLotCore_${islandSlug}`, { diameter: 0.85, segments: 10 }, scene);
      pearl.position.y = 0.45;
      pearl.material = goldMat;
      pearl.parent = artNode;
      break;
    }
    case 'master_crown': {
      const band = MeshBuilder.CreateCylinder(`cfCrBand_${islandSlug}`, { diameterTop: 1.65, diameterBottom: 1.35, height: 0.65, tessellation: 10 }, scene);
      band.position.y = 0.05;
      band.material = goldMat;
      band.parent = artNode;
      for (let s = 0; s < 5; s++) {
        const sa = (s / 5) * Math.PI * 2;
        const spike = MeshBuilder.CreateCylinder(`cfCrSp_${islandSlug}_${s}`, { diameterTop: 0.08, diameterBottom: 0.35, height: 0.85, tessellation: 6 }, scene);
        spike.position = new Vector3(Math.cos(sa) * 0.68, 0.65, Math.sin(sa) * 0.68);
        spike.material = accentEmissive;
        spike.parent = artNode;
      }
      break;
    }
    case 'orbital_rocket': {
      const body = MeshBuilder.CreateCylinder(`cfRktB_${islandSlug}`, { diameter: 0.68, height: 1.55, tessellation: 10 }, scene);
      body.position.y = 0.2;
      body.material = whiteArt;
      body.parent = artNode;
      const nose = MeshBuilder.CreateCylinder(`cfRktN_${islandSlug}`, { diameterTop: 0.06, diameterBottom: 0.68, height: 0.72, tessellation: 10 }, scene);
      nose.position.y = 1.32;
      nose.material = accentEmissive;
      nose.parent = artNode;
      const orbRing = MeshBuilder.CreateTorus(`cfRktO_${islandSlug}`, { diameter: 1.9, thickness: 0.12, tessellation: 18 }, scene);
      orbRing.rotation.x = 0.75;
      orbRing.position.y = 0.3;
      orbRing.material = goldMat;
      orbRing.parent = artNode;
      break;
    }
    case 'champion_trophy': {
      const cup = MeshBuilder.CreateCylinder(`cfCup_${islandSlug}`, { diameterTop: 1.65, diameterBottom: 0.65, height: 1.25, tessellation: 14 }, scene);
      cup.position.y = 0.3;
      cup.material = goldMat;
      cup.parent = artNode;
      const flame = MeshBuilder.CreateSphere(`cfCupF_${islandSlug}`, { diameter: 0.82, segments: 8 }, scene);
      flame.position.y = 1.1;
      flame.scaling.y = 1.4;
      flame.material = accentEmissive;
      flame.parent = artNode;
      break;
    }
    case 'aero_wing': {
      const core = MeshBuilder.CreateCylinder(`cfAeroC_${islandSlug}`, { diameterTop: 0.3, diameterBottom: 0.55, height: 1.45, tessellation: 10 }, scene);
      core.rotation.x = Math.PI / 2;
      core.position.y = 0.25;
      core.material = darkArt;
      core.parent = artNode;
      for (const sx of [-1, 1]) {
        const wing = MeshBuilder.CreateBox(`cfAeroW_${islandSlug}_${sx}`, { width: 1.45, height: 0.14, depth: 0.68 }, scene);
        wing.position = new Vector3(sx * 0.82, 0.35, 0);
        wing.rotation.z = sx * 0.28;
        wing.material = accentEmissive;
        wing.parent = artNode;
      }
      break;
    }
    case 'galaxy_star':
    default: {
      const core = MeshBuilder.CreateSphere(`cfGalC_${islandSlug}`, { diameter: 1.15, segments: 10 }, scene);
      core.position.y = 0.3;
      core.material = goldMat;
      core.parent = artNode;
      for (const tilt of [0.55, -0.55]) {
        const gRing = MeshBuilder.CreateTorus(`cfGalR_${islandSlug}_${tilt}`, { diameter: 2.25, thickness: 0.14, tessellation: 20 }, scene);
        gRing.rotation.x = tilt;
        gRing.rotation.z = tilt * 0.6;
        gRing.position.y = 0.3;
        gRing.material = accentEmissive;
        gRing.parent = artNode;
      }
      break;
    }
  }

  const plaque = makeSignPlane(
    scene,
    `cfSign_${islandSlug}`,
    isEng ? variant.titleEn : variant.titleId,
    fCol.signBg,
    '#FFFFFF',
    4.6,
    0.72,
  );
  plaque.position = new Vector3(0, artBaseY + 2.15, 0);
  plaque.parent = root;

  // 4 diagonal park benches + flower planter beds around R = 7.0
  const benchWood = mat(scene, `cfBenchW_${islandSlug}`, '#92400E');
  const benchLeg = mat(scene, `cfBenchL_${islandSlug}`, '#334155');
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + (i * Math.PI) / 2;
    const bx = Math.cos(ang) * 7.0;
    const bz = Math.sin(ang) * 7.0;

    const bench = new TransformNode(`cfBench_${islandSlug}_${i}`, scene);
    bench.position = new Vector3(bx, 0, bz);
    bench.rotation.y = -ang + Math.PI / 2;
    bench.parent = root;

    const seat = MeshBuilder.CreateBox(`cfBSeat_${i}`, { width: 1.85, height: 0.12, depth: 0.58 }, scene);
    seat.position.y = 0.48;
    seat.material = benchWood;
    seat.parent = bench;

    const back = MeshBuilder.CreateBox(`cfBBack_${i}`, { width: 1.85, height: 0.45, depth: 0.1 }, scene);
    back.position = new Vector3(0, 0.74, -0.24);
    back.material = benchWood;
    back.parent = bench;

    for (const lx of [-0.72, 0.72]) {
      const leg = MeshBuilder.CreateBox(`cfBLeg_${i}_${lx}`, { width: 0.14, height: 0.46, depth: 0.48 }, scene);
      leg.position = new Vector3(lx, 0.23, 0);
      leg.material = benchLeg;
      leg.parent = bench;
    }

    const flAng = ang + 0.29;
    buildFlowerPlanterBed(
      scene,
      Math.cos(flAng) * 7.2,
      Math.sin(flAng) * 7.2,
      0.68,
      fCol.flowers,
      5,
    );
  }

  platforms.push(
    { id: `cf_col_main_${islandSlug}`, minX: -4.65, maxX: 4.65, minZ: -4.65, maxZ: 4.65, minY: 0, topY: 1.6 },
    { id: `cf_col_ns_${islandSlug}`, minX: -3.2, maxX: 3.2, minZ: -5.15, maxZ: 5.15, minY: 0, topY: 1.4 },
    { id: `cf_col_ew_${islandSlug}`, minX: -5.15, maxX: 5.15, minZ: -3.2, maxZ: 3.2, minY: 0, topY: 1.4 },
  );

  customAnimators.push((dt, timeAcc) => {
    artNode.rotation.y += dt * 0.95;
    artNode.position.y = artBaseY + Math.sin(timeAcc * 2.6) * 0.14;
    sidePlumes.forEach((sp, j) => {
      const pulse = 0.85 + Math.sin(timeAcc * 5.6 + j * 0.8) * 0.22;
      sp.scaling.y = pulse;
    });
    poolWater.position.y = 0.48 + Math.sin(timeAcc * 2.4) * 0.02;
    tierStreams.forEach((s, idx) => {
      const ripple = 0.98 + Math.sin(timeAcc * 4.5 + idx * 0.9) * 0.035;
      s.scaling.x = ripple;
      s.scaling.z = ripple;
    });
    tierWaterRings.forEach((w, idx) => {
      w.position.y = allTiers[idx].y + 0.15 + Math.sin(timeAcc * 3.1 + idx) * 0.015;
    });
  });

  return root;
}

function addDetailedWheel(
  scene: Scene,
  root: TransformNode,
  prefix: string,
  wheels: Mesh[],
  wx: number,
  wy: number,
  wz: number,
  diam: number,
  width: number,
) {
  const tireMat = mat(scene, `${prefix}_tire_${wheels.length}`, '#111827');
  const rimMat = mat(scene, `${prefix}_rim_${wheels.length}`, '#E2E8F0');
  const tire = MeshBuilder.CreateCylinder(
    `${prefix}_w_${wheels.length}`,
    { diameter: diam, height: width, tessellation: 16 },
    scene,
  );
  tire.rotation.z = Math.PI / 2;
  tire.position = new Vector3(wx, wy, wz);
  tire.material = tireMat;
  tire.parent = root;

  const rim = MeshBuilder.CreateCylinder(
    `${prefix}_rimM_${wheels.length}`,
    { diameter: diam * 0.58, height: width + 0.03, tessellation: 10 },
    scene,
  );
  rim.material = rimMat;
  rim.parent = tire;

  wheels.push(tire);
}

function buildDriveableVehicleMesh(
  scene: Scene,
  id: string,
  vType: VehicleType,
  shadow: ShadowGenerator,
  isEng = false,
  theme?: IslandVisualTheme,
  carShape: 'sedan' | 'suv' | 'sport' | 'cyber' = 'sedan',
  variantIdx = 0,
): { node: TransformNode; wheels: Mesh[]; seatOffsetY: number; speed: number; label: string } {
  const root = new TransformNode(`veh_${id}`, scene);
  const wheels: Mesh[] = [];

  if (vType === 'bicycle') {
    const frameMat = mat(scene, `vFrame_${id}`, theme?.bikeHex || '#0284C7');
    const chromeMat = mat(scene, `vBikeChr_${id}`, '#E2E8F0');
    const darkMat = mat(scene, `vBikeDark_${id}`, '#0F172A');
    const saddleMat = mat(scene, `vSadM_${id}`, '#1E293B');

    // Slender realistic bicycle tires + open spoked rim look
    const addBikeWheel = (wz: number, tag: string) => {
      const tire = MeshBuilder.CreateTorus(
        `vBikeTire_${id}_${tag}`,
        { diameter: 0.68, thickness: 0.075, tessellation: 20 },
        scene,
      );
      tire.rotation.z = Math.PI / 2;
      tire.position = new Vector3(0, 0.37, wz);
      tire.material = darkMat;
      tire.parent = root;

      const rim = MeshBuilder.CreateTorus(
        `vBikeRim_${id}_${tag}`,
        { diameter: 0.59, thickness: 0.032, tessellation: 20 },
        scene,
      );
      rim.material = chromeMat;
      rim.parent = tire;

      const hub = MeshBuilder.CreateCylinder(
        `vBikeHub_${id}_${tag}`,
        { diameter: 0.09, height: 0.14, tessellation: 10 },
        scene,
      );
      hub.material = chromeMat;
      hub.parent = tire;

      for (let s = 0; s < 4; s++) {
        const spoke = MeshBuilder.CreateBox(
          `vBikeSpoke_${id}_${tag}_${s}`,
          { width: 0.58, height: 0.018, depth: 0.018 },
          scene,
        );
        spoke.rotation.y = (s / 4) * Math.PI;
        spoke.material = chromeMat;
        spoke.parent = tire;
      }
      wheels.push(tire);
    };

    addBikeWheel(0.64, 'front');
    addBikeWheel(-0.64, 'rear');

    // Helper cylinder strut between two points
    const addTube = (name: string, a: Vector3, b: Vector3, diam: number, material: ReturnType<typeof mat>) => {
      const diff = b.subtract(a);
      const len = diff.length();
      const tube = MeshBuilder.CreateCylinder(name, { diameter: diam, height: len, tessellation: 8 }, scene);
      tube.position = a.add(b).scale(0.5);
      const up = new Vector3(0, 1, 0);
      const dir = diff.normalize();
      const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, dir)));
      if (Math.abs(dot) < 0.9999) {
        const axis = Vector3.Cross(up, dir).normalize();
        const angle = Math.acos(dot);
        const q = new Vector3(axis.x, axis.y, axis.z);
        tube.rotationQuaternion = null;
        // Align +Y cylinder axis cleanly along `dir`
        const yaw = Math.atan2(dir.x, dir.z);
        const horiz = Math.hypot(dir.x, dir.z);
        const pitch = Math.atan2(horiz, dir.y);
        tube.rotation.set(pitch, yaw, 0);
        void q;
        void angle;
      } else if (dot < 0) {
        tube.rotation.x = Math.PI;
      }
      tube.material = material;
      tube.parent = root;
      return tube;
    };

    const bb = new Vector3(0, 0.37, -0.08);
    const seatTop = new Vector3(0, 0.78, -0.24);
    const headTop = new Vector3(0, 0.8, 0.42);
    const headBot = new Vector3(0, 0.68, 0.46);

    // Classic Diamond Frame Tubes
    const topTube = addTube(`vBikeTop_${id}`, seatTop, headTop, 0.055, frameMat);
    addTube(`vBikeDown_${id}`, bb, headBot, 0.06, frameMat);
    addTube(`vBikeSeatT_${id}`, bb, seatTop, 0.055, frameMat);
    addTube(`vBikeHeadT_${id}`, headBot, new Vector3(0, 0.86, 0.4), 0.065, frameMat);

    // Twin Front Fork Blades & Front Fender
    addTube(`vBikeForkL_${id}`, new Vector3(-0.055, 0.71, 0.45), new Vector3(-0.055, 0.37, 0.64), 0.042, frameMat);
    addTube(`vBikeForkR_${id}`, new Vector3(0.055, 0.71, 0.45), new Vector3(0.055, 0.37, 0.64), 0.042, frameMat);

    // Twin Rear Chainstays & Seatstays
    addTube(`vBikeChainL_${id}`, new Vector3(-0.04, 0.37, -0.08), new Vector3(-0.055, 0.37, -0.64), 0.036, frameMat);
    addTube(`vBikeChainR_${id}`, new Vector3(0.04, 0.37, -0.08), new Vector3(0.055, 0.37, -0.64), 0.036, frameMat);
    addTube(`vBikeStayL_${id}`, new Vector3(-0.03, 0.75, -0.22), new Vector3(-0.055, 0.37, -0.64), 0.034, frameMat);
    addTube(`vBikeStayR_${id}`, new Vector3(0.03, 0.75, -0.22), new Vector3(0.055, 0.37, -0.64), 0.034, frameMat);

    // Crankset chainring & pedals
    const chainring = MeshBuilder.CreateCylinder(
      `vBikeGear_${id}`,
      { diameter: 0.24, height: 0.03, tessellation: 12 },
      scene,
    );
    chainring.rotation.z = Math.PI / 2;
    chainring.position = new Vector3(0.06, 0.37, -0.08);
    chainring.material = chromeMat;
    chainring.parent = root;

    for (const side of [-1, 1]) {
      const pedalArm = MeshBuilder.CreateBox(`vBikePed_${id}_${side}`, { width: 0.14, height: 0.04, depth: 0.09 }, scene);
      pedalArm.position = new Vector3(side * 0.14, side > 0 ? 0.45 : 0.29, -0.08);
      pedalArm.material = darkMat;
      pedalArm.parent = root;
    }

    // Seatpost & Sleek Tapered Saddle
    addTube(`vSeatP_${id}`, seatTop, new Vector3(0, 0.91, -0.28), 0.038, chromeMat);
    const saddleRear = MeshBuilder.CreateBox(`vSaddle_${id}`, { width: 0.2, height: 0.07, depth: 0.22 }, scene);
    saddleRear.position = new Vector3(0, 0.93, -0.3);
    saddleRear.material = saddleMat;
    saddleRear.parent = root;
    const saddleNose = MeshBuilder.CreateBox(`vSaddleNose_${id}`, { width: 0.1, height: 0.06, depth: 0.16 }, scene);
    saddleNose.position = new Vector3(0, 0.93, -0.18);
    saddleNose.material = saddleMat;
    saddleNose.parent = root;

    // Chrome Stem + Swept Bicycle Handlebars ("Setir Sepeda") + Grips + Front Basket/Lamp
    addTube(`vBikeStem_${id}`, new Vector3(0, 0.85, 0.4), new Vector3(0, 1.0, 0.36), 0.04, chromeMat);
    const handleBar = MeshBuilder.CreateCylinder(
      `vHandle_${id}`,
      { diameter: 0.04, height: 0.68, tessellation: 8 },
      scene,
    );
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position = new Vector3(0, 1.0, 0.36);
    handleBar.material = chromeMat;
    handleBar.parent = root;

    for (const gx of [-0.32, 0.32]) {
      const grip = MeshBuilder.CreateCylinder(
        `vBikeGrip_${id}_${gx}`,
        { diameter: 0.06, height: 0.14, tessellation: 8 },
        scene,
      );
      grip.rotation.z = Math.PI / 2;
      grip.position = new Vector3(gx, 1.0, 0.33);
      grip.material = darkMat;
      grip.parent = root;
    }

    const frontLamp = MeshBuilder.CreateSphere(`vBikeLamp_${id}`, { diameter: 0.12, segments: 6 }, scene);
    frontLamp.position = new Vector3(0, 0.88, 0.48);
    frontLamp.material = mat(scene, `vBikeLM_${id}`, '#FEF9C3', '#FDE047');
    frontLamp.parent = root;

    if (variantIdx % 3 === 1) {
      const basket = MeshBuilder.CreateBox(`vBikeBask_${id}`, { width: 0.36, height: 0.22, depth: 0.26 }, scene);
      basket.position = new Vector3(0, 0.9, 0.52);
      basket.material = mat(scene, `vBikeBaskM_${id}`, '#D97706');
      basket.parent = root;
    } else if (variantIdx % 3 === 2) {
      const rack = MeshBuilder.CreateBox(`vBikeRack_${id}`, { width: 0.26, height: 0.06, depth: 0.44 }, scene);
      rack.position = new Vector3(0, 0.76, -0.62);
      rack.material = chromeMat;
      rack.parent = root;
    }

    shadow.addShadowCaster(topTube);
    return { node: root, wheels, seatOffsetY: 0.44, speed: 12.5, label: isEng ? 'Bicycle' : 'Sepeda Santai' };
  }

  if (vType === 'scooter') {
    const deckMat = mat(scene, `vDeck_${id}`, theme?.scooterDeckHex || '#FACC15');
    addDetailedWheel(scene, root, `v_${id}`, wheels, 0, 0.24, 0.6, 0.48, 0.16);
    addDetailedWheel(scene, root, `v_${id}`, wheels, 0, 0.24, -0.6, 0.48, 0.16);

    const deck = MeshBuilder.CreateBox(`vScootDeck_${id}`, { width: 0.46, height: 0.14, depth: 1.3 }, scene);
    deck.position = new Vector3(0, 0.28, 0);
    deck.material = deckMat;
    deck.parent = root;

    const stem = MeshBuilder.CreateBox(`vStem_${id}`, { width: 0.12, height: 0.95, depth: 0.12 }, scene);
    stem.position = new Vector3(0, 0.75, 0.52);
    stem.rotation.x = -0.14;
    stem.material = mat(scene, `vStemM_${id}`, '#1E293B');
    stem.parent = root;

    const lamp = MeshBuilder.CreateBox(`vScLamp_${id}`, { width: 0.16, height: 0.14, depth: 0.12 }, scene);
    lamp.position = new Vector3(0, 0.95, 0.6);
    lamp.material = mat(scene, `vScLampM_${id}`, '#FEF08A', '#FDE047');
    lamp.parent = root;

    const bar = MeshBuilder.CreateBox(`vScootBar_${id}`, { width: 0.68, height: 0.09, depth: 0.1 }, scene);
    bar.position = new Vector3(0, 1.18, 0.48);
    bar.material = mat(scene, `vBarM_${id}`, theme?.scooterBarHex || '#0EA5E9');
    bar.parent = root;

    if (variantIdx % 2 === 1) {
      const glowTrim = MeshBuilder.CreateBox(`vScootGlow_${id}`, { width: 0.5, height: 0.06, depth: 1.24 }, scene);
      glowTrim.position = new Vector3(0, 0.21, 0);
      glowTrim.material = mat(scene, `vScootGlowM_${id}`, theme?.scooterBarHex || '#38BDF8', theme?.scooterBarHex || '#38BDF8');
      glowTrim.parent = root;
    }
    shadow.addShadowCaster(deck);
    return { node: root, wheels, seatOffsetY: 0.34, speed: 14.5, label: isEng ? 'Electric Scooter' : 'Skuter Listrik' };
  }

  if (vType === 'motorcycle') {
    const bodyMat = mat(scene, `vMoto_${id}`, theme?.motoHex || '#DC2626');
    const chromeMat = mat(scene, `vMotoChr_${id}`, '#E2E8F0');
    const gripMat = mat(scene, `vMotoGrip_${id}`, '#0F172A');
    addDetailedWheel(scene, root, `v_${id}`, wheels, 0, 0.36, 0.78, 0.72, 0.24);
    addDetailedWheel(scene, root, `v_${id}`, wheels, 0, 0.36, -0.76, 0.72, 0.26);

    const engineBlock = MeshBuilder.CreateBox(`vMotoEng_${id}`, { width: 0.46, height: 0.42, depth: 0.72 }, scene);
    engineBlock.position = new Vector3(0, 0.45, 0);
    engineBlock.material = mat(scene, `vEngM_${id}`, '#475569');
    engineBlock.parent = root;

    const tank = MeshBuilder.CreateBox(`vMotoTank_${id}`, { width: 0.52, height: 0.34, depth: 0.65 }, scene);
    tank.position = new Vector3(0, 0.78, 0.24);
    tank.material = bodyMat;
    tank.parent = root;

    const seat = MeshBuilder.CreateBox(`vMotoSeat_${id}`, { width: 0.44, height: 0.18, depth: 0.75 }, scene);
    seat.position = new Vector3(0, 0.74, -0.35);
    seat.material = gripMat;
    seat.parent = root;

    const cowl = MeshBuilder.CreateBox(`vMotoCowl_${id}`, { width: 0.46, height: 0.38, depth: 0.38 }, scene);
    cowl.position = new Vector3(0, 0.88, 0.64);
    cowl.rotation.x = 0.28;
    cowl.material = bodyMat;
    cowl.parent = root;

    // Twin Front Fork Suspension Tubes & Front Mudguard Fender
    for (const fx of [-0.17, 0.17]) {
      const fork = MeshBuilder.CreateCylinder(
        `vMotoFork_${id}_${fx}`,
        { diameter: 0.065, height: 0.72, tessellation: 8 },
        scene,
      );
      fork.position = new Vector3(fx, 0.66, 0.66);
      fork.rotation.x = -0.32;
      fork.material = chromeMat;
      fork.parent = root;
    }
    const fender = MeshBuilder.CreateBox(`vMotoFend_${id}`, { width: 0.28, height: 0.1, depth: 0.46 }, scene);
    fender.position = new Vector3(0, 0.7, 0.78);
    fender.rotation.x = 0.22;
    fender.material = bodyMat;
    fender.parent = root;

    // Prominent Steering Stem, Wide Chrome Handlebars ("Setir Motor"), Handgrips & Side Mirrors
    const steerPost = MeshBuilder.CreateCylinder(
      `vMotoStem_${id}`,
      { diameter: 0.07, height: 0.24, tessellation: 8 },
      scene,
    );
    steerPost.position = new Vector3(0, 1.05, 0.48);
    steerPost.rotation.x = -0.25;
    steerPost.material = chromeMat;
    steerPost.parent = root;

    const hBar = MeshBuilder.CreateCylinder(
      `vMotoHBar_${id}`,
      { diameter: 0.055, height: 0.88, tessellation: 10 },
      scene,
    );
    hBar.rotation.z = Math.PI / 2;
    hBar.position = new Vector3(0, 1.15, 0.42);
    hBar.material = chromeMat;
    hBar.parent = root;

    const meter = MeshBuilder.CreateBox(`vMotoDash_${id}`, { width: 0.24, height: 0.09, depth: 0.14 }, scene);
    meter.position = new Vector3(0, 1.14, 0.5);
    meter.rotation.x = -0.4;
    meter.material = gripMat;
    meter.parent = root;

    for (const sx of [-1, 1]) {
      const grip = MeshBuilder.CreateCylinder(
        `vMotoGrip_${id}_${sx}`,
        { diameter: 0.085, height: 0.2, tessellation: 8 },
        scene,
      );
      grip.rotation.z = Math.PI / 2;
      grip.position = new Vector3(sx * 0.41, 1.15, 0.39);
      grip.material = gripMat;
      grip.parent = root;

      const lever = MeshBuilder.CreateBox(`vMotoLev_${id}_${sx}`, { width: 0.15, height: 0.03, depth: 0.04 }, scene);
      lever.position = new Vector3(sx * 0.36, 1.13, 0.46);
      lever.material = chromeMat;
      lever.parent = root;

      const mirrorStalk = MeshBuilder.CreateCylinder(
        `vMotoMirS_${id}_${sx}`,
        { diameter: 0.028, height: 0.18, tessellation: 6 },
        scene,
      );
      mirrorStalk.position = new Vector3(sx * 0.32, 1.24, 0.44);
      mirrorStalk.rotation.z = sx * -0.28;
      mirrorStalk.material = chromeMat;
      mirrorStalk.parent = root;

      const mirrorHead = MeshBuilder.CreateBox(`vMotoMir_${id}_${sx}`, { width: 0.14, height: 0.09, depth: 0.05 }, scene);
      mirrorHead.position = new Vector3(sx * 0.36, 1.33, 0.44);
      mirrorHead.material = gripMat;
      mirrorHead.parent = root;
    }

    const headlight = MeshBuilder.CreateBox(`vMotoLight_${id}`, { width: 0.28, height: 0.18, depth: 0.08 }, scene);
    headlight.position = new Vector3(0, 0.9, 0.86);
    headlight.material = mat(scene, `vMotoLM_${id}`, '#FEF9C3', '#FDE047');
    headlight.parent = root;

    const muffler = MeshBuilder.CreateCylinder(
      `vMotoMuf_${id}`,
      { diameter: 0.14, height: 0.78, tessellation: 8 },
      scene,
    );
    muffler.rotation.x = Math.PI / 2;
    muffler.position = new Vector3(0.3, 0.36, -0.52);
    muffler.material = chromeMat;
    muffler.parent = root;

    if (variantIdx % 3 === 1) {
      const visor = MeshBuilder.CreateBox(`vMotoVis_${id}`, { width: 0.42, height: 0.34, depth: 0.06 }, scene);
      visor.position = new Vector3(0, 1.25, 0.62);
      visor.rotation.x = -0.35;
      visor.material = mat(scene, `vMotoVisM_${id}`, '#38BDF8', '#0EA5E9', 0.55);
      visor.parent = root;
    } else if (variantIdx % 3 === 2) {
      const topBox = MeshBuilder.CreateBox(`vMotoBox_${id}`, { width: 0.42, height: 0.28, depth: 0.38 }, scene);
      topBox.position = new Vector3(0, 0.96, -0.88);
      topBox.material = bodyMat;
      topBox.parent = root;
    }

    shadow.addShadowCaster(tank);
    return { node: root, wheels, seatOffsetY: 0.46, speed: 18.5, label: isEng ? 'Motorbike' : 'Sepeda Motor' };
  }

  // Varied 4-wheel car shapes per island: sedan, suv, sport, cyber
  const wheelDiam = carShape === 'suv' ? 0.82 : carShape === 'sport' ? 0.66 : 0.7;
  const wheelY = wheelDiam * 0.5;
  addDetailedWheel(scene, root, `v_${id}`, wheels, -0.96, wheelY, 1.18, wheelDiam, 0.26);
  addDetailedWheel(scene, root, `v_${id}`, wheels, 0.96, wheelY, 1.18, wheelDiam, 0.26);
  addDetailedWheel(scene, root, `v_${id}`, wheels, -0.96, wheelY, -1.14, wheelDiam, 0.26);
  addDetailedWheel(scene, root, `v_${id}`, wheels, 0.96, wheelY, -1.14, wheelDiam, 0.26);

  const paintMat = mat(scene, `vCarPaint_${id}`, theme?.carHex || '#2563EB');
  const trimMat = mat(scene, `vCarTrim_${id}`, '#1E293B');
  const chromeMat = mat(scene, `vCarChr_${id}`, '#E2E8F0');
  const glassMat = mat(scene, `vCarGlass_${id}`, '#1E293B', '#334155', 0.55);
  const accentHex = theme?.scooterDeckHex || '#FACC15';
  const accentMat = mat(scene, `vCarAcc_${id}`, accentHex, carShape === 'cyber' ? accentHex : undefined);

  const liftY = carShape === 'suv' ? 0.14 : carShape === 'sport' ? -0.06 : 0;

  // Chassis base sill
  const chassis = MeshBuilder.CreateBox(`vCarChas_${id}`, { width: 1.96, height: 0.36, depth: 3.82 }, scene);
  chassis.position = new Vector3(0, 0.44 + liftY, 0);
  chassis.material = paintMat;
  chassis.parent = root;
  shadow.addShadowCaster(chassis);

  // Protruding Front Engine Hood ("kepala mobil")
  const frontNose = MeshBuilder.CreateBox(
    `vCarNose_${id}`,
    { width: 1.9, height: carShape === 'suv' ? 0.62 : 0.5, depth: 1.24 },
    scene,
  );
  frontNose.position = new Vector3(0, 0.68 + liftY, 1.32);
  frontNose.material = paintMat;
  frontNose.parent = root;
  shadow.addShadowCaster(frontNose);

  const hoodSlope = MeshBuilder.CreateBox(`vCarHood_${id}`, { width: 1.78, height: 0.14, depth: 1.12 }, scene);
  hoodSlope.position = new Vector3(0, 0.94 + liftY, 1.26);
  hoodSlope.rotation.x = carShape === 'sport' || carShape === 'cyber' ? 0.16 : 0.08;
  hoodSlope.material = paintMat;
  hoodSlope.parent = root;

  if (carShape === 'suv') {
    // Tall SUV cabin + roof luggage rack + rear spare tire
    const cabinLower = MeshBuilder.CreateBox(`vCarCabL_${id}`, { width: 1.98, height: 0.48, depth: 2.38 }, scene);
    cabinLower.position = new Vector3(0, 0.8 + liftY, -0.58);
    cabinLower.material = paintMat;
    cabinLower.parent = root;

    const roof = MeshBuilder.CreateBox(`vCarRoof_${id}`, { width: 1.72, height: 0.14, depth: 2.15 }, scene);
    roof.position = new Vector3(0, 1.58 + liftY, -0.62);
    roof.material = paintMat;
    roof.parent = root;
    shadow.addShadowCaster(roof);

    const sideGlass = MeshBuilder.CreateBox(`vCarSGlass_${id}`, { width: 1.76, height: 0.52, depth: 2.04 }, scene);
    sideGlass.position = new Vector3(0, 1.26 + liftY, -0.62);
    sideGlass.material = glassMat;
    sideGlass.parent = root;

    const windshield = MeshBuilder.CreateBox(`vCarWind_${id}`, { width: 1.66, height: 0.64, depth: 0.1 }, scene);
    windshield.position = new Vector3(0, 1.28 + liftY, 0.56);
    windshield.rotation.x = -0.42;
    windshield.material = glassMat;
    windshield.parent = root;

    for (const rx of [-0.62, 0.62]) {
      const rackRail = MeshBuilder.CreateBox(`vSuvRack_${id}_${rx}`, { width: 0.12, height: 0.14, depth: 1.85 }, scene);
      rackRail.position = new Vector3(rx, 1.7 + liftY, -0.64);
      rackRail.material = trimMat;
      rackRail.parent = root;
    }

    const spareTire = MeshBuilder.CreateCylinder(`vSuvSpare_${id}`, { diameter: 0.72, height: 0.24, tessellation: 14 }, scene);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position = new Vector3(0, 0.92 + liftY, -1.92);
    spareTire.material = trimMat;
    spareTire.parent = root;
  } else if (carShape === 'sport') {
    // Sleek Sport Coupe with twin hood racing stripes & rear wing spoiler
    const rearTrunk = MeshBuilder.CreateBox(`vCarTrunk_${id}`, { width: 1.92, height: 0.46, depth: 0.95 }, scene);
    rearTrunk.position = new Vector3(0, 0.68 + liftY, -1.44);
    rearTrunk.material = paintMat;
    rearTrunk.parent = root;

    const cabinLower = MeshBuilder.CreateBox(`vCarCabL_${id}`, { width: 1.96, height: 0.36, depth: 1.52 }, scene);
    cabinLower.position = new Vector3(0, 0.72 + liftY, -0.14);
    cabinLower.material = paintMat;
    cabinLower.parent = root;

    const roof = MeshBuilder.CreateBox(`vCarRoof_${id}`, { width: 1.56, height: 0.11, depth: 1.28 }, scene);
    roof.position = new Vector3(0, 1.32 + liftY, -0.2);
    roof.material = paintMat;
    roof.parent = root;
    shadow.addShadowCaster(roof);

    const windshield = MeshBuilder.CreateBox(`vCarWind_${id}`, { width: 1.52, height: 0.56, depth: 0.1 }, scene);
    windshield.position = new Vector3(0, 1.1 + liftY, 0.56);
    windshield.rotation.x = -0.68;
    windshield.material = glassMat;
    windshield.parent = root;

    const sideGlass = MeshBuilder.CreateBox(`vCarSGlass_${id}`, { width: 1.6, height: 0.38, depth: 1.22 }, scene);
    sideGlass.position = new Vector3(0, 1.1 + liftY, -0.2);
    sideGlass.material = glassMat;
    sideGlass.parent = root;

    for (const sx of [-0.26, 0.26]) {
      const stripe = MeshBuilder.CreateBox(`vSportStr_${id}_${sx}`, { width: 0.2, height: 0.04, depth: 3.72 }, scene);
      stripe.position = new Vector3(sx, 1.02 + liftY, 0.0);
      stripe.material = accentMat;
      stripe.parent = root;
    }

    const wing = MeshBuilder.CreateBox(`vSportWing_${id}`, { width: 1.92, height: 0.1, depth: 0.36 }, scene);
    wing.position = new Vector3(0, 1.24 + liftY, -1.76);
    wing.rotation.x = 0.12;
    wing.material = trimMat;
    wing.parent = root;
    for (const wx of [-0.62, 0.62]) {
      const strut = MeshBuilder.CreateBox(`vSportStrut_${id}_${wx}`, { width: 0.08, height: 0.32, depth: 0.16 }, scene);
      strut.position = new Vector3(wx, 1.06 + liftY, -1.72);
      strut.material = trimMat;
      strut.parent = root;
    }
  } else if (carShape === 'cyber') {
    // Futuristic Cyber EV with sloped fastback canopy & neon lightbars
    const canopy = MeshBuilder.CreateCylinder(
      `vCyberCan_${id}`,
      { diameterTop: 1.1, diameterBottom: 2.0, height: 2.35, tessellation: 4 },
      scene,
    );
    canopy.rotation.y = Math.PI / 4;
    canopy.scaling = new Vector3(1.12, 0.44, 1.38);
    canopy.position = new Vector3(0, 1.06 + liftY, -0.28);
    canopy.material = glassMat;
    canopy.parent = root;

    const ridge = MeshBuilder.CreateBox(`vCyberRidge_${id}`, { width: 1.48, height: 0.1, depth: 1.2 }, scene);
    ridge.position = new Vector3(0, 1.42 + liftY, -0.25);
    ridge.material = paintMat;
    ridge.parent = root;
    shadow.addShadowCaster(ridge);

    const frontBar = MeshBuilder.CreateBox(`vCyberFBar_${id}`, { width: 1.88, height: 0.12, depth: 0.1 }, scene);
    frontBar.position = new Vector3(0, 0.78 + liftY, 1.95);
    frontBar.material = accentMat;
    frontBar.parent = root;

    const rearBar = MeshBuilder.CreateBox(`vCyberRBar_${id}`, { width: 1.88, height: 0.12, depth: 0.1 }, scene);
    rearBar.position = new Vector3(0, 0.8 + liftY, -1.92);
    rearBar.material = mat(scene, `vCyberRBM_${id}`, '#F43F5E', '#F43F5E');
    rearBar.parent = root;
  } else {
    // Classic Sedan
    const rearTrunk = MeshBuilder.CreateBox(`vCarTrunk_${id}`, { width: 1.9, height: 0.52, depth: 0.9 }, scene);
    rearTrunk.position = new Vector3(0, 0.72, -1.44);
    rearTrunk.material = paintMat;
    rearTrunk.parent = root;

    const cabinLower = MeshBuilder.CreateBox(`vCarCabL_${id}`, { width: 1.96, height: 0.42, depth: 1.56 }, scene);
    cabinLower.position = new Vector3(0, 0.76, -0.14);
    cabinLower.material = paintMat;
    cabinLower.parent = root;

    const roof = MeshBuilder.CreateBox(`vCarRoof_${id}`, { width: 1.62, height: 0.12, depth: 1.44 }, scene);
    roof.position = new Vector3(0, 1.48, -0.2);
    roof.material = paintMat;
    roof.parent = root;
    shadow.addShadowCaster(roof);

    const windshield = MeshBuilder.CreateBox(`vCarWind_${id}`, { width: 1.56, height: 0.62, depth: 0.1 }, scene);
    windshield.position = new Vector3(0, 1.2, 0.64);
    windshield.rotation.x = -0.58;
    windshield.material = glassMat;
    windshield.parent = root;

    const rearGlass = MeshBuilder.CreateBox(`vCarRGlass_${id}`, { width: 1.54, height: 0.54, depth: 0.1 }, scene);
    rearGlass.position = new Vector3(0, 1.2, -1.04);
    rearGlass.rotation.x = 0.54;
    rearGlass.material = glassMat;
    rearGlass.parent = root;

    const sideGlass = MeshBuilder.CreateBox(`vCarSGlass_${id}`, { width: 1.66, height: 0.46, depth: 1.32 }, scene);
    sideGlass.position = new Vector3(0, 1.2, -0.2);
    sideGlass.material = glassMat;
    sideGlass.parent = root;
  }

  // Bumpers, Side Mirrors, Radiator Grille, Headlights & Taillights
  const frontBumper = MeshBuilder.CreateBox(`vCarFBump_${id}`, { width: 1.96, height: 0.22, depth: 0.24 }, scene);
  frontBumper.position = new Vector3(0, 0.38 + liftY, 1.96);
  frontBumper.material = trimMat;
  frontBumper.parent = root;

  const rearBumper = MeshBuilder.CreateBox(`vCarRBump_${id}`, { width: 1.96, height: 0.22, depth: 0.24 }, scene);
  rearBumper.position = new Vector3(0, 0.38 + liftY, -1.94);
  rearBumper.material = trimMat;
  rearBumper.parent = root;

  for (const sx of [-1.06, 1.06]) {
    const mirror = MeshBuilder.CreateBox(`vMirror_${id}_${sx}`, { width: 0.18, height: 0.14, depth: 0.22 }, scene);
    mirror.position = new Vector3(sx, 1.02 + liftY, 0.56);
    mirror.material = paintMat;
    mirror.parent = root;
  }

  const grille = MeshBuilder.CreateBox(`vCarGrille_${id}`, { width: 0.84, height: 0.28, depth: 0.08 }, scene);
  grille.position = new Vector3(0, 0.64 + liftY, 1.94);
  grille.material = chromeMat;
  grille.parent = root;

  const hlMat = mat(scene, `vCarHLM_${id}`, '#FEF9C3', '#FDE047');
  const tlMat = mat(scene, `vCarTLM_${id}`, '#EF4444', '#DC2626');
  for (const lx of [-0.68, 0.68]) {
    const hl = MeshBuilder.CreateBox(`vCarHL_${id}_${lx}`, { width: 0.34, height: 0.18, depth: 0.08 }, scene);
    hl.position = new Vector3(lx, 0.7 + liftY, 1.95);
    hl.material = hlMat;
    hl.parent = root;

    const tl = MeshBuilder.CreateBox(`vCarTL_${id}_${lx}`, { width: 0.38, height: 0.18, depth: 0.08 }, scene);
    tl.position = new Vector3(lx, 0.72 + liftY, -1.9);
    tl.material = tlMat;
    tl.parent = root;
  }

  const carLabel =
    carShape === 'suv'
      ? isEng
        ? 'Adventure SUV'
        : 'Mobil SUV'
      : carShape === 'sport'
        ? isEng
          ? 'Sport Coupe'
          : 'Mobil Sport'
        : carShape === 'cyber'
          ? isEng
            ? 'Cyber EV'
            : 'Mobil Futuristik'
          : isEng
            ? 'Electric Sedan'
            : 'Mobil Listrik';

  return {
    node: root,
    wheels,
    seatOffsetY: 0.32 + Math.max(0, liftY * 0.5),
    speed: carShape === 'sport' ? 24.5 : carShape === 'cyber' ? 23.5 : 22.0,
    label: carLabel,
  };
}

function buildServiceBusOrVan(
  scene: Scene,
  id: string,
  title: string,
  bodyHex: string,
  stripeHex: string,
  signBgHex: string,
  signTextHex: string,
  shadow: ShadowGenerator,
  variantIdx = 0,
): { node: TransformNode; wheels: Mesh[] } {
  const root = new TransformNode(`srv_${id}`, scene);
  const wheels: Mesh[] = [];

  for (const [wx, wz] of [
    [-1.12, 1.58],
    [1.12, 1.58],
    [-1.12, -1.45],
    [1.12, -1.45],
  ]) {
    addDetailedWheel(scene, root, `srv_${id}`, wheels, wx, 0.42, wz, 0.84, 0.3);
  }

  const bodyMat = mat(scene, `srvBody_${id}`, bodyHex);
  const trimMat = mat(scene, `srvBumpM_${id}`, '#1E293B');
  const glassMat = mat(scene, `srvWindM_${id}`, '#0F172A', '#1E293B', 0.85);
  const isDoubleDeck = variantIdx % 3 === 1;
  const isTouring = variantIdx % 3 === 2;

  // Rear passenger / cargo compartment (stops behind the protruding front engine hood)
  const hull = MeshBuilder.CreateBox(`srvHull_${id}`, { width: 2.2, height: isDoubleDeck ? 2.15 : 1.72, depth: 3.45 }, scene);
  hull.position = new Vector3(0, isDoubleDeck ? 1.5 : 1.28, -0.58);
  hull.material = bodyMat;
  hull.parent = root;
  shadow.addShadowCaster(hull);

  // Upper cab section behind sloped windshield
  const cabTop = MeshBuilder.CreateBox(`srvCab_${id}`, { width: 2.12, height: 0.82, depth: 0.75 }, scene);
  cabTop.position = new Vector3(0, 1.72, 1.28);
  cabTop.material = bodyMat;
  cabTop.parent = root;

  if (isDoubleDeck) {
    const upperDeck = MeshBuilder.CreateBox(`srvUpDeck_${id}`, { width: 2.14, height: 0.68, depth: 3.3 }, scene);
    upperDeck.position = new Vector3(0, 2.75, -0.45);
    upperDeck.material = glassMat;
    upperDeck.parent = root;
    const upperRoof = MeshBuilder.CreateBox(`srvUpRoof_${id}`, { width: 2.16, height: 0.16, depth: 3.4 }, scene);
    upperRoof.position = new Vector3(0, 3.16, -0.45);
    upperRoof.material = mat(scene, `srvUpRM_${id}`, stripeHex);
    upperRoof.parent = root;
  } else if (isTouring) {
    for (const acZ of [-1.2, 0.05]) {
      const acPod = MeshBuilder.CreateBox(`srvAc_${id}_${acZ}`, { width: 1.15, height: 0.24, depth: 0.85 }, scene);
      acPod.position = new Vector3(0, 2.24, acZ);
      acPod.material = mat(scene, `srvAcM_${id}_${acZ}`, '#E2E8F0');
      acPod.parent = root;
    }
  }

  // Protruding Front Engine Hood ("kepala mobil/bus")
  const hood = MeshBuilder.CreateBox(`srvHood_${id}`, { width: 2.12, height: 0.88, depth: 1.22 }, scene);
  hood.position = new Vector3(0, 0.94, 1.88);
  hood.material = bodyMat;
  hood.parent = root;
  shadow.addShadowCaster(hood);

  const frontBumper = MeshBuilder.CreateBox(`srvFBump_${id}`, { width: 2.26, height: 0.28, depth: 0.26 }, scene);
  frontBumper.position = new Vector3(0, 0.46, 2.52);
  frontBumper.material = trimMat;
  frontBumper.parent = root;

  const rearBumper = MeshBuilder.CreateBox(`srvRBump_${id}`, { width: 2.26, height: 0.28, depth: 0.26 }, scene);
  rearBumper.position = new Vector3(0, 0.46, -2.36);
  rearBumper.material = trimMat;
  rearBumper.parent = root;

  const grille = MeshBuilder.CreateBox(`srvGrille_${id}`, { width: 1.0, height: 0.34, depth: 0.08 }, scene);
  grille.position = new Vector3(0, 0.84, 2.5);
  grille.material = mat(scene, `srvGrilleM_${id}`, '#CBD5E1');
  grille.parent = root;

  const stripe = MeshBuilder.CreateBox(`srvStripe_${id}`, { width: 2.24, height: 0.32, depth: 4.78 }, scene);
  stripe.position = new Vector3(0, 0.92, 0.08);
  stripe.material = mat(scene, `srvStripeM_${id}`, stripeHex);
  stripe.parent = root;

  // Sloped Windshield above front engine hood
  const windshield = MeshBuilder.CreateBox(`srvWind_${id}`, { width: 1.94, height: 0.68, depth: 0.12 }, scene);
  windshield.position = new Vector3(0, 1.66, 1.62);
  windshield.rotation.x = -0.34;
  windshield.material = glassMat;
  windshield.parent = root;

  // Side mirrors
  for (const sx of [-1.2, 1.2]) {
    const mirror = MeshBuilder.CreateBox(`srvMir_${id}_${sx}`, { width: 0.16, height: 0.24, depth: 0.16 }, scene);
    mirror.position = new Vector3(sx, 1.48, 1.55);
    mirror.material = trimMat;
    mirror.parent = root;
  }

  // Side passenger windows
  for (const wz of [-1.55, -0.58, 0.38]) {
    const win = MeshBuilder.CreateBox(`srvSWin_${id}_${wz}`, { width: 2.25, height: 0.52, depth: 0.72 }, scene);
    win.position = new Vector3(0, 1.68, wz);
    win.material = glassMat;
    win.parent = root;
  }

  // Headlights & taillights
  const hlMat = mat(scene, `srvHLM_${id}`, '#FEF9C3', '#FDE047');
  const tlMat = mat(scene, `srvTLM_${id}`, '#EF4444', '#DC2626');
  for (const lx of [-0.74, 0.74]) {
    const hl = MeshBuilder.CreateBox(`srvHL_${id}_${lx}`, { width: 0.32, height: 0.2, depth: 0.08 }, scene);
    hl.position = new Vector3(lx, 0.86, 2.5);
    hl.material = hlMat;
    hl.parent = root;

    const tl = MeshBuilder.CreateBox(`srvTL_${id}_${lx}`, { width: 0.32, height: 0.2, depth: 0.08 }, scene);
    tl.position = new Vector3(lx, 0.82, -2.32);
    tl.material = tlMat;
    tl.parent = root;
  }

  const sign = makeSignPlane(scene, `srvSign_${id}`, title, signBgHex, signTextHex, 3.6, 0.72);
  sign.position = new Vector3(0, isDoubleDeck ? 3.82 : 2.82, 0);
  sign.parent = root;

  return { node: root, wheels };
}

function buildFireTruckVehicle(
  scene: Scene,
  id: string,
  title: string,
  shadow: ShadowGenerator,
  variantIdx = 0,
): { node: TransformNode; wheels: Mesh[] } {
  const root = new TransformNode(`fire_${id}`, scene);
  const wheels: Mesh[] = [];

  for (const [wx, wz] of [
    [-1.14, 1.62],
    [1.14, 1.62],
    [-1.14, -1.52],
    [1.14, -1.52],
  ]) {
    addDetailedWheel(scene, root, `fire_${id}`, wheels, wx, 0.44, wz, 0.88, 0.32);
  }

  const fPal = [
    { body: '#DC2626', stripe: '#FACC15' },
    { body: '#EA580C', stripe: '#FFFFFF' },
    { body: '#B91C1C', stripe: '#A3E635' },
  ][variantIdx % 3];

  const redMat = mat(scene, `fireRed_${id}`, fPal.body);
  const darkMat = mat(scene, `fireDark_${id}`, '#1E293B');
  const silverMat = mat(scene, `fireSil_${id}`, '#CBD5E1');
  const stripeMat = mat(scene, `fireStr_${id}`, fPal.stripe);
  const glassMat = mat(scene, `fireGlass_${id}`, '#0F172A', '#1E293B', 0.82);

  // Rear Pump & Tank Box
  const tank = MeshBuilder.CreateBox(`fTank_${id}`, { width: 2.24, height: 1.68, depth: 3.15 }, scene);
  tank.position = new Vector3(0, 1.28, -0.78);
  tank.material = redMat;
  tank.parent = root;
  shadow.addShadowCaster(tank);

  // Roll-up Silver Equipment Doors on side
  for (const wz of [-1.45, -0.25]) {
    const shutter = MeshBuilder.CreateBox(`fShut_${id}_${wz}`, { width: 2.28, height: 0.9, depth: 0.92 }, scene);
    shutter.position = new Vector3(0, 1.15, wz);
    shutter.material = silverMat;
    shutter.parent = root;
  }

  // Front Cab + Protruding Nose/Hood ("kepala mobil damkar")
  const cab = MeshBuilder.CreateBox(`fCab_${id}`, { width: 2.16, height: 1.56, depth: 1.05 }, scene);
  cab.position = new Vector3(0, 1.24, 1.32);
  cab.material = redMat;
  cab.parent = root;
  shadow.addShadowCaster(cab);

  const hood = MeshBuilder.CreateBox(`fHood_${id}`, { width: 2.08, height: 0.88, depth: 0.92 }, scene);
  hood.position = new Vector3(0, 0.92, 2.12);
  hood.material = redMat;
  hood.parent = root;

  const frontBumper = MeshBuilder.CreateBox(`fFBump_${id}`, { width: 2.24, height: 0.3, depth: 0.28 }, scene);
  frontBumper.position = new Vector3(0, 0.46, 2.62);
  frontBumper.material = silverMat;
  frontBumper.parent = root;

  const grille = MeshBuilder.CreateBox(`fGrille_${id}`, { width: 1.1, height: 0.42, depth: 0.08 }, scene);
  grille.position = new Vector3(0, 0.86, 2.58);
  grille.material = silverMat;
  grille.parent = root;

  const windshield = MeshBuilder.CreateBox(`fWind_${id}`, { width: 1.94, height: 0.62, depth: 0.1 }, scene);
  windshield.position = new Vector3(0, 1.66, 1.82);
  windshield.rotation.x = -0.22;
  windshield.material = glassMat;
  windshield.parent = root;

  const stripe = MeshBuilder.CreateBox(`fStripe_${id}`, { width: 2.28, height: 0.22, depth: 4.82 }, scene);
  stripe.position = new Vector3(0, 0.72, 0.14);
  stripe.material = stripeMat;
  stripe.parent = root;

  // Rooftop Silver Ladder or Water Cannon Turret depending on island variant
  if (variantIdx % 3 === 2) {
    const turretBase = MeshBuilder.CreateCylinder(`fTurret_${id}`, { diameter: 0.76, height: 0.42, tessellation: 10 }, scene);
    turretBase.position = new Vector3(0, 2.32, -0.35);
    turretBase.material = silverMat;
    turretBase.parent = root;
    const nozzle = MeshBuilder.CreateCylinder(`fNoz_${id}`, { diameter: 0.18, height: 1.65, tessellation: 8 }, scene);
    nozzle.position = new Vector3(0, 2.62, 0.25);
    nozzle.rotation.x = Math.PI / 2.4;
    nozzle.material = stripeMat;
    nozzle.parent = root;
  } else {
    for (const lx of [-0.36, 0.36]) {
      const rail = MeshBuilder.CreateBox(`fLadR_${id}_${lx}`, { width: 0.1, height: 0.14, depth: 3.9 }, scene);
      rail.position = new Vector3(lx, 2.24, -0.35);
      rail.material = silverMat;
      rail.parent = root;
    }
    for (let lz = -2.0; lz <= 1.3; lz += 0.55) {
      const rung = MeshBuilder.CreateBox(`fLadG_${id}_${lz}`, { width: 0.72, height: 0.08, depth: 0.1 }, scene);
      rung.position = new Vector3(0, 2.24, lz);
      rung.material = silverMat;
      rung.parent = root;
    }
  }

  // Red & Amber Siren Beacon on Cab Roof
  const beaconL = MeshBuilder.CreateBox(`fBeacL_${id}`, { width: 0.45, height: 0.24, depth: 0.32 }, scene);
  beaconL.position = new Vector3(-0.35, 2.15, 1.35);
  beaconL.material = mat(scene, `fBeacLM_${id}`, '#EF4444', '#DC2626');
  beaconL.parent = root;

  const beaconR = MeshBuilder.CreateBox(`fBeacR_${id}`, { width: 0.45, height: 0.24, depth: 0.32 }, scene);
  beaconR.position = new Vector3(0.35, 2.15, 1.35);
  beaconR.material = mat(scene, `fBeacRM_${id}`, '#FACC15', '#F59E0B');
  beaconR.parent = root;

  const hlMat = mat(scene, `fHLM_${id}`, '#FEF9C3', '#FDE047');
  for (const lx of [-0.76, 0.76]) {
    const hl = MeshBuilder.CreateBox(`fHL_${id}_${lx}`, { width: 0.32, height: 0.2, depth: 0.08 }, scene);
    hl.position = new Vector3(lx, 0.88, 2.58);
    hl.material = hlMat;
    hl.parent = root;

    const mir = MeshBuilder.CreateBox(`fMir_${id}_${lx}`, { width: 0.16, height: 0.28, depth: 0.16 }, scene);
    mir.position = new Vector3(lx > 0 ? 1.18 : -1.18, 1.48, 1.75);
    mir.material = darkMat;
    mir.parent = root;
  }

  const sign = makeSignPlane(scene, `fireSign_${id}`, title, '#991B1B', '#FEF08A', 3.6, 0.72);
  sign.position = new Vector3(0, 3.0, 0);
  sign.parent = root;

  return { node: root, wheels };
}

function buildPoliceCarVehicle(
  scene: Scene,
  id: string,
  title: string,
  shadow: ShadowGenerator,
  variantIdx = 0,
): { node: TransformNode; wheels: Mesh[] } {
  const root = new TransformNode(`pol_${id}`, scene);
  const wheels: Mesh[] = [];

  const isSuvPatrol = variantIdx % 3 === 1;
  const isCyberPatrol = variantIdx % 3 === 2;
  const wheelD = isSuvPatrol ? 0.82 : 0.72;

  for (const [wx, wz] of [
    [-0.98, 1.24],
    [0.98, 1.24],
    [-0.98, -1.18],
    [0.98, -1.18],
  ]) {
    addDetailedWheel(scene, root, `pol_${id}`, wheels, wx, wheelD * 0.5, wz, wheelD, 0.26);
  }

  const pPal = isSuvPatrol
    ? { door: '#FACC15', body: '#0F172A' }
    : isCyberPatrol
      ? { door: '#E2E8F0', body: '#0284C7' }
      : { door: '#F8FAFC', body: '#1E3A8A' };

  const whiteMat = mat(scene, `polWhite_${id}`, pPal.door);
  const navyMat = mat(scene, `polNavy_${id}`, pPal.body);
  const trimMat = mat(scene, `polTrim_${id}`, '#0F172A');
  const glassMat = mat(scene, `polGlass_${id}`, '#0F172A', '#1E293B', 0.65);

  const liftY = isSuvPatrol ? 0.12 : 0;

  const chassis = MeshBuilder.CreateBox(`pChas_${id}`, { width: 1.96, height: 0.34, depth: 3.9 }, scene);
  chassis.position = new Vector3(0, 0.44 + liftY, 0);
  chassis.material = navyMat;
  chassis.parent = root;
  shadow.addShadowCaster(chassis);

  // Front engine hood ("kepala mobil polisi")
  const hood = MeshBuilder.CreateBox(`pHood_${id}`, { width: 1.9, height: 0.48, depth: 1.26 }, scene);
  hood.position = new Vector3(0, 0.72 + liftY, 1.34);
  hood.material = navyMat;
  hood.parent = root;

  // Rear trunk or SUV rear cabin
  const trunk = MeshBuilder.CreateBox(
    `pTrunk_${id}`,
    { width: 1.9, height: isSuvPatrol ? 0.92 : 0.48, depth: 0.94 },
    scene,
  );
  trunk.position = new Vector3(0, (isSuvPatrol ? 0.94 : 0.74) + liftY, -1.48);
  trunk.material = navyMat;
  trunk.parent = root;

  // Police Doors & Cabin
  const cabinLower = MeshBuilder.CreateBox(`pCabL_${id}`, { width: 1.98, height: 0.44, depth: 1.6 }, scene);
  cabinLower.position = new Vector3(0, 0.76 + liftY, -0.14);
  cabinLower.material = whiteMat;
  cabinLower.parent = root;

  const roof = MeshBuilder.CreateBox(
    `pRoof_${id}`,
    { width: 1.64, height: 0.14, depth: isSuvPatrol ? 2.15 : 1.48 },
    scene,
  );
  roof.position = new Vector3(0, (isSuvPatrol ? 1.56 : 1.48) + liftY, isSuvPatrol ? -0.5 : -0.2);
  roof.material = whiteMat;
  roof.parent = root;
  shadow.addShadowCaster(roof);

  const windshield = MeshBuilder.CreateBox(`pWind_${id}`, { width: 1.56, height: 0.62, depth: 0.1 }, scene);
  windshield.position = new Vector3(0, 1.2 + liftY, 0.66);
  windshield.rotation.x = -0.58;
  windshield.material = glassMat;
  windshield.parent = root;

  const sideGlass = MeshBuilder.CreateBox(
    `pSGlass_${id}`,
    { width: 1.68, height: 0.46, depth: isSuvPatrol ? 1.98 : 1.36 },
    scene,
  );
  sideGlass.position = new Vector3(0, (isSuvPatrol ? 1.26 : 1.2) + liftY, isSuvPatrol ? -0.48 : -0.2);
  sideGlass.material = glassMat;
  sideGlass.parent = root;

  if (isCyberPatrol) {
    const spoiler = MeshBuilder.CreateBox(`pWing_${id}`, { width: 1.88, height: 0.1, depth: 0.34 }, scene);
    spoiler.position = new Vector3(0, 1.18, -1.78);
    spoiler.material = trimMat;
    spoiler.parent = root;
  }

  // Push-bar Front Bumper
  const pushBar = MeshBuilder.CreateBox(`pPush_${id}`, { width: 1.4, height: 0.36, depth: 0.24 }, scene);
  pushBar.position = new Vector3(0, 0.56 + liftY, 2.02);
  pushBar.material = trimMat;
  pushBar.parent = root;

  // Red & Blue Siren Bar on Roof
  const sirenY = (isSuvPatrol ? 1.72 : 1.64) + liftY;
  const sirenR = MeshBuilder.CreateBox(`pSirR_${id}`, { width: 0.48, height: 0.2, depth: 0.28 }, scene);
  sirenR.position = new Vector3(-0.32, sirenY, -0.18);
  sirenR.material = mat(scene, `pSirRM_${id}`, '#EF4444', '#DC2626');
  sirenR.parent = root;

  const sirenB = MeshBuilder.CreateBox(`pSirB_${id}`, { width: 0.48, height: 0.2, depth: 0.28 }, scene);
  sirenB.position = new Vector3(0.32, sirenY, -0.18);
  sirenB.material = mat(scene, `pSirBM_${id}`, '#38BDF8', '#2563EB');
  sirenB.parent = root;

  const hlMat = mat(scene, `pHLM_${id}`, '#FEF9C3', '#FDE047');
  const tlMat = mat(scene, `pTLM_${id}`, '#EF4444', '#DC2626');
  for (const lx of [-0.68, 0.68]) {
    const hl = MeshBuilder.CreateBox(`pHL_${id}_${lx}`, { width: 0.32, height: 0.18, depth: 0.08 }, scene);
    hl.position = new Vector3(lx, 0.72 + liftY, 1.98);
    hl.material = hlMat;
    hl.parent = root;

    const tl = MeshBuilder.CreateBox(`pTL_${id}_${lx}`, { width: 0.34, height: 0.18, depth: 0.08 }, scene);
    tl.position = new Vector3(lx, 0.72 + liftY, -1.96);
    tl.material = tlMat;
    tl.parent = root;
  }

  const sign = makeSignPlane(scene, `polSign_${id}`, title, pPal.body, '#FFFFFF', 3.4, 0.7);
  sign.position = new Vector3(0, 2.48 + liftY, 0);
  sign.parent = root;

  return { node: root, wheels };
}

function buildAmbulanceVehicle(
  scene: Scene,
  id: string,
  title: string,
  shadow: ShadowGenerator,
  variantIdx = 0,
): { node: TransformNode; wheels: Mesh[] } {
  const root = new TransformNode(`amb_${id}`, scene);
  const wheels: Mesh[] = [];

  for (const [wx, wz] of [
    [-1.08, 1.54],
    [1.08, 1.54],
    [-1.08, -1.36],
    [1.08, -1.36],
  ]) {
    addDetailedWheel(scene, root, `amb_${id}`, wheels, wx, 0.4, wz, 0.8, 0.28);
  }

  const aPal = [
    { body: '#FFFFFF', accent: '#DC2626', accentEmis: '#B91C1C' },
    { body: '#FEF08A', accent: '#059669', accentEmis: '#10B981' },
    { body: '#F8FAFC', accent: '#0284C7', accentEmis: '#38BDF8' },
  ][variantIdx % 3];

  const whiteMat = mat(scene, `ambW_${id}`, aPal.body);
  const redMat = mat(scene, `ambR_${id}`, aPal.accent, aPal.accentEmis);
  const trimMat = mat(scene, `ambT_${id}`, '#1E293B');
  const glassMat = mat(scene, `ambG_${id}`, '#0F172A', '#1E293B', 0.8);

  // Rear Patient Cabin
  const cabinBox = MeshBuilder.CreateBox(`aCab_${id}`, { width: 2.12, height: 1.62, depth: 3.1 }, scene);
  cabinBox.position = new Vector3(0, 1.22, -0.52);
  cabinBox.material = whiteMat;
  cabinBox.parent = root;
  shadow.addShadowCaster(cabinBox);

  // Protruding Front Engine Hood & Cab ("kepala mobil ambulans")
  const driverCab = MeshBuilder.CreateBox(`aDrv_${id}`, { width: 2.02, height: 1.05, depth: 0.72 }, scene);
  driverCab.position = new Vector3(0, 1.48, 1.28);
  driverCab.material = whiteMat;
  driverCab.parent = root;

  const hood = MeshBuilder.CreateBox(`aHood_${id}`, { width: 2.02, height: 0.84, depth: 1.12 }, scene);
  hood.position = new Vector3(0, 0.88, 1.82);
  hood.material = whiteMat;
  hood.parent = root;
  shadow.addShadowCaster(hood);

  const frontBumper = MeshBuilder.CreateBox(`aFBump_${id}`, { width: 2.14, height: 0.24, depth: 0.24 }, scene);
  frontBumper.position = new Vector3(0, 0.42, 2.42);
  frontBumper.material = trimMat;
  frontBumper.parent = root;

  const windshield = MeshBuilder.CreateBox(`aWind_${id}`, { width: 1.86, height: 0.64, depth: 0.1 }, scene);
  windshield.position = new Vector3(0, 1.56, 1.58);
  windshield.rotation.x = -0.36;
  windshield.material = glassMat;
  windshield.parent = root;

  const stripe = MeshBuilder.CreateBox(`aStr_${id}`, { width: 2.16, height: 0.24, depth: 4.35 }, scene);
  stripe.position = new Vector3(0, 0.88, 0.12);
  stripe.material = redMat;
  stripe.parent = root;

  // Medical Crosses on Left & Right Sides
  for (const sx of [-1.08, 1.08]) {
    const cv = MeshBuilder.CreateBox(`aCrossV_${id}_${sx}`, { width: 0.08, height: 0.64, depth: 0.22 }, scene);
    cv.position = new Vector3(sx, 1.48, -0.55);
    cv.material = redMat;
    cv.parent = root;

    const ch = MeshBuilder.CreateBox(`aCrossH_${id}_${sx}`, { width: 0.08, height: 0.22, depth: 0.64 }, scene);
    ch.position = new Vector3(sx, 1.48, -0.55);
    ch.material = redMat;
    ch.parent = root;
  }

  // Red & Blue Ambulance Lightbar
  const beaconL = MeshBuilder.CreateBox(`aBeacL_${id}`, { width: 0.44, height: 0.2, depth: 0.28 }, scene);
  beaconL.position = new Vector3(-0.34, 2.12, 1.15);
  beaconL.material = redMat;
  beaconL.parent = root;

  const beaconR = MeshBuilder.CreateBox(`aBeacR_${id}`, { width: 0.44, height: 0.2, depth: 0.28 }, scene);
  beaconR.position = new Vector3(0.34, 2.12, 1.15);
  beaconR.material = mat(scene, `aBeacRM_${id}`, '#38BDF8', '#2563EB');
  beaconR.parent = root;

  const hlMat = mat(scene, `aHLM_${id}`, '#FEF9C3', '#FDE047');
  for (const lx of [-0.72, 0.72]) {
    const hl = MeshBuilder.CreateBox(`aHL_${id}_${lx}`, { width: 0.3, height: 0.18, depth: 0.08 }, scene);
    hl.position = new Vector3(lx, 0.82, 2.38);
    hl.material = hlMat;
    hl.parent = root;
  }

  const sign = makeSignPlane(scene, `ambSign_${id}`, title, aPal.accent, '#FFFFFF', 3.4, 0.7);
  sign.position = new Vector3(0, 2.75, 0);
  sign.parent = root;

  return { node: root, wheels };
}

function buildNpcVehicleRider(
  scene: Scene,
  id: string,
  vType: 'bicycle' | 'scooter' | 'motorcycle',
  riderLabel: string,
  shirtHex: string,
  skinHex: string,
  shadow: ShadowGenerator,
  pantsHex = '#0F172A',
  accessory?: NpcAcc,
  theme?: IslandVisualTheme,
  variantIdx = 0,
): { node: TransformNode; wheels: Mesh[]; rig: AvatarRig; vehiclePose: 'bicycle' | 'scooter' | 'motorcycle' } {
  const veh = buildDriveableVehicleMesh(scene, `npcVeh_${id}`, vType, shadow, false, theme, 'sedan', variantIdx);
  const rig = buildAvatarRig(
    scene,
    `npcRider_${id}`,
    {
      gender: vType === 'bicycle' ? 'female' : 'male',
      hairStyle: vType === 'bicycle' ? 'ponytail' : 'short',
      hairColor: '#1E293B',
      shirtColor: shirtHex,
      pantsColor: pantsHex,
      shoeColor: '#FFFFFF',
      skinColor: skinHex,
      accessory: accessory || (vType === 'motorcycle' ? 'explorer_hat' : 'glasses'),
      characterName: riderLabel,
    },
    riderLabel,
    shadow,
  );
  rig.root.parent = veh.node;
  const seatZ = vType === 'scooter' ? -0.05 : -0.18;
  rig.root.position = new Vector3(0, veh.seatOffsetY, seatZ);
  rig.namePlane.position.y = vType === 'scooter' ? 2.5 : 2.35;
  applyVehiclePose(rig, vType, 0, true);

  return { node: veh.node, wheels: veh.wheels, rig, vehiclePose: vType };
}

function buildUksBuilding(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  platforms: PlatformCollider[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
): InteractiveHotspot {
  const isEng = islandSlug === 'english-island';
  const root = new TransformNode(`uksRoot_${islandSlug}`, scene);
  root.position = new Vector3(x, 0, z);

  const body = MeshBuilder.CreateBox(`uksBody_${islandSlug}`, { width: 4.8, height: 2.9, depth: 3.8 }, scene);
  body.position.y = 1.45;
  body.material = mat(scene, `uksBodyM_${islandSlug}`, '#FFFFFF');
  body.parent = root;
  shadow.addShadowCaster(body);

  const roof = MeshBuilder.CreateBox(`uksRoof_${islandSlug}`, { width: 5.1, height: 0.34, depth: 4.1 }, scene);
  roof.position.y = 3.05;
  roof.material = mat(scene, `uksRoofM_${islandSlug}`, '#059669');
  roof.parent = root;

  const awning = MeshBuilder.CreateBox(`uksAwn_${islandSlug}`, { width: 2.6, height: 0.22, depth: 1.2 }, scene);
  awning.position = new Vector3(0, 2.2, 2.25);
  awning.material = mat(scene, `uksAwnM_${islandSlug}`, '#10B981');
  awning.parent = root;

  const crossMat = mat(scene, `uksCrossM_${islandSlug}`, '#10B981', '#059669');
  const cv = MeshBuilder.CreateBox(`uksCV_${islandSlug}`, { width: 0.36, height: 1.15, depth: 0.16 }, scene);
  cv.position = new Vector3(0, 2.55, 1.95);
  cv.material = crossMat;
  cv.parent = root;
  const ch = MeshBuilder.CreateBox(`uksCH_${islandSlug}`, { width: 1.15, height: 0.36, depth: 0.16 }, scene);
  ch.position = new Vector3(0, 2.55, 1.95);
  ch.material = crossMat;
  ch.parent = root;

  platforms.push({ id: `uks_roof_${islandSlug}`, minX: x - 2.55, maxX: x + 2.55, minZ: z - 2.05, maxZ: z + 2.05, topY: 3.22 });

  const star = MeshBuilder.CreatePolyhedron(`uksStar_${islandSlug}`, { type: 1, size: 0.42 }, scene);
  star.position = new Vector3(0, 3.85, 0);
  star.material = crossMat;
  star.parent = root;
  animatedMeshes.push({ mesh: star, speed: 2.1, baseY: 3.85, spin: true });

  const sign = makeSignPlane(
    scene,
    `uksSign_${islandSlug}`,
    isEng ? 'SCHOOL CLINIC · UKS' : 'GEDUNG UKS · KESEHATAN',
    '#065F46',
    '#FEF08A',
    3.9,
    0.78,
  );
  sign.position = new Vector3(0, 4.75, 0);
  sign.parent = root;

  return {
    id: `civic_uks_${islandSlug}`,
    kind: 'uks',
    label: isEng ? 'School Health Unit (UKS)' : 'Gedung UKS (Usaha Kesehatan Sekolah)',
    sublabel: isEng
      ? 'Press [E] for School Health, hygiene & nutrition quiz!'
      : 'Tekan [E] untuk Kuis Trias UKS, P3K Sekolah & Hidup Sehat!',
    position: new Vector3(x, 0, z),
    radius: 4.1,
    mesh: root,
  };
}

function buildPmrBuilding(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  platforms: PlatformCollider[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
): InteractiveHotspot {
  const isEng = islandSlug === 'english-island';
  const root = new TransformNode(`pmrRoot_${islandSlug}`, scene);
  root.position = new Vector3(x, 0, z);

  const body = MeshBuilder.CreateBox(`pmrBody_${islandSlug}`, { width: 4.8, height: 2.9, depth: 3.8 }, scene);
  body.position.y = 1.45;
  body.material = mat(scene, `pmrBodyM_${islandSlug}`, '#F8FAFC');
  body.parent = root;
  shadow.addShadowCaster(body);

  const roof = MeshBuilder.CreateBox(`pmrRoof_${islandSlug}`, { width: 5.1, height: 0.34, depth: 4.1 }, scene);
  roof.position.y = 3.05;
  roof.material = mat(scene, `pmrRoofM_${islandSlug}`, '#B91C1C');
  roof.parent = root;

  const band = MeshBuilder.CreateBox(`pmrBand_${islandSlug}`, { width: 4.88, height: 0.28, depth: 3.88 }, scene);
  band.position.y = 0.72;
  band.material = mat(scene, `pmrBandM_${islandSlug}`, '#EF4444');
  band.parent = root;

  const crossMat = mat(scene, `pmrCrossM_${islandSlug}`, '#DC2626', '#B91C1C');
  const cv = MeshBuilder.CreateBox(`pmrCV_${islandSlug}`, { width: 0.4, height: 1.25, depth: 0.16 }, scene);
  cv.position = new Vector3(0, 1.95, 1.95);
  cv.material = crossMat;
  cv.parent = root;
  const ch = MeshBuilder.CreateBox(`pmrCH_${islandSlug}`, { width: 1.25, height: 0.4, depth: 0.16 }, scene);
  ch.position = new Vector3(0, 1.95, 1.95);
  ch.material = crossMat;
  ch.parent = root;

  platforms.push({ id: `pmr_roof_${islandSlug}`, minX: x - 2.55, maxX: x + 2.55, minZ: z - 2.05, maxZ: z + 2.05, topY: 3.22 });

  const emblem = MeshBuilder.CreatePolyhedron(`pmrEmb_${islandSlug}`, { type: 1, size: 0.42 }, scene);
  emblem.position = new Vector3(0, 3.85, 0);
  emblem.material = crossMat;
  emblem.parent = root;
  animatedMeshes.push({ mesh: emblem, speed: 2.1, baseY: 3.85, spin: true });

  const sign = makeSignPlane(
    scene,
    `pmrSign_${islandSlug}`,
    isEng ? 'YOUTH RED CROSS · PMR' : 'MARKAS PMR · KEMANUSIAAN',
    '#991B1B',
    '#FFFFFF',
    3.9,
    0.78,
  );
  sign.position = new Vector3(0, 4.75, 0);
  sign.parent = root;

  return {
    id: `civic_pmr_${islandSlug}`,
    kind: 'pmr',
    label: isEng ? 'Youth Red Cross Station (PMR)' : 'Markas PMR (Palang Merah Remaja)',
    sublabel: isEng
      ? 'Press [E] for Red Cross first aid & humanitarian quiz!'
      : 'Tekan [E] untuk Kuis Tri Bakti PMR, Pembidaian & Kepalangmerahan!',
    position: new Vector3(x, 0, z),
    radius: 4.1,
    mesh: root,
  };
}

function buildPramukaBuilding(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  platforms: PlatformCollider[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
): InteractiveHotspot {
  const isEng = islandSlug === 'english-island';
  const root = new TransformNode(`pramRoot_${islandSlug}`, scene);
  root.position = new Vector3(x, 0, z);

  const deck = MeshBuilder.CreateBox(`pramDeck_${islandSlug}`, { width: 5.4, height: 0.24, depth: 4.4 }, scene);
  deck.position.y = 0.12;
  deck.material = mat(scene, `pramDeckM_${islandSlug}`, '#D6D3D1');
  deck.parent = root;

  const cabin = MeshBuilder.CreateBox(`pramBody_${islandSlug}`, { width: 4.6, height: 2.5, depth: 3.6 }, scene);
  cabin.position.y = 1.45;
  cabin.material = mat(scene, `pramBodyM_${islandSlug}`, '#D97706');
  cabin.parent = root;
  shadow.addShadowCaster(cabin);

  // Steep Scout Pyramid Tent Roof
  const roof = MeshBuilder.CreateCylinder(
    `pramRoof_${islandSlug}`,
    { diameterTop: 0.3, diameterBottom: 5.8, height: 1.9, tessellation: 4 },
    scene,
  );
  roof.position.y = 3.6;
  roof.rotation.y = Math.PI / 4;
  roof.material = mat(scene, `pramRoofM_${islandSlug}`, '#78350F');
  roof.parent = root;
  shadow.addShadowCaster(roof);

  // Scout Flagpole & Scarf Pennant
  const pole = MeshBuilder.CreateCylinder(`pramPole_${islandSlug}`, { diameter: 0.12, height: 4.5, tessellation: 6 }, scene);
  pole.position = new Vector3(2.5, 2.25, 1.8);
  pole.material = mat(scene, `pramPoleM_${islandSlug}`, '#E2E8F0');
  pole.parent = root;

  const flag = MeshBuilder.CreateBox(`pramFlag_${islandSlug}`, { width: 1.1, height: 0.55, depth: 0.08 }, scene);
  flag.position = new Vector3(3.05, 4.15, 1.8);
  flag.material = mat(scene, `pramFlagM_${islandSlug}`, '#FACC15', '#EAB308');
  flag.parent = root;

  // Mini Campfire Emblem in Front
  const fireGlow = MeshBuilder.CreateSphere(`pramFire_${islandSlug}`, { diameter: 0.52, segments: 6 }, scene);
  fireGlow.position = new Vector3(-2.3, 0.45, 2.0);
  fireGlow.material = mat(scene, `pramFireM_${islandSlug}`, '#F97316', '#EA580C');
  fireGlow.parent = root;
  animatedMeshes.push({ mesh: fireGlow, speed: 3.0, baseY: 0.45 });

  platforms.push({ id: `pram_deck_${islandSlug}`, minX: x - 2.3, maxX: x + 2.3, minZ: z - 1.8, maxZ: z + 1.8, topY: 2.7 });

  const sign = makeSignPlane(
    scene,
    `pramSign_${islandSlug}`,
    isEng ? 'SCOUT BASE · PRAMUKA' : 'SANGGAR PRAMUKA · DASA DARMA',
    '#78350F',
    '#FEF08A',
    4.0,
    0.78,
  );
  sign.position = new Vector3(0, 5.15, 0);
  sign.parent = root;

  return {
    id: `civic_pramuka_${islandSlug}`,
    kind: 'pramuka',
    label: isEng ? 'Scout Lodge (Pramuka)' : 'Sanggar Pramuka (Praja Muda Karana)',
    sublabel: isEng
      ? 'Press [E] for Scouting knots, compass & nature skills quiz!'
      : 'Tekan [E] untuk Kuis Sandi, Tali-Temali, Kompas & Dasa Darma Pramuka!',
    position: new Vector3(x, 0, z),
    radius: 4.1,
    mesh: root,
  };
}

function buildKnowledgeStar(
  scene: Scene,
  id: string,
  x: number,
  z: number,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  isEng = false,
): InteractiveHotspot {
  const star = MeshBuilder.CreatePolyhedron(`star_${id}`, { type: 1, size: 0.6 }, scene);
  star.position = new Vector3(x, 1.4, z);
  star.material = mat(scene, `starMat_${id}`, '#FACC15', '#CA8A04');
  animatedMeshes.push({ mesh: star, speed: 2.4, baseY: 1.4, spin: true });

  return {
    id,
    kind: 'star',
    label: isEng ? 'Knowledge Star' : 'Bintang Pengetahuan',
    sublabel: isEng ? 'Press [E] to check hint' : 'Tekan [E] untuk memeriksa petunjuk',
    position: new Vector3(x, 0, z),
    radius: 2.6,
    mesh: star,
  };
}

function buildTrashPickup(
  scene: Scene,
  id: string,
  itemId: string,
  label: string,
  category: 'Organik' | 'Anorganik' | 'Kertas',
  x: number,
  z: number,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  isEng = false,
): InteractiveHotspot {
  const root = new TransformNode(`trashRoot_${id}`, scene);
  root.position = new Vector3(x, 0.7, z);

  const ring = MeshBuilder.CreateTorus(`trashRing_${id}`, { diameter: 1.5, thickness: 0.08, tessellation: 16 }, scene);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.58;
  ring.material = mat(scene, `trashRingM_${id}`, '#10B981', '#059669');
  ring.parent = root;

  if (category === 'Anorganik') {
    // Plastic bottle / aluminum can visual
    const body = MeshBuilder.CreateCylinder(
      `trashBody_${id}`,
      { diameter: 0.45, height: 0.85, tessellation: 12 },
      scene,
    );
    body.rotation.z = 0.35;
    body.material = mat(scene, `trashBodyM_${id}`, '#38BDF8', '#0284C7');
    body.parent = root;

    const cap = MeshBuilder.CreateCylinder(
      `trashCap_${id}`,
      { diameter: 0.22, height: 0.16, tessellation: 10 },
      scene,
    );
    cap.position.y = 0.48;
    cap.rotation.z = 0.35;
    cap.material = mat(scene, `trashCapM_${id}`, '#EF4444');
    cap.parent = root;
  } else if (category === 'Organik') {
    const leaf1 = MeshBuilder.CreateSphere(`trashLeaf1_${id}`, { diameter: 0.68, segments: 8 }, scene);
    leaf1.scaling = new Vector3(1.2, 0.55, 0.9);
    leaf1.material = mat(scene, `trashLeafM_${id}`, '#65A30D', '#4D7C0F');
    leaf1.parent = root;
  } else {
    const paper = MeshBuilder.CreateBox(`trashPaper_${id}`, { width: 0.65, height: 0.25, depth: 0.5 }, scene);
    paper.rotation.y = 0.4;
    paper.material = mat(scene, `trashPaperM_${id}`, '#F8FAFC', '#CBD5E1');
    paper.parent = root;
  }

  animatedMeshes.push({ mesh: root, speed: 2.3, baseY: 0.72, spin: true });

  return {
    id,
    kind: 'trash',
    label,
    sublabel: isEng
      ? 'Touch to pick up litter, then sort it at the Recycling Station!'
      : 'Sentuh untuk memungut sampah, lalu buang di Stasiun Tong Sampah!',
    position: new Vector3(x, 0.7, z),
    radius: 2.5,
    itemId,
    trashCategory: category,
    mesh: root,
  };
}

function buildTrashBinStation(
  scene: Scene,
  id: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  platforms?: PlatformCollider[],
): InteractiveHotspot {
  const isEng = id === 'english-island';
  const station = new TransformNode(`trashStation_${id}`, scene);
  station.position = new Vector3(x, 0, z);

  const base = MeshBuilder.CreateBox(`tsBase_${id}`, { width: 4.4, height: 0.24, depth: 2.2 }, scene);
  base.position.y = 0.12;
  base.material = mat(scene, `tsBaseM_${id}`, '#E2E8F0');
  base.parent = station;
  base.receiveShadows = true;

  const bins: [number, string, string][] = [
    [-1.25, '#16A34A', '#14532D'], // Organik (Hijau)
    [0, '#EAB308', '#713F12'], // Anorganik (Kuning)
    [1.25, '#2563EB', '#1E3A8A'], // Kertas (Biru)
  ];
  bins.forEach(([bx, col, lidCol], idx) => {
    const binBody = MeshBuilder.CreateBox(`tsBin_${id}_${idx}`, { width: 0.95, height: 1.25, depth: 0.95 }, scene);
    binBody.position = new Vector3(bx, 0.85, 0);
    binBody.material = mat(scene, `tsBinM_${id}_${idx}`, col);
    binBody.parent = station;
    shadow.addShadowCaster(binBody);

    const lid = MeshBuilder.CreateBox(`tsLid_${id}_${idx}`, { width: 1.05, height: 0.2, depth: 1.05 }, scene);
    lid.position = new Vector3(bx, 1.56, 0);
    lid.material = mat(scene, `tsLidM_${id}_${idx}`, lidCol);
    lid.parent = station;
  });

  const sign = makeSignPlane(
    scene,
    `tsSign_${id}`,
    isEng ? 'RECYCLING BINS · SORT WASTE' : 'TONG SAMPAH · BUANG SAMPAH',
    '#065F46',
    '#FEF08A',
    4.0,
    0.8,
  );
  sign.position = new Vector3(0, 2.95, 0);
  sign.parent = station;

  platforms?.push({
    id: `ts_col_${id}`,
    minX: x - 1.9,
    maxX: x + 1.9,
    minZ: z - 0.65,
    maxZ: z + 0.65,
    minY: 0,
    topY: 1.75,
  });

  return {
    id: `trash_bin_${id}`,
    kind: 'trash_bin',
    label: isEng ? 'Recycling Station (Organic & Plastic)' : 'Stasiun Tong Sampah Pilah (Organik & Anorganik)',
    sublabel: isEng
      ? 'Approach or press [E] to sort and recycle collected trash!'
      : 'Hampiri atau tekan [E] untuk memilah & membuang sampah yang kamu pungut!',
    position: new Vector3(x, 0, z),
    radius: 3.6,
    autoOpenOnEnter: true,
    mesh: station,
  };
}

function buildCoastalLife(
  scene: Scene,
  islandSlug: string,
  islandRadius: number,
  shadow: ShadowGenerator,
  movingActors: MovingWorldActor[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  islandShape: IslandShape = 'circle',
) {
  // 1. 3 Orang Berjemur di Pinggir Pantai (Handuk Pantai + Payung Warna-warni + Bantal)
  const sunbathSpecs = [
    { angle: 0.45, towelHex: '#EF4444', umbHex: '#FACC15', skin: '#F3C6A5', hair: '#0F172A', shirt: '#38BDF8', name: 'Berjemur 1' },
    { angle: 2.55, towelHex: '#0EA5E9', umbHex: '#FB7185', skin: '#E5B28A', hair: '#451A03', shirt: '#F59E0B', name: 'Berjemur 2' },
    { angle: 4.55, towelHex: '#10B981', umbHex: '#F97316', skin: '#F7D5BA', hair: '#1E293B', shirt: '#EC4899', name: 'Berjemur 3' },
  ];

  sunbathSpecs.forEach((sb, idx) => {
    const [sx, sz] = getCoastalPoint(islandShape, islandRadius + 3.1, sb.angle, 0);
    const spot = new TransformNode(`sunbath_${islandSlug}_${idx}`, scene);
    spot.position = new Vector3(sx, -0.14, sz);
    spot.rotation.y = Math.atan2(-sx, -sz);

    const towel = MeshBuilder.CreateBox(`sbTowel_${idx}`, { width: 1.25, height: 0.06, depth: 2.35 }, scene);
    towel.position.y = 0.03;
    towel.material = mat(scene, `sbTowelM_${idx}`, sb.towelHex);
    towel.parent = spot;

    const pillow = MeshBuilder.CreateBox(`sbPil_${idx}`, { width: 0.72, height: 0.14, depth: 0.42 }, scene);
    pillow.position = new Vector3(0, 0.1, -0.82);
    pillow.material = mat(scene, `sbPilM_${idx}`, '#FFFFFF');
    pillow.parent = spot;

    const pole = MeshBuilder.CreateCylinder(`sbPole_${idx}`, { diameter: 0.09, height: 2.35, tessellation: 8 }, scene);
    pole.position = new Vector3(0.95, 1.15, -0.7);
    pole.rotation.z = 0.14;
    pole.material = mat(scene, `sbPoleM_${idx}`, '#F8FAFC');
    pole.parent = spot;
    shadow.addShadowCaster(pole);

    const canopy = MeshBuilder.CreateCylinder(
      `sbCan_${idx}`,
      { diameterTop: 0.18, diameterBottom: 2.7, height: 0.65, tessellation: 8 },
      scene,
    );
    canopy.position = new Vector3(0.75, 2.25, -0.7);
    canopy.rotation.z = 0.14;
    canopy.material = mat(scene, `sbCanM_${idx}`, sb.umbHex);
    canopy.parent = spot;
    shadow.addShadowCaster(canopy);

    const liePivot = new TransformNode(`sbLie_${idx}`, scene);
    liePivot.position = new Vector3(0, 0.24, 0.85);
    liePivot.rotation.x = -Math.PI / 2;
    liePivot.parent = spot;

    const rig = buildAvatarRig(
      scene,
      `sbAvatar_${islandSlug}_${idx}`,
      {
        gender: idx % 2 === 0 ? 'male' : 'female',
        hairStyle: idx % 2 === 0 ? 'short' : 'bob',
        hairColor: sb.hair,
        shirtColor: sb.shirt,
        pantsColor: '#FDE047',
        shoeColor: '#FFFFFF',
        skinColor: sb.skin,
        accessory: 'glasses',
        characterName: sb.name,
      },
      '',
    );
    rig.namePlane.isVisible = false;
    rig.root.parent = liePivot;
    rig.leftArmPivot.rotation.x = -2.4;
    rig.rightArmPivot.rotation.x = -2.4;
  });

  // 2. 3 Orang Berenang di Pinggir Laut (Pelampung Warna-warni + Gerak Mengayuh)
  const makeCoastalLoop = (baseRadius: number, angSpeed: number, phase: number): PolylineActorPath | undefined => {
    if (islandShape === 'circle') return undefined;
    const pts: [number, number][] = [];
    const steps = 28;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push(getCoastalPoint(islandShape, baseRadius, a, 0));
    }
    const path = makePolylineActorPath(pts, angSpeed * baseRadius, 0);
    path.offsetDist = (phase / (Math.PI * 2)) * path.totalLen;
    return path;
  };

  const swimSpecs = [
    { phase: 0.95, floatHex: '#EC4899', shirt: '#38BDF8', radius: islandRadius + 13.5, speed: 0.055 },
    { phase: 3.05, floatHex: '#FACC15', shirt: '#10B981', radius: islandRadius + 15.0, speed: -0.048 },
    { phase: 5.15, floatHex: '#38BDF8', shirt: '#F97316', radius: islandRadius + 14.2, speed: 0.052 },
  ];

  swimSpecs.forEach((sw, idx) => {
    const swimNode = new TransformNode(`swimmer_${islandSlug}_${idx}`, scene);
    const [initSx, initSz] = getCoastalPoint(islandShape, sw.radius, sw.phase, 0);
    swimNode.position = new Vector3(initSx, -0.78, initSz);

    const ring = MeshBuilder.CreateTorus(
      `swRing_${idx}`,
      { diameter: 1.25, thickness: 0.26, tessellation: 14 },
      scene,
    );
    ring.position.y = 0.04;
    ring.material = mat(scene, `swRingM_${idx}`, sw.floatHex);
    ring.parent = swimNode;

    const swimPivot = new TransformNode(`swPivot_${idx}`, scene);
    swimPivot.position = new Vector3(0, -0.04, -0.82);
    swimPivot.rotation.x = Math.PI / 2;
    swimPivot.parent = swimNode;

    const rig = buildAvatarRig(
      scene,
      `swAvatar_${islandSlug}_${idx}`,
      {
        gender: idx === 1 ? 'female' : 'male',
        hairStyle: idx === 1 ? 'ponytail' : 'short',
        hairColor: '#0F172A',
        shirtColor: sw.shirt,
        pantsColor: '#1E3A8A',
        skinColor: '#F3C6A5',
        accessory: 'none',
        characterName: `Perenang ${idx + 1}`,
      },
      '',
    );
    rig.namePlane.isVisible = false;
    rig.root.parent = swimPivot;
    rig.headNode.rotation.x = -0.75; // mendongak bernapas di permukaan air

    movingActors.push({
      node: swimNode,
      centerX: 0,
      centerZ: 0,
      radiusX: sw.radius,
      radiusZ: sw.radius,
      angularSpeed: sw.speed,
      phase: sw.phase,
      polylinePath: makeCoastalLoop(sw.radius, sw.speed, sw.phase),
      baseY: -0.78,
      bobAmp: 0.08,
      bobSpeed: 2.5,
      swimRig: rig,
    });
  });

  // 3. 3 Perahu Nelayan di Laut Sekitar Pulau (Lambung Kayu, Cadik, Layar, Lentera, & Nelayan Duduk)
  const boatSpecs = [
    { phase: 0.3, radius: islandRadius + 24, speed: 0.072, hullHex: '#1D4ED8', trimHex: '#FACC15', sailHex: '#FFFFFF' },
    { phase: 2.4, radius: islandRadius + 32, speed: -0.058, hullHex: '#DC2626', trimHex: '#F8FAFC', sailHex: '#FEF3C7' },
    { phase: 4.4, radius: islandRadius + 40, speed: 0.052, hullHex: '#059669', trimHex: '#F97316', sailHex: '#E0F2FE' },
  ];

  boatSpecs.forEach((bs, idx) => {
    const boat = new TransformNode(`boat_${islandSlug}_${idx}`, scene);
    boat.position = new Vector3(
      Math.cos(bs.phase) * bs.radius,
      -0.8,
      Math.sin(bs.phase) * bs.radius,
    );

    const woodMat = mat(scene, `boatWood_${idx}`, '#92400E');
    const hullMat = mat(scene, `boatHull_${idx}`, bs.hullHex);
    const trimMat = mat(scene, `boatTrim_${idx}`, bs.trimHex);
    const sailMat = mat(scene, `boatSail_${idx}`, bs.sailHex);

    const hull = MeshBuilder.CreateBox(`bHull_${idx}`, { width: 1.85, height: 0.72, depth: 5.2 }, scene);
    hull.position.y = 0.28;
    hull.material = hullMat;
    hull.parent = boat;
    shadow.addShadowCaster(hull);

    const gunwale = MeshBuilder.CreateBox(`bGun_${idx}`, { width: 1.96, height: 0.16, depth: 5.3 }, scene);
    gunwale.position.y = 0.66;
    gunwale.material = trimMat;
    gunwale.parent = boat;

    const deck = MeshBuilder.CreateBox(`bDeck_${idx}`, { width: 1.55, height: 0.1, depth: 4.5 }, scene);
    deck.position.y = 0.34;
    deck.material = woodMat;
    deck.parent = boat;

    // Haluan runcing depan & buritan belakang
    const bow = MeshBuilder.CreateCylinder(
      `bBow_${idx}`,
      { diameterTop: 0.25, diameterBottom: 1.85, height: 1.8, tessellation: 4 },
      scene,
    );
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.position = new Vector3(0, 0.36, 3.25);
    bow.material = hullMat;
    bow.parent = boat;

    // Cadik kiri-kanan khas perahu nelayan Nusantara
    [-1.8, 1.8].forEach((cx, ci) => {
      const floatBeam = MeshBuilder.CreateCylinder(
        `bCadik_${idx}_${ci}`,
        { diameter: 0.2, height: 4.2, tessellation: 6 },
        scene,
      );
      floatBeam.rotation.x = Math.PI / 2;
      floatBeam.position = new Vector3(cx, 0.05, 0);
      floatBeam.material = woodMat;
      floatBeam.parent = boat;

      [-1.1, 1.1].forEach((bz, bi) => {
        const arm = MeshBuilder.CreateBox(`bArm_${idx}_${ci}_${bi}`, { width: 1.8, height: 0.09, depth: 0.12 }, scene);
        arm.position = new Vector3(cx * 0.5, 0.42, bz);
        arm.material = woodMat;
        arm.parent = boat;
      });
    });

    // Tiang & Layar Segitiga + Lentera Hangat
    const mast = MeshBuilder.CreateCylinder(`bMast_${idx}`, { diameter: 0.14, height: 4.2, tessellation: 6 }, scene);
    mast.position = new Vector3(0, 2.35, 0.6);
    mast.material = woodMat;
    mast.parent = boat;

    const sail = MeshBuilder.CreateBox(`bSail_${idx}`, { width: 0.08, height: 2.8, depth: 2.4 }, scene);
    sail.position = new Vector3(0, 2.75, -0.35);
    sail.rotation.x = -0.15;
    sail.material = sailMat;
    sail.parent = boat;
    shadow.addShadowCaster(sail);

    const lantern = MeshBuilder.CreateSphere(`bLan_${idx}`, { diameter: 0.32, segments: 6 }, scene);
    lantern.position = new Vector3(0, 1.75, 2.2);
    lantern.material = mat(scene, `bLanM_${idx}`, '#FEF08A', '#FACC15');
    lantern.parent = boat;

    // Nelayan duduk di bangku perahu
    const bench = MeshBuilder.CreateBox(`bBench_${idx}`, { width: 1.5, height: 0.24, depth: 0.55 }, scene);
    bench.position = new Vector3(0, 0.46, -1.1);
    bench.material = woodMat;
    bench.parent = boat;

    const isEng = islandSlug === 'english-island';
    const fisher = buildAvatarRig(
      scene,
      `fisher_${islandSlug}_${idx}`,
      {
        gender: 'male',
        hairStyle: 'short',
        hairColor: '#1E293B',
        shirtColor: bs.trimHex === '#F8FAFC' ? '#0284C7' : bs.trimHex,
        pantsColor: '#1E293B',
        skinColor: '#D49A6A',
        accessory: 'explorer_hat',
        characterName: isEng ? `Fisher ${idx + 1}` : `Nelayan ${idx + 1}`,
      },
      isEng ? 'Fisherman' : 'Nelayan',
    );
    fisher.root.parent = boat;
    fisher.root.position = new Vector3(0, 0.34, -1.15);
    fisher.namePlane.position.y = 2.4;
    fisher.bodyGroup.position.set(0, -0.2, 0);
    fisher.leftLegPivot.rotation.x = -1.25;
    fisher.rightLegPivot.rotation.x = -1.25;
    fisher.leftArmPivot.rotation.x = -0.65;
    fisher.rightArmPivot.rotation.x = -0.65;

    const wakeMat = mat(scene, `bWakeM_${idx}`, '#E0F2FE', '#BAE6FD', 0.65);
    const wake = MeshBuilder.CreateCylinder(
      `bWake_${idx}`,
      { diameterTop: 2.3, diameterBottom: 0.55, height: 0.05, tessellation: 8 },
      scene,
    );
    wake.position = new Vector3(0, 0.02, -3.7);
    wake.rotation.x = Math.PI / 2;
    wake.scaling = new Vector3(1.15, 0.2, 2.2);
    wake.material = wakeMat;
    wake.parent = boat;

    customAnimators.push((_dt, timeAcc) => {
      const pulse = 0.88 + Math.sin(timeAcc * 3.4 + bs.phase) * 0.14;
      wake.scaling.set(1.15 * pulse, 0.2, 2.2 * pulse);
      sail.rotation.y = Math.sin(timeAcc * 1.9 + bs.phase) * 0.14;
    });

    movingActors.push({
      node: boat,
      centerX: 0,
      centerZ: 0,
      radiusX: bs.radius,
      radiusZ: bs.radius,
      angularSpeed: bs.speed,
      phase: bs.phase,
      polylinePath: makeCoastalLoop(bs.radius, bs.speed, bs.phase),
      baseY: -0.78,
      bobAmp: 0.13,
      bobSpeed: 1.85,
      rollAmp: 0.045,
    });
  });

  // 4. 2 Perahu Layar Wisata Berlayar Dekat Pantai Laguna (Terlihat Jelas dari Pantai & Dermaga)
  const lagoonBoats = [
    { phase: 1.15, radius: islandRadius + 15.8, speed: 0.095, hullHex: '#0284C7', sailHex: '#FACC15' },
    { phase: 4.1, radius: islandRadius + 18.8, speed: -0.082, hullHex: '#EA580C', sailHex: '#FFFFFF' },
  ];
  lagoonBoats.forEach((lb, idx) => {
    const sBoat = new TransformNode(`lagoonBoat_${islandSlug}_${idx}`, scene);
    const lHullMat = mat(scene, `lbHullM_${idx}`, lb.hullHex);
    const lDeckMat = mat(scene, `lbDeckM_${idx}`, '#FEF3C7');
    const lSailMat = mat(scene, `lbSailM_${idx}`, lb.sailHex);

    const hull = MeshBuilder.CreateBox(`lbHull_${idx}`, { width: 1.45, height: 0.52, depth: 3.9 }, scene);
    hull.position.y = 0.22;
    hull.material = lHullMat;
    hull.parent = sBoat;
    shadow.addShadowCaster(hull);

    const bow = MeshBuilder.CreateCylinder(
      `lbBow_${idx}`,
      { diameterTop: 0.18, diameterBottom: 1.45, height: 1.35, tessellation: 4 },
      scene,
    );
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.position = new Vector3(0, 0.26, 2.55);
    bow.material = lHullMat;
    bow.parent = sBoat;

    const deck = MeshBuilder.CreateBox(`lbDeck_${idx}`, { width: 1.2, height: 0.08, depth: 3.3 }, scene);
    deck.position.y = 0.49;
    deck.material = lDeckMat;
    deck.parent = sBoat;

    const mast = MeshBuilder.CreateCylinder(`lbMast_${idx}`, { diameter: 0.12, height: 3.6, tessellation: 6 }, scene);
    mast.position = new Vector3(0, 2.25, 0.25);
    mast.material = mat(scene, `lbMastM_${idx}`, '#78350F');
    mast.parent = sBoat;

    const mainSail = MeshBuilder.CreateCylinder(
      `lbSail_${idx}`,
      { diameterTop: 0.1, diameterBottom: 2.35, height: 2.9, tessellation: 3 },
      scene,
    );
    mainSail.position = new Vector3(0, 2.4, -0.55);
    mainSail.rotation.y = Math.PI / 2;
    mainSail.material = lSailMat;
    mainSail.parent = sBoat;

    const pennant = MeshBuilder.CreateBox(`lbPen_${idx}`, { width: 0.06, height: 0.26, depth: 0.72 }, scene);
    pennant.position = new Vector3(0, 3.95, -0.15);
    pennant.material = mat(scene, `lbPenM_${idx}`, '#F43F5E', '#E11D48');
    pennant.parent = sBoat;

    const wake = MeshBuilder.CreateDisc(`lbWake_${idx}`, { radius: 0.95, tessellation: 12 }, scene);
    wake.rotation.x = Math.PI / 2;
    wake.position = new Vector3(0, 0.03, -2.55);
    wake.scaling = new Vector3(0.95, 1.85, 1);
    wake.material = mat(scene, `lbWakeM_${idx}`, '#F0F9FF', '#BAE6FD', 0.62);
    wake.parent = sBoat;

    customAnimators.push((_dt, timeAcc) => {
      const p = 0.85 + Math.sin(timeAcc * 3.8 + lb.phase) * 0.15;
      wake.scaling.set(0.95 * p, 1.85 * p, 1);
      pennant.rotation.y = Math.sin(timeAcc * 6.0 + lb.phase) * 0.28;
      mainSail.rotation.y = Math.PI / 2 + Math.sin(timeAcc * 1.7 + lb.phase) * 0.16;
    });

    movingActors.push({
      node: sBoat,
      centerX: 0,
      centerZ: 0,
      radiusX: lb.radius,
      radiusZ: lb.radius,
      angularSpeed: lb.speed,
      phase: lb.phase,
      polylinePath: makeCoastalLoop(lb.radius, lb.speed, lb.phase),
      baseY: -0.78,
      bobAmp: 0.11,
      bobSpeed: 2.1,
      rollAmp: 0.055,
    });
  });
}

function buildLighthouse(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  isEvening: boolean,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  isEng = false,
): TransformNode {
  const root = new TransformNode(`lighthouse_${islandSlug}`, scene);
  root.position = new Vector3(x, 0, z);
  const rootRotY = Math.atan2(-x, -z);
  root.rotation.y = rootRotY;

  const cosR = Math.cos(rootRotY);
  const sinR = Math.sin(rootRotY);
  const toWorld = (lx: number, lz: number): [number, number] => [
    x + lx * cosR + lz * sinR,
    z - lx * sinR + lz * cosR,
  ];

  const lhCol = getIslandVisualTheme(islandSlug).lighthouseColors;
  const stoneMat = mat(scene, `lhStone_${islandSlug}`, '#64748B');
  const rimStoneMat = mat(scene, `lhRim_${islandSlug}`, '#94A3B8');
  const redMat = mat(scene, `lhRed_${islandSlug}`, lhCol.stripe);
  const whiteMat = mat(scene, `lhWhite_${islandSlug}`, '#F8FAFC');
  const deckMat = mat(scene, `lhDeck_${islandSlug}`, '#1E293B');
  const stairMat = mat(scene, `lhStairM_${islandSlug}`, '#475569');
  const treadMat = mat(scene, `lhTreadM_${islandSlug}`, '#E2E8F0');
  const railMat = mat(scene, `lhRailM_${islandSlug}`, lhCol.rail);
  const glassMat = mat(scene, `lhGlass_${islandSlug}`, '#BAE6FD', '#38BDF8', 0.34);
  const lampMat = mat(scene, `lhLampM_${islandSlug}`, lhCol.beamTint, '#FACC15');
  const domeMat = mat(scene, `lhDomeM_${islandSlug}`, lhCol.dome);
  const winMat = mat(scene, `lhWinM_${islandSlug}`, lhCol.beamTint, '#F59E0B');

  // Coastal rocky reef plinth widened to frame the exterior spiral stairs
  const rockBase = MeshBuilder.CreateCylinder(
    `lhRock_${islandSlug}`,
    { diameterTop: 7.6, diameterBottom: 9.4, height: 1.1, tessellation: 14 },
    scene,
  );
  rockBase.position.y = 0.05;
  rockBase.material = stoneMat;
  rockBase.parent = root;
  rockBase.receiveShadows = true;
  shadow.addShadowCaster(rockBase);

  const deckPlinth = MeshBuilder.CreateCylinder(
    `lhPlinth_${islandSlug}`,
    { diameterTop: 6.6, diameterBottom: 7.2, height: 0.38, tessellation: 14 },
    scene,
  );
  deckPlinth.position.y = 0.52;
  deckPlinth.material = rimStoneMat;
  deckPlinth.parent = root;
  deckPlinth.receiveShadows = true;

  // Classic red & white striped tapered lighthouse shaft (5 architectural segments)
  const tiers = [
    { dBot: 3.6, dTop: 3.3, h: 2.75, y: 2.05, m: whiteMat },
    { dBot: 3.3, dTop: 3.0, h: 2.75, y: 4.8, m: redMat },
    { dBot: 3.0, dTop: 2.75, h: 2.75, y: 7.55, m: whiteMat },
    { dBot: 2.75, dTop: 2.5, h: 2.75, y: 10.3, m: redMat },
    { dBot: 2.5, dTop: 2.25, h: 2.75, y: 13.05, m: whiteMat },
  ];
  tiers.forEach((t, idx) => {
    const seg = MeshBuilder.CreateCylinder(
      `lhTier_${islandSlug}_${idx}`,
      { diameterBottom: t.dBot, diameterTop: t.dTop, height: t.h, tessellation: 16 },
      scene,
    );
    seg.position.y = t.y;
    seg.material = t.m;
    seg.parent = root;
    shadow.addShadowCaster(seg);
  });

  // Entrance door facing inland (+Z) beside the bottom of the staircase
  const doorFrame = MeshBuilder.CreateBox(`lhDoorF_${islandSlug}`, { width: 1.25, height: 1.95, depth: 0.45 }, scene);
  doorFrame.position = new Vector3(-0.9, 1.65, 1.54);
  doorFrame.rotation.y = -0.5;
  doorFrame.material = railMat;
  doorFrame.parent = root;

  const door = MeshBuilder.CreateBox(`lhDoor_${islandSlug}`, { width: 0.92, height: 1.72, depth: 0.5 }, scene);
  door.position = new Vector3(-0.92, 1.56, 1.56);
  door.rotation.y = -0.5;
  door.material = mat(scene, `lhDoorM_${islandSlug}`, '#7F1D1D');
  door.parent = root;

  [
    { y: 5.2, z: 1.6 },
    { y: 8.2, z: 1.44 },
    { y: 11.2, z: 1.28 },
  ].forEach((w, idx) => {
    const win = MeshBuilder.CreateBox(`lhWin_${islandSlug}_${idx}`, { width: 0.42, height: 0.68, depth: 0.24 }, scene);
    win.position = new Vector3(0, w.y, w.z);
    win.material = winMat;
    win.parent = root;
  });

  // Cross-shaped central shaft collider approximates the round tower (max diagonal+margin = 2.20m)
  // leaving the entire 360-degree r=3.05m spiral stair ring (inner edge 2.39m) completely unobstructed!
  platforms.push(
    {
      id: `lighthouse_core_x_${islandSlug}`,
      minX: x - 1.62,
      maxX: x + 1.62,
      minZ: z - 0.72,
      maxZ: z + 0.72,
      minY: 0,
      topY: 16.9,
    },
    {
      id: `lighthouse_core_z_${islandSlug}`,
      minX: x - 0.72,
      maxX: x + 0.72,
      minZ: z - 1.62,
      maxZ: z + 1.62,
      minY: 0,
      topY: 16.9,
    },
  );

  // Walkable Exterior Spiral Staircase (56 gentle overlapping steps from ground up to Gallery Balcony y=14.48)
  const stepCount = 56;
  const stairRadius = 3.05;
  const totalHeight = 14.35;
  const totalTurns = 2.0 * Math.PI * 2;
  for (let s = 0; s < stepCount; s++) {
    const frac = (s + 1) / stepCount;
    const stepTopY = frac * totalHeight;
    const ang = (s / (stepCount - 1)) * totalTurns; // s=0 starts at local (0, +stairRadius) facing inland!
    const lx = Math.sin(ang) * stairRadius;
    const lz = Math.cos(ang) * stairRadius;

    const tread = MeshBuilder.CreateBox(
      `lhStairStep_${islandSlug}_${s}`,
      { width: 1.32, height: 0.16, depth: 0.96 },
      scene,
    );
    tread.position = new Vector3(lx, stepTopY - 0.08, lz);
    tread.rotation.y = ang + Math.PI / 2;
    tread.material = s % 2 === 0 ? stairMat : treadMat;
    tread.parent = root;
    tread.receiveShadows = true;
    shadow.addShadowCaster(tread);

    // Support bracket & outer safety post every step
    const bracket = MeshBuilder.CreateBox(
      `lhStairBrk_${islandSlug}_${s}`,
      { width: 1.25, height: 0.14, depth: 0.16 },
      scene,
    );
    bracket.position = new Vector3(Math.sin(ang) * (stairRadius - 0.55), stepTopY - 0.18, Math.cos(ang) * (stairRadius - 0.55));
    bracket.rotation.y = ang + Math.PI / 2;
    bracket.material = deckMat;
    bracket.parent = root;

    const postX = Math.sin(ang) * (stairRadius + 0.62);
    const postZ = Math.cos(ang) * (stairRadius + 0.62);
    const railPost = MeshBuilder.CreateCylinder(
      `lhStairPost_${islandSlug}_${s}`,
      { diameter: 0.07, height: 0.82, tessellation: 6 },
      scene,
    );
    railPost.position = new Vector3(postX, stepTopY + 0.38, postZ);
    railPost.material = railMat;
    railPost.parent = root;

    const [wx, wz] = toWorld(lx, lz);
    platforms.push({
      id: `lh_stair_${islandSlug}_${s}`,
      minX: wx - 0.86,
      maxX: wx + 0.86,
      minZ: wz - 0.86,
      maxZ: wz + 0.86,
      minY: Math.max(0, stepTopY - 0.34),
      topY: stepTopY,
      walkableOnly: true,
      requiresStation: 'lighthouse',
    });
  }

  // Ground entry pad leading cleanly onto step 0 (local z = 3.88)
  const entryPad = MeshBuilder.CreateBox(`lhEntryPad_${islandSlug}`, { width: 1.75, height: 0.22, depth: 1.3 }, scene);
  entryPad.position = new Vector3(0, 0.11, 3.88);
  entryPad.material = rimStoneMat;
  entryPad.parent = root;
  const [epWx, epWz] = toWorld(0, 3.88);
  platforms.push({
    id: `lh_entry_pad_${islandSlug}`,
    minX: epWx - 0.95,
    maxX: epWx + 0.95,
    minZ: epWz - 0.95,
    maxZ: epWz + 0.95,
    minY: 0,
    topY: 0.22,
    walkableOnly: true,
  });

  // Visible Stair Safety Gate Bar (disappears automatically once Lighthouse Quiz is answered!)
  const gateBar = MeshBuilder.CreateBox(`lhGate_${islandSlug}`, { width: 1.55, height: 0.95, depth: 0.18 }, scene);
  gateBar.position = new Vector3(0.25, 0.72, 3.32);
  gateBar.rotation.y = 0.18;
  gateBar.material = redMat;
  gateBar.parent = root;
  const [gateWx, gateWz] = toWorld(0.25, 3.32);
  platforms.push({
    id: `lh_gate_lock_${islandSlug}`,
    minX: gateWx - 0.85,
    maxX: gateWx + 0.85,
    minZ: gateWz - 0.85,
    maxZ: gateWz + 0.85,
    minY: 0,
    topY: 2.0,
    lockUntilStation: 'lighthouse',
  });

  // Wider Walkable Gallery Balcony Deck (diameter 7.4m, y = 14.35..14.52) + 360° Guardrail
  const gallery = MeshBuilder.CreateCylinder(
    `lhGallery_${islandSlug}`,
    { diameter: 7.4, height: 0.34, tessellation: 24 },
    scene,
  );
  gallery.position.y = 14.35;
  gallery.material = deckMat;
  gallery.parent = root;
  gallery.receiveShadows = true;
  shadow.addShadowCaster(gallery);

  const railRing = MeshBuilder.CreateTorus(
    `lhRail_${islandSlug}`,
    { diameter: 7.05, thickness: 0.1, tessellation: 24 },
    scene,
  );
  railRing.position.y = 15.22;
  railRing.material = railMat;
  railRing.parent = root;

  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const post = MeshBuilder.CreateCylinder(
      `lhRPost_${islandSlug}_${i}`,
      { diameter: 0.08, height: 0.84, tessellation: 6 },
      scene,
    );
    post.position = new Vector3(Math.cos(a) * 3.5, 14.84, Math.sin(a) * 3.5);
    post.material = railMat;
    post.parent = root;
  }

  // Walkable balcony deck ring colliders (overlapping pads around central lantern core)
  const balcPads: [number, number, number, number][] = [
    [0, 2.55, 6.8, 2.25],
    [0, -2.55, 6.8, 2.25],
    [-2.55, 0, 2.25, 6.8],
    [2.55, 0, 2.25, 6.8],
  ];
  balcPads.forEach(([bx, bz, bw, bd], bi) => {
    const [bwx, bwz] = toWorld(bx, bz);
    platforms.push({
      id: `lh_balc_${islandSlug}_${bi}`,
      minX: bwx - Math.max(bw, bd) * 0.5,
      maxX: bwx + Math.max(bw, bd) * 0.5,
      minZ: bwz - Math.max(bw, bd) * 0.5,
      maxZ: bwz + Math.max(bw, bd) * 0.5,
      minY: 14.08,
      topY: 14.52,
      walkableOnly: true,
      requiresStation: 'lighthouse',
    });
  });

  // Glass Lantern Room & Glowing Core Lamp
  const lanternGlass = MeshBuilder.CreateCylinder(
    `lhGlassCyl_${islandSlug}`,
    { diameter: 2.15, height: 1.85, tessellation: 16 },
    scene,
  );
  lanternGlass.position.y = 15.42;
  lanternGlass.material = glassMat;
  lanternGlass.parent = root;

  const lampCore = MeshBuilder.CreateSphere(
    `lhLampCore_${islandSlug}`,
    { diameter: 1.05, segments: 12 },
    scene,
  );
  lampCore.position.y = 15.42;
  lampCore.material = lampMat;
  lampCore.parent = root;

  // Dome roof & gold spire
  const dome = MeshBuilder.CreateCylinder(
    `lhDome_${islandSlug}`,
    { diameterTop: 0.14, diameterBottom: 2.7, height: 1.55, tessellation: 16 },
    scene,
  );
  dome.position.y = 17.05;
  dome.material = domeMat;
  dome.parent = root;
  shadow.addShadowCaster(dome);

  const spire = MeshBuilder.CreateSphere(`lhSpire_${islandSlug}`, { diameter: 0.42, segments: 10 }, scene);
  spire.position.y = 17.95;
  spire.material = mat(scene, `lhSpireM_${islandSlug}`, '#FACC15', '#EAB308');
  spire.parent = root;

  // Rotating Sweeping Lighthouse Light Beams (visible day & evening)
  const beamPivot = new TransformNode(`lhBeamPivot_${islandSlug}`, scene);
  beamPivot.position = new Vector3(0, 15.42, 0);
  beamPivot.parent = root;

  const beamOuterMat = mat(
    scene,
    `lhBeamOutM_${islandSlug}`,
    lhCol.beamTint,
    lhCol.beamTint,
    isEvening ? 0.34 : 0.22,
  );
  beamOuterMat.disableLighting = true;
  beamOuterMat.backFaceCulling = false;

  const beamInnerMat = mat(
    scene,
    `lhBeamInM_${islandSlug}`,
    '#FFFFFF',
    lhCol.beamTint,
    isEvening ? 0.48 : 0.32,
  );
  beamInnerMat.disableLighting = true;
  beamInnerMat.backFaceCulling = false;

  for (const dirSign of [1, -1]) {
    const outerCone = MeshBuilder.CreateCylinder(
      `lhBeamOut_${islandSlug}_${dirSign}`,
      { diameterTop: 15.5, diameterBottom: 0.45, height: 96, tessellation: 18 },
      scene,
    );
    outerCone.position = new Vector3(0, -5.2, dirSign * 48);
    outerCone.rotation.x = dirSign * (Math.PI / 2 + 0.085);
    outerCone.material = beamOuterMat;
    outerCone.isPickable = false;
    outerCone.parent = beamPivot;

    const innerCone = MeshBuilder.CreateCylinder(
      `lhBeamIn_${islandSlug}_${dirSign}`,
      { diameterTop: 6.2, diameterBottom: 0.24, height: 84, tessellation: 14 },
      scene,
    );
    innerCone.position = new Vector3(0, -4.5, dirSign * 42);
    innerCone.rotation.x = dirSign * (Math.PI / 2 + 0.085);
    innerCone.material = beamInnerMat;
    innerCone.isPickable = false;
    innerCone.parent = beamPivot;
  }

  // Local warm lantern PointLight to cast long golden glow across the island & waves
  const beaconLight = new PointLight(`lhPointL_${islandSlug}`, new Vector3(x, 15.6, z), scene);
  beaconLight.diffuse = Color3.FromHexString(lhCol.beamTint);
  beaconLight.specular = Color3.FromHexString('#FDE047');
  beaconLight.range = 98;
  beaconLight.intensity = isEvening ? 1.35 : 0.6;

  const sign = makeSignPlane(
    scene,
    `lhSign_${islandSlug}`,
    isEng ? 'LIGHTHOUSE · QUIZ TO CLIMB' : 'MERCUSUAR · KUIS SEBELUM NAIK',
    lhCol.dome,
    '#FEF08A',
    4.3,
    0.82,
  );
  sign.position = new Vector3(-0.7, 3.55, 2.25);
  sign.rotation.y = -0.35;
  sign.parent = root;

  // Reward Coin waiting on the seaward side of the top balcony!
  const [topCoinX, topCoinZ] = toWorld(0, -2.55);
  hotspots.push(
    buildCoinPickup(
      scene,
      `coin_${islandSlug}_lighthouse_top`,
      `coin_${islandSlug}_lighthouse_top`,
      topCoinX,
      15.4,
      topCoinZ,
      animatedMeshes,
      isEng,
    ),
  );

  // Entrance Quiz Hotspot right in front of the stairs
  const [entryHotX, entryHotZ] = toWorld(0, 4.35);
  hotspots.push({
    id: `lighthouse_${islandSlug}`,
    kind: 'lighthouse',
    label: isEng ? 'Coastal Lighthouse · Stairs & Quiz' : 'Mercusuar Pantai · Tangga & Kuis',
    sublabel: isEng
      ? 'Answer a lighthouse question to unlock the spiral stairs & climb to the top!'
      : 'Jawab soal mercusuar terlebih dahulu untuk membuka tangga naik ke puncak!',
    position: new Vector3(entryHotX, 0, entryHotZ),
    radius: 3.6,
    autoOpenOnEnter: true,
    mesh: root,
  });

  customAnimators.push((dt, timeAcc) => {
    beamPivot.rotation.y += dt * 0.92;
    const pulse = 0.8 + 0.25 * Math.sin(timeAcc * 3.1);
    lampMat.emissiveColor = new Color3(0.98 * pulse, 0.82 * pulse, 0.12 * pulse);
    beaconLight.intensity = (isEvening ? 1.3 : 0.56) * pulse;
  });

  return root;
}

function buildFlyingBirds(
  scene: Scene,
  islandSlug: string,
  lighthousePos: [number, number],
  islandRadius: number,
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
) {
  const birdSpecs = [
    // 5 coastal seagulls circling wider around the coastline & lighthouse
    { cx: lighthousePos[0] * 0.55, cz: lighthousePos[1] * 0.55, rx: 40, rz: 32, y: 19.5, spd: 0.24, ph: 0.2, bodyHex: '#F8FAFC', tipHex: '#64748B', scale: 1.05, flap: 7.4 },
    { cx: lighthousePos[0] * 0.72, cz: lighthousePos[1] * 0.72, rx: 28, rz: 24, y: 21.5, spd: -0.3, ph: 1.6, bodyHex: '#FFFFFF', tipHex: '#475569', scale: 0.95, flap: 8.1 },
    { cx: 0, cz: 0, rx: islandRadius - 12, rz: islandRadius - 18, y: 18.0, spd: 0.16, ph: 2.5, bodyHex: '#F8FAFC', tipHex: '#94A3B8', scale: 1.0, flap: 6.9 },
    { cx: 0, cz: 0, rx: islandRadius - 20, rz: islandRadius - 12, y: 20.2, spd: -0.18, ph: 4.1, bodyHex: '#F1F5F9', tipHex: '#64748B', scale: 1.1, flap: 6.5 },
    { cx: -lighthousePos[0] * 0.45, cz: -lighthousePos[1] * 0.45, rx: 38, rz: 34, y: 17.2, spd: 0.26, ph: 5.0, bodyHex: '#FFFFFF', tipHex: '#64748B', scale: 0.98, flap: 7.8 },
    // 3 colorful tropical birds gliding over the central fountain & town plaza
    { cx: 0, cz: 0, rx: 36, rz: 28, y: 14.2, spd: 0.36, ph: 0.9, bodyHex: '#38BDF8', tipHex: '#0284C7', scale: 0.85, flap: 9.2 },
    { cx: 6, cz: -6, rx: 29, rz: 34, y: 15.2, spd: -0.34, ph: 3.2, bodyHex: '#FACC15', tipHex: '#EA580C', scale: 0.82, flap: 9.6 },
    { cx: -8, cz: 7, rx: 32, rz: 26, y: 13.0, spd: 0.4, ph: 4.8, bodyHex: '#FB7185', tipHex: '#BE123C', scale: 0.8, flap: 10.0 },
  ];

  birdSpecs.forEach((b, idx) => {
    const birdRoot = new TransformNode(`bird_${islandSlug}_${idx}`, scene);
    const bodyMat = mat(scene, `birdBodyM_${islandSlug}_${idx}`, b.bodyHex);
    const tipMat = mat(scene, `birdTipM_${islandSlug}_${idx}`, b.tipHex);
    const beakMat = mat(scene, `birdBeakM_${islandSlug}_${idx}`, '#F97316');

    const torso = MeshBuilder.CreateSphere(`birdTorso_${idx}`, { diameter: 0.42 * b.scale, segments: 6 }, scene);
    torso.scaling = new Vector3(0.85, 0.72, 2.2);
    torso.material = bodyMat;
    torso.parent = birdRoot;
    shadow.addShadowCaster(torso);

    const head = MeshBuilder.CreateSphere(`birdHead_${idx}`, { diameter: 0.28 * b.scale, segments: 6 }, scene);
    head.position = new Vector3(0, 0.1 * b.scale, 0.46 * b.scale);
    head.material = bodyMat;
    head.parent = birdRoot;

    const beak = MeshBuilder.CreateCylinder(
      `birdBeak_${idx}`,
      { diameterTop: 0.02, diameterBottom: 0.11 * b.scale, height: 0.24 * b.scale, tessellation: 4 },
      scene,
    );
    beak.rotation.x = Math.PI / 2;
    beak.position = new Vector3(0, 0.08 * b.scale, 0.68 * b.scale);
    beak.material = beakMat;
    beak.parent = birdRoot;

    const tail = MeshBuilder.CreateBox(
      `birdTail_${idx}`,
      { width: 0.34 * b.scale, height: 0.05 * b.scale, depth: 0.38 * b.scale },
      scene,
    );
    tail.position = new Vector3(0, 0.04 * b.scale, -0.58 * b.scale);
    tail.rotation.x = 0.18;
    tail.material = tipMat;
    tail.parent = birdRoot;

    const makeWing = (side: -1 | 1) => {
      const pivot = new TransformNode(`birdWingP_${idx}_${side}`, scene);
      pivot.position = new Vector3(side * 0.14 * b.scale, 0.06 * b.scale, 0.05 * b.scale);
      pivot.parent = birdRoot;

      const inner = MeshBuilder.CreateBox(
        `birdWingIn_${idx}_${side}`,
        { width: 0.56 * b.scale, height: 0.045 * b.scale, depth: 0.34 * b.scale },
        scene,
      );
      inner.position = new Vector3(side * 0.28 * b.scale, 0, 0);
      inner.material = bodyMat;
      inner.parent = pivot;

      const outer = MeshBuilder.CreateBox(
        `birdWingOut_${idx}_${side}`,
        { width: 0.48 * b.scale, height: 0.038 * b.scale, depth: 0.24 * b.scale },
        scene,
      );
      outer.position = new Vector3(side * 0.74 * b.scale, -0.03 * b.scale, -0.05 * b.scale);
      outer.rotation.y = -side * 0.24;
      outer.material = tipMat;
      outer.parent = pivot;
      return pivot;
    };

    const leftWing = makeWing(-1);
    const rightWing = makeWing(1);

    customAnimators.push((_dt, timeAcc) => {
      const ang = b.ph + timeAcc * b.spd;
      const x = b.cx + Math.cos(ang) * b.rx;
      const z = b.cz + Math.sin(ang) * b.rz;
      const vx = -Math.sin(ang) * b.rx * b.spd;
      const vz = Math.cos(ang) * b.rz * b.spd;

      birdRoot.position.x = x;
      birdRoot.position.z = z;
      birdRoot.position.y = b.y + Math.sin(timeAcc * 1.15 + b.ph * 2) * 1.25;
      birdRoot.rotation.y = Math.atan2(vx, vz);
      birdRoot.rotation.z = -Math.sign(b.spd) * 0.2 + Math.sin(timeAcc * 1.2 + b.ph) * 0.07;

      // Natural wingbeat interspersed with brief soaring glides
      const soarEnv = 0.45 + 0.55 * Math.max(0, Math.sin(timeAcc * 0.9 + b.ph));
      const flap = Math.sin(timeAcc * b.flap + b.ph * 2.3) * (0.22 + 0.48 * soarEnv);
      leftWing.rotation.z = -flap;
      rightWing.rotation.z = flap;
    });
  });
}

function buildDragonBoats(
  scene: Scene,
  islandSlug: string,
  islandRadius: number,
  fishingPos: [number, number],
  boatRacePos: [number, number],
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  islandShape: IslandShape = 'circle',
) {
  // Compute widest clear coastal shoreline arc avoiding both Fishing Pier and Boat Race Dock
  const normAng = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const a1 = normAng(Math.atan2(fishingPos[1], fishingPos[0]));
  const a2 = normAng(Math.atan2(boatRacePos[1], boatRacePos[0]));
  const [lowA, highA] = a1 < a2 ? [a1, a2] : [a2, a1];
  const gapInside = highA - lowA;
  const gapOutside = Math.PI * 2 - gapInside;
  const arcStart = (gapInside >= gapOutside ? lowA : highA) + 0.34;
  const arcSpan = Math.max(1.5, (gapInside >= gapOutside ? gapInside : gapOutside) - 0.68);
  const midAng = arcStart + arcSpan * 0.5;
  const halfSpan = arcSpan * 0.48;

  const dbColors = getIslandVisualTheme(islandSlug).dragonBoats;
  const boatDefs = [
    { lane: 0, hullHex: dbColors[0].hull, trimHex: dbColors[0].trim, shirtHex: dbColors[0].shirt, speed: 0.145, phase: 0.25 },
    { lane: 1, hullHex: dbColors[1].hull, trimHex: dbColors[1].trim, shirtHex: dbColors[1].shirt, speed: -0.125, phase: 2.35 },
    { lane: 2, hullHex: dbColors[2].hull, trimHex: dbColors[2].trim, shirtHex: dbColors[2].shirt, speed: 0.115, phase: 4.3 },
  ];

  boatDefs.forEach((bd, idx) => {
    const db = new TransformNode(`dragonBoat_${islandSlug}_${idx}`, scene);
    const hullMat = mat(scene, `dbHullM_${islandSlug}_${idx}`, bd.hullHex);
    const goldMat = mat(scene, `dbGoldM_${islandSlug}_${idx}`, bd.trimHex, bd.trimHex);
    const woodMat = mat(scene, `dbWoodM_${islandSlug}_${idx}`, '#78350F');
    const drumMat = mat(scene, `dbDrumM_${islandSlug}_${idx}`, '#991B1B');
    const skinMat = mat(scene, `dbSkinM_${islandSlug}_${idx}`, '#D99B72');
    const shirtMat = mat(scene, `dbShirtM_${islandSlug}_${idx}`, bd.shirtHex);
    const pantsMat = mat(scene, `dbPantsM_${islandSlug}_${idx}`, '#0F172A');
    const paddleMat = mat(scene, `dbPadM_${islandSlug}_${idx}`, '#F59E0B');
    const splashMat = mat(scene, `dbSplM_${islandSlug}_${idx}`, '#F0F9FF', '#BAE6FD', 0.72);

    // Sleek narrow dragon boat hull & gunwales
    const hull = MeshBuilder.CreateBox(`dbHull_${idx}`, { width: 1.12, height: 0.46, depth: 8.2 }, scene);
    hull.position.y = 0.22;
    hull.material = hullMat;
    hull.parent = db;
    shadow.addShadowCaster(hull);

    const trim = MeshBuilder.CreateBox(`dbTrim_${idx}`, { width: 1.24, height: 0.12, depth: 8.3 }, scene);
    trim.position.y = 0.48;
    trim.material = goldMat;
    trim.parent = db;

    const bowTip = MeshBuilder.CreateCylinder(
      `dbBowT_${idx}`,
      { diameterTop: 0.15, diameterBottom: 1.15, height: 1.5, tessellation: 4 },
      scene,
    );
    bowTip.rotation.x = Math.PI / 2;
    bowTip.rotation.z = Math.PI / 4;
    bowTip.position = new Vector3(0, 0.28, 4.75);
    bowTip.material = hullMat;
    bowTip.parent = db;

    // Ornate Dragon Head Bow
    const neck = MeshBuilder.CreateBox(`dbDNeck_${idx}`, { width: 0.36, height: 0.95, depth: 0.42 }, scene);
    neck.position = new Vector3(0, 0.85, 4.95);
    neck.rotation.x = 0.35;
    neck.material = hullMat;
    neck.parent = db;

    const dragonHead = MeshBuilder.CreateBox(`dbDHead_${idx}`, { width: 0.56, height: 0.52, depth: 0.85 }, scene);
    dragonHead.position = new Vector3(0, 1.38, 5.25);
    dragonHead.material = goldMat;
    dragonHead.parent = db;

    const snout = MeshBuilder.CreateBox(`dbDSnout_${idx}`, { width: 0.42, height: 0.28, depth: 0.52 }, scene);
    snout.position = new Vector3(0, 1.28, 5.82);
    snout.material = hullMat;
    snout.parent = db;

    [-0.18, 0.18].forEach((hx, hi) => {
      const horn = MeshBuilder.CreateCylinder(
        `dbDHorn_${idx}_${hi}`,
        { diameterTop: 0.02, diameterBottom: 0.1, height: 0.55, tessellation: 6 },
        scene,
      );
      horn.position = new Vector3(hx, 1.78, 5.05);
      horn.rotation.x = -0.4;
      horn.rotation.z = hx > 0 ? -0.25 : 0.25;
      horn.material = goldMat;
      horn.parent = db;
    });

    // Upturned Dragon Tail Stern + Wake
    const tail = MeshBuilder.CreateCylinder(
      `dbTail_${idx}`,
      { diameterTop: 0.12, diameterBottom: 0.45, height: 1.9, tessellation: 6 },
      scene,
    );
    tail.position = new Vector3(0, 1.0, -4.55);
    tail.rotation.x = -0.58;
    tail.material = goldMat;
    tail.parent = db;

    const wake = MeshBuilder.CreateDisc(`dbWake_${idx}`, { radius: 0.85, tessellation: 10 }, scene);
    wake.rotation.x = Math.PI / 2;
    wake.position = new Vector3(0, 0.04, -5.0);
    wake.scaling = new Vector3(0.85, 2.5, 1);
    wake.material = splashMat;
    wake.parent = db;

    // Bow Drummer + Red/Gold Drum
    const drum = MeshBuilder.CreateCylinder(
      `dbDrum_${idx}`,
      { diameter: 0.56, height: 0.52, tessellation: 10 },
      scene,
    );
    drum.position = new Vector3(0, 0.72, 2.65);
    drum.material = drumMat;
    drum.parent = db;

    const drummerTorso = new TransformNode(`dbDrummer_${idx}`, scene);
    drummerTorso.position = new Vector3(0, 0.65, 3.35);
    drummerTorso.parent = db;
    const drBody = MeshBuilder.CreateBox(`dbDrB_${idx}`, { width: 0.36, height: 0.48, depth: 0.24 }, scene);
    drBody.position.y = 0.24;
    drBody.material = shirtMat;
    drBody.parent = drummerTorso;
    const drHead = MeshBuilder.CreateSphere(`dbDrH_${idx}`, { diameter: 0.28, segments: 6 }, scene);
    drHead.position.y = 0.62;
    drHead.material = skinMat;
    drHead.parent = drummerTorso;
    const drumArmL = new TransformNode(`dbDrArmL_${idx}`, scene);
    drumArmL.position = new Vector3(-0.22, 0.42, -0.06);
    drumArmL.parent = drummerTorso;
    const drStickL = MeshBuilder.CreateBox(`dbDrStL_${idx}`, { width: 0.09, height: 0.09, depth: 0.48 }, scene);
    drStickL.position = new Vector3(0, -0.05, -0.22);
    drStickL.material = woodMat;
    drStickL.parent = drumArmL;

    // Steersperson at Stern
    const steerBody = MeshBuilder.CreateBox(`dbStB_${idx}`, { width: 0.36, height: 0.55, depth: 0.24 }, scene);
    steerBody.position = new Vector3(0, 0.82, -3.55);
    steerBody.material = shirtMat;
    steerBody.parent = db;
    const steerHead = MeshBuilder.CreateSphere(`dbStH_${idx}`, { diameter: 0.28, segments: 6 }, scene);
    steerHead.position = new Vector3(0, 1.24, -3.55);
    steerHead.material = skinMat;
    steerHead.parent = db;
    const steerOar = MeshBuilder.CreateBox(`dbStOar_${idx}`, { width: 0.08, height: 0.08, depth: 2.8 }, scene);
    steerOar.position = new Vector3(0.32, 0.48, -4.45);
    steerOar.rotation.x = 0.35;
    steerOar.material = paddleMat;
    steerOar.parent = db;

    // 6 Synchronized Paddlers (3 rows x left/right) with Animated Dipping Paddles & Water Splashes
    interface CrewAnimator {
      torso: TransformNode;
      armPivot: TransformNode;
      splash: Mesh;
      side: -1 | 1;
      rowOffset: number;
    }
    const crew: CrewAnimator[] = [];
    const rowZ = [1.35, -0.15, -1.65];
    rowZ.forEach((rz, ri) => {
      const bench = MeshBuilder.CreateBox(`dbBench_${idx}_${ri}`, { width: 0.96, height: 0.08, depth: 0.32 }, scene);
      bench.position = new Vector3(0, 0.46, rz);
      bench.material = woodMat;
      bench.parent = db;

      ([-1, 1] as (-1 | 1)[]).forEach((side) => {
        const seat = new TransformNode(`dbSeat_${idx}_${ri}_${side}`, scene);
        seat.position = new Vector3(side * 0.3, 0.5, rz);
        seat.parent = db;

        const legs = MeshBuilder.CreateBox(`dbLegs_${idx}_${ri}_${side}`, { width: 0.24, height: 0.16, depth: 0.32 }, scene);
        legs.position = new Vector3(0, 0.06, 0.14);
        legs.material = pantsMat;
        legs.parent = seat;

        const torso = new TransformNode(`dbTorso_${idx}_${ri}_${side}`, scene);
        torso.position = new Vector3(0, 0.1, 0);
        torso.parent = seat;

        const chest = MeshBuilder.CreateBox(`dbChest_${idx}_${ri}_${side}`, { width: 0.3, height: 0.44, depth: 0.2 }, scene);
        chest.position.y = 0.22;
        chest.material = shirtMat;
        chest.parent = torso;

        const head = MeshBuilder.CreateSphere(`dbHead_${idx}_${ri}_${side}`, { diameter: 0.25, segments: 6 }, scene);
        head.position.y = 0.56;
        head.material = skinMat;
        head.parent = torso;

        const headband = MeshBuilder.CreateCylinder(
          `dbBand_${idx}_${ri}_${side}`,
          { diameter: 0.265, height: 0.07, tessellation: 8 },
          scene,
        );
        headband.position.y = 0.6;
        headband.material = goldMat;
        headband.parent = torso;

        const armPivot = new TransformNode(`dbArmP_${idx}_${ri}_${side}`, scene);
        armPivot.position = new Vector3(side * 0.2, 0.36, 0.06);
        armPivot.parent = torso;

        const arm = MeshBuilder.CreateBox(`dbArm_${idx}_${ri}_${side}`, { width: 0.1, height: 0.1, depth: 0.44 }, scene);
        arm.position = new Vector3(side * 0.08, -0.08, 0.18);
        arm.material = skinMat;
        arm.parent = armPivot;

        const shaft = MeshBuilder.CreateCylinder(
          `dbPadShaft_${idx}_${ri}_${side}`,
          { diameter: 0.055, height: 1.45, tessellation: 6 },
          scene,
        );
        shaft.position = new Vector3(side * 0.22, -0.45, 0.24);
        shaft.rotation.z = side * 0.18;
        shaft.material = woodMat;
        shaft.parent = armPivot;

        const blade = MeshBuilder.CreateBox(`dbPadBlade_${idx}_${ri}_${side}`, { width: 0.05, height: 0.46, depth: 0.2 }, scene);
        blade.position = new Vector3(side * 0.34, -1.08, 0.24);
        blade.rotation.z = side * 0.18;
        blade.material = paddleMat;
        blade.parent = armPivot;

        const splash = MeshBuilder.CreateDisc(`dbSpl_${idx}_${ri}_${side}`, { radius: 0.34, tessellation: 8 }, scene);
        splash.rotation.x = Math.PI / 2;
        splash.position = new Vector3(side * 0.92, 0.05, rz + 0.1);
        splash.material = splashMat;
        splash.parent = db;

        crew.push({ torso, armPivot, splash, side, rowOffset: ri * 0.24 });
      });
    });

    // Keep all 3 dragon boats strictly over ocean water outside the beach sand
    const beachRadius = islandRadius * 1.12;
    const baseR = beachRadius + 7.2 + bd.lane * 2.8;
    const radSwing = 1.6;

    const updateBoatPose = (timeAcc: number) => {
      const t = bd.phase + timeAcc * bd.speed;
      const theta = midAng + halfSpan * Math.cos(t);
      const rad = getShapeRadiusAtAngle(islandShape, baseR, theta) + radSwing * Math.sin(t);
      const dTheta = -halfSpan * bd.speed * Math.sin(t);
      const eps = (dTheta >= 0 ? 1 : -1) * 0.012;
      const nextTheta = theta + eps;
      const nextRad = getShapeRadiusAtAngle(islandShape, baseR, nextTheta) + radSwing * Math.sin(t);

      const wx = Math.cos(theta) * rad;
      const wz = Math.sin(theta) * rad;
      const vx = Math.cos(nextTheta) * nextRad - wx;
      const vz = Math.sin(nextTheta) * nextRad - wz;

      db.position.set(
        wx,
        -0.78 + Math.sin(timeAcc * 2.2 + bd.phase) * 0.09,
        wz,
      );
      db.rotation.y = Math.atan2(vx, vz);
      db.rotation.z = Math.sin(timeAcc * 1.6 + bd.phase) * 0.035;
    };
    updateBoatPose(0);

    customAnimators.push((_dt, timeAcc) => {
      updateBoatPose(timeAcc);

      const wakePulse = 0.88 + Math.sin(timeAcc * 4.5 + bd.phase) * 0.16;
      wake.scaling.set(0.85 * wakePulse, 2.5 * wakePulse, 1);

      // Drummer beats steady rhythm
      drumArmL.rotation.x = -0.35 + Math.sin(timeAcc * 6.8 + bd.lane) * 0.42;

      // Synchronized rowing stroke & paddle splashes
      for (const c of crew) {
        const stroke = Math.sin(timeAcc * 4.8 + bd.lane * 1.1 + c.rowOffset);
        c.torso.rotation.x = 0.18 + stroke * 0.22;
        c.armPivot.rotation.x = -0.35 + stroke * 0.62;
        const dip = Math.max(0.2, 0.65 - stroke * 0.55);
        c.splash.scaling.set(dip, dip, 1);
      }
    });
  });
}

function buildCoastalJetSkis(
  scene: Scene,
  islandSlug: string,
  islandRadius: number,
  fishingPos: [number, number],
  boatRacePos: [number, number],
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  islandShape: IslandShape = 'circle',
) {
  const isEng = islandSlug === 'english-island';
  const normAng = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const a1 = normAng(Math.atan2(fishingPos[1], fishingPos[0]));
  const a2 = normAng(Math.atan2(boatRacePos[1], boatRacePos[0]));
  const [lowA, highA] = a1 < a2 ? [a1, a2] : [a2, a1];
  const gapInside = highA - lowA;
  const gapOutside = Math.PI * 2 - gapInside;
  const arcStart = (gapInside >= gapOutside ? lowA : highA) + 0.36;
  const arcSpan = Math.max(1.4, (gapInside >= gapOutside ? gapInside : gapOutside) - 0.72);
  const midAng = arcStart + arcSpan * 0.5;
  const halfSpan = arcSpan * 0.44;
  const beachRadius = islandRadius * 1.12;

  const jsColors = getIslandVisualTheme(islandSlug).jetSkis;
  const specs = [
    { lane: 0, hullHex: jsColors[0].hull, accentHex: jsColors[0].accent, shirtHex: jsColors[0].shirt, speed: 0.26, phase: 0.6 },
    { lane: 1, hullHex: jsColors[1].hull, accentHex: jsColors[1].accent, shirtHex: jsColors[1].shirt, speed: -0.24, phase: 2.5 },
    { lane: 2, hullHex: jsColors[2].hull, accentHex: jsColors[2].accent, shirtHex: jsColors[2].shirt, speed: 0.29, phase: 4.3 },
  ];

  specs.forEach((js, idx) => {
    const root = new TransformNode(`jetski_${islandSlug}_${idx}`, scene);
    const hullMat = mat(scene, `jsHullM_${islandSlug}_${idx}`, js.hullHex);
    const trimMat = mat(scene, `jsTrimM_${islandSlug}_${idx}`, js.accentHex);
    const darkMat = mat(scene, `jsDarkM_${islandSlug}_${idx}`, '#0F172A');
    const wakeMat = mat(scene, `jsWakeM_${islandSlug}_${idx}`, '#F0F9FF', '#BAE6FD', 0.72);

    const hull = MeshBuilder.CreateBox(`jsHull_${idx}`, { width: 1.05, height: 0.36, depth: 2.65 }, scene);
    hull.position.y = 0.16;
    hull.material = hullMat;
    hull.parent = root;
    shadow.addShadowCaster(hull);

    const nose = MeshBuilder.CreateCylinder(
      `jsNose_${idx}`,
      { diameterTop: 0.12, diameterBottom: 1.05, height: 0.95, tessellation: 4 },
      scene,
    );
    nose.rotation.x = Math.PI / 2;
    nose.rotation.z = Math.PI / 4;
    nose.position = new Vector3(0, 0.18, 1.72);
    nose.material = hullMat;
    nose.parent = root;

    const stripe = MeshBuilder.CreateBox(`jsStripe_${idx}`, { width: 1.1, height: 0.1, depth: 2.55 }, scene);
    stripe.position = new Vector3(0, 0.32, 0.05);
    stripe.material = trimMat;
    stripe.parent = root;

    const seat = MeshBuilder.CreateBox(`jsSeat_${idx}`, { width: 0.44, height: 0.22, depth: 1.05 }, scene);
    seat.position = new Vector3(0, 0.44, -0.35);
    seat.material = darkMat;
    seat.parent = root;

    const cowl = MeshBuilder.CreateBox(`jsCowl_${idx}`, { width: 0.56, height: 0.38, depth: 0.52 }, scene);
    cowl.position = new Vector3(0, 0.52, 0.58);
    cowl.rotation.x = 0.24;
    cowl.material = trimMat;
    cowl.parent = root;

    const handlebar = MeshBuilder.CreateCylinder(
      `jsHBar_${idx}`,
      { diameter: 0.06, height: 0.74, tessellation: 8 },
      scene,
    );
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position = new Vector3(0, 0.76, 0.38);
    handlebar.material = darkMat;
    handlebar.parent = root;

    const wake = MeshBuilder.CreateDisc(`jsWake_${idx}`, { radius: 0.65, tessellation: 10 }, scene);
    wake.rotation.x = Math.PI / 2;
    wake.position = new Vector3(0, 0.03, -2.05);
    wake.scaling = new Vector3(0.8, 2.8, 1);
    wake.material = wakeMat;
    wake.parent = root;

    const rider = buildAvatarRig(
      scene,
      `jsRider_${islandSlug}_${idx}`,
      {
        gender: idx === 1 ? 'female' : 'male',
        hairStyle: idx === 1 ? 'ponytail' : 'short',
        hairColor: '#0F172A',
        shirtColor: js.shirtHex,
        pantsColor: '#1E293B',
        shoeColor: '#FFFFFF',
        skinColor: idx === 2 ? '#E5B28A' : '#F3C6A5',
        accessory: 'glasses',
        characterName: isEng ? `Jet Ski ${idx + 1}` : `Jet Ski ${idx + 1}`,
      },
      '',
      shadow,
    );
    rider.namePlane.isVisible = false;
    rider.root.parent = root;
    rider.root.position = new Vector3(0, 0.2, -0.32);
    applyVehiclePose(rider, 'motorcycle', 0, true);

    const baseR = beachRadius + 4.8 + js.lane * 1.15;
    const radSwing = 1.25;

    const updatePose = (timeAcc: number) => {
      const t = js.phase + timeAcc * js.speed;
      const theta = midAng + halfSpan * Math.cos(t);
      const rad = getShapeRadiusAtAngle(islandShape, baseR, theta) + radSwing * Math.sin(t * 1.3);
      const dTheta = -halfSpan * js.speed * Math.sin(t);
      const eps = (dTheta >= 0 ? 1 : -1) * 0.012;
      const nextTheta = theta + eps;
      const nextRad = getShapeRadiusAtAngle(islandShape, baseR, nextTheta) + radSwing * Math.sin(t * 1.3);

      const wx = Math.cos(theta) * rad;
      const wz = Math.sin(theta) * rad;
      const vx = Math.cos(nextTheta) * nextRad - wx;
      const vz = Math.sin(nextTheta) * nextRad - wz;

      root.position.set(wx, -0.78 + Math.abs(Math.sin(timeAcc * 4.2 + js.phase)) * 0.14, wz);
      root.rotation.y = Math.atan2(vx, vz);
      root.rotation.z = Math.sin(t * 2) * 0.12;
      root.rotation.x = -0.06 + Math.sin(timeAcc * 5 + js.phase) * 0.04;
    };
    updatePose(0);

    customAnimators.push((_dt, timeAcc) => {
      updatePose(timeAcc);
      const pulse = 0.85 + Math.sin(timeAcc * 7.5 + js.phase) * 0.22;
      wake.scaling.set(0.8 * pulse, 2.8 * pulse, 1);
    });
  });
}

function buildAlunAlunPark(
  scene: Scene,
  islandSlug: string,
  ax: number,
  az: number,
  platforms: PlatformCollider[],
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  isEng = false,
) {
  const root = new TransformNode(`alunAlun_${islandSlug}`, scene);
  root.position = new Vector3(ax, 0, az);

  // Paved Stone Square & Decorative Border
  const borderDisc = MeshBuilder.CreateCylinder(
    `aaBorder_${islandSlug}`,
    { diameter: 12.2, height: 0.08, tessellation: 24 },
    scene,
  );
  borderDisc.position.y = 0.02;
  borderDisc.material = mat(scene, `aaBorderM_${islandSlug}`, '#CBD5E1');
  borderDisc.parent = root;
  borderDisc.receiveShadows = true;

  const stonePlaza = MeshBuilder.CreateCylinder(
    `aaPlaza_${islandSlug}`,
    { diameter: 11.2, height: 0.1, tessellation: 24 },
    scene,
  );
  stonePlaza.position.y = 0.04;
  stonePlaza.material = mat(scene, `aaPlazaM_${islandSlug}`, '#F1F5F9');
  stonePlaza.parent = root;
  stonePlaza.receiveShadows = true;

  // Central Ornamental Fountain / Tugu Alun-Alun
  const fBase = MeshBuilder.CreateCylinder(
    `aaFountB_${islandSlug}`,
    { diameter: 2.1, height: 0.45, tessellation: 16 },
    scene,
  );
  fBase.position.y = 0.28;
  fBase.material = mat(scene, `aaFountBM_${islandSlug}`, '#94A3B8');
  fBase.parent = root;
  shadow.addShadowCaster(fBase);

  const fWater = MeshBuilder.CreateCylinder(
    `aaFountW_${islandSlug}`,
    { diameter: 1.75, height: 0.08, tessellation: 16 },
    scene,
  );
  fWater.position.y = 0.52;
  fWater.material = mat(scene, `aaFountWM_${islandSlug}`, '#38BDF8', '#0EA5E9', 0.85);
  fWater.parent = root;

  const fCol = MeshBuilder.CreateCylinder(
    `aaFountC_${islandSlug}`,
    { diameterTop: 0.36, diameterBottom: 0.55, height: 1.25, tessellation: 10 },
    scene,
  );
  fCol.position.y = 1.08;
  fCol.material = mat(scene, `aaFountCM_${islandSlug}`, '#E2E8F0');
  fCol.parent = root;

  const fSpout = MeshBuilder.CreateSphere(`aaFountSp_${islandSlug}`, { diameter: 0.44, segments: 8 }, scene);
  fSpout.position.y = 1.85;
  fSpout.material = mat(scene, `aaFountSpM_${islandSlug}`, '#E0F2FE', '#7DD3FC', 0.82);
  fSpout.parent = root;

  const aaTheme = getIslandVisualTheme(islandSlug);
  const parkSign = makeSignPlane(
    scene,
    `aaSign_${islandSlug}`,
    isEng ? 'ISLAND TOWN SQUARE' : 'ALUN-ALUN PULAU',
    aaTheme.fountainColors.signBg,
    '#FEF08A',
    3.2,
    0.68,
  );
  parkSign.position = new Vector3(0, 2.6, 0);
  parkSign.parent = root;

  platforms.push({
    id: `aa_fountain_${islandSlug}`,
    minX: ax - 1.15,
    maxX: ax + 1.15,
    minZ: az - 1.15,
    maxZ: az + 1.15,
    minY: 0,
    topY: 1.9,
  });

  // 4 Shady Park Canopy Trees & Flowering Planters at Corners
  const treeOffsets: [number, number][] = [
    [-4.35, -4.35],
    [4.35, -4.35],
    [-4.35, 4.35],
    [4.35, 4.35],
  ];
  treeOffsets.forEach(([ox, oz], ti) => {
    buildLushCanopyTree(scene, ax + ox, az + oz, 0.92, shadow);
    buildFloweringBush(
      scene,
      ax + ox * 0.78,
      az + oz * 0.78,
      0.72,
      ti % 2 === 0 ? '#F43F5E' : '#FACC15',
    );
  });

  // 3 Wooden & Cast-Iron Park Benches (Tempat Duduk Santai) facing inward
  const benchWoodMat = mat(scene, `aaBenchW_${islandSlug}`, '#9A3412');
  const benchIronMat = mat(scene, `aaBenchI_${islandSlug}`, '#1E293B');
  const benchDefs = [
    { x: -3.65, z: 0, rotY: Math.PI / 2, wx: 0.45, wz: 1.05 }, // West bench facing +X
    { x: 3.65, z: 0, rotY: -Math.PI / 2, wx: 0.45, wz: 1.05 }, // East bench facing -X
    { x: 0, z: -3.65, rotY: 0, wx: 1.05, wz: 0.45 }, // South bench facing +Z
  ];
  benchDefs.forEach((bd, bi) => {
    const bNode = new TransformNode(`aaBench_${islandSlug}_${bi}`, scene);
    bNode.position = new Vector3(bd.x, 0, bd.z);
    bNode.rotation.y = bd.rotY;
    bNode.parent = root;

    const seat = MeshBuilder.CreateBox(`aaBSeat_${bi}`, { width: 1.95, height: 0.1, depth: 0.68 }, scene);
    seat.position.y = 0.48;
    seat.material = benchWoodMat;
    seat.parent = bNode;
    shadow.addShadowCaster(seat);

    const back = MeshBuilder.CreateBox(`aaBBack_${bi}`, { width: 1.95, height: 0.45, depth: 0.1 }, scene);
    back.position = new Vector3(0, 0.78, -0.28);
    back.rotation.x = -0.14;
    back.material = benchWoodMat;
    back.parent = bNode;

    [-0.75, 0.75].forEach((lx, li) => {
      const leg = MeshBuilder.CreateBox(`aaBLeg_${bi}_${li}`, { width: 0.1, height: 0.48, depth: 0.62 }, scene);
      leg.position = new Vector3(lx, 0.24, 0);
      leg.material = benchIronMat;
      leg.parent = bNode;
    });

    platforms.push({
      id: `aa_bench_${islandSlug}_${bi}`,
      minX: ax + bd.x - bd.wx,
      maxX: ax + bd.x + bd.wx,
      minZ: az + bd.z - bd.wz,
      maxZ: az + bd.z + bd.wz,
      minY: 0,
      topY: 0.56,
    });
  });

  // Visible Scattered Bird Seed Grains on Plaza Tiles when Feeder Tosses Food
  const feedGrainGroup = new TransformNode(`aaFeedGrains_${islandSlug}`, scene);
  const feedTargetWorld = new Vector3(ax + 0.35, 0.09, az + 1.9);
  feedGrainGroup.position.copyFrom(feedTargetWorld);
  const grainMat = mat(scene, `aaGrainM_${islandSlug}`, '#FACC15', '#FDE047');
  const grainPositions: [number, number][] = [
    [0, 0],
    [0.28, 0.18],
    [-0.32, 0.22],
    [0.14, -0.3],
    [-0.24, -0.18],
    [0.42, -0.08],
    [-0.4, 0.04],
    [0.05, 0.36],
  ];
  grainPositions.forEach(([gx, gz], gi) => {
    const gMesh = MeshBuilder.CreateSphere(`aaSeed_${islandSlug}_${gi}`, { diameter: 0.09, segments: 5 }, scene);
    gMesh.position = new Vector3(gx, 0.03, gz);
    gMesh.material = grainMat;
    gMesh.parent = feedGrainGroup;
  });
  feedGrainGroup.setEnabled(false);

  // 7 Flock Pigeons (Burung Merpati) foraging, pecking, hopping, and fluttering in the Alun-Alun
  interface PigeonState {
    node: TransformNode;
    headPivot: TransformNode;
    leftWing: TransformNode;
    rightWing: TransformNode;
    x: number;
    z: number;
    targetX: number;
    targetZ: number;
    yaw: number;
    waitTimer: number;
    hopPhase: number;
    speed: number;
  }
  const pigeons: PigeonState[] = [];
  const pigeonPalette = [
    { body: '#E2E8F0', wing: '#94A3B8', neck: '#10B981' },
    { body: '#CBD5E1', wing: '#64748B', neck: '#8B5CF6' },
    { body: '#F8FAFC', wing: '#CBD5E1', neck: '#0EA5E9' },
  ];

  for (let i = 0; i < 7; i++) {
    const pal = pigeonPalette[i % pigeonPalette.length];
    const pNode = new TransformNode(`pigeon_${islandSlug}_${i}`, scene);
    const ang0 = (i / 7) * Math.PI * 2 + 0.4;
    const r0 = 2.0 + (i % 3) * 0.65;
    const px0 = ax + Math.cos(ang0) * r0;
    const pz0 = az + Math.sin(ang0) * r0;
    pNode.position = new Vector3(px0, 0.09, pz0);

    const pBodyMat = mat(scene, `pgBodyM_${islandSlug}_${i}`, pal.body);
    const pWingMat = mat(scene, `pgWingM_${islandSlug}_${i}`, pal.wing);
    const pNeckMat = mat(scene, `pgNeckM_${islandSlug}_${i}`, pal.neck);
    const pBeakMat = mat(scene, `pgBeakM_${islandSlug}_${i}`, '#F97316');

    const body = MeshBuilder.CreateSphere(`pgBody_${i}`, { diameter: 0.28, segments: 6 }, scene);
    body.scaling = new Vector3(0.82, 0.78, 1.45);
    body.position.y = 0.14;
    body.material = pBodyMat;
    body.parent = pNode;
    shadow.addShadowCaster(body);

    const tail = MeshBuilder.CreateBox(`pgTail_${i}`, { width: 0.16, height: 0.04, depth: 0.22 }, scene);
    tail.position = new Vector3(0, 0.15, -0.24);
    tail.rotation.x = 0.28;
    tail.material = pWingMat;
    tail.parent = pNode;

    const headPivot = new TransformNode(`pgHeadP_${i}`, scene);
    headPivot.position = new Vector3(0, 0.22, 0.14);
    headPivot.parent = pNode;

    const collar = MeshBuilder.CreateCylinder(`pgCollar_${i}`, { diameter: 0.15, height: 0.08, tessellation: 8 }, scene);
    collar.position.y = 0.02;
    collar.material = pNeckMat;
    collar.parent = headPivot;

    const head = MeshBuilder.CreateSphere(`pgHead_${i}`, { diameter: 0.15, segments: 6 }, scene);
    head.position = new Vector3(0, 0.08, 0.04);
    head.material = pBodyMat;
    head.parent = headPivot;

    const beak = MeshBuilder.CreateCylinder(
      `pgBeak_${i}`,
      { diameterTop: 0.01, diameterBottom: 0.045, height: 0.09, tessellation: 4 },
      scene,
    );
    beak.rotation.x = Math.PI / 2;
    beak.position = new Vector3(0, 0.07, 0.14);
    beak.material = pBeakMat;
    beak.parent = headPivot;

    const makePigeonWing = (side: -1 | 1) => {
      const wp = new TransformNode(`pgWingP_${i}_${side}`, scene);
      wp.position = new Vector3(side * 0.11, 0.18, 0.02);
      wp.parent = pNode;
      const wing = MeshBuilder.CreateBox(`pgWing_${i}_${side}`, { width: 0.22, height: 0.035, depth: 0.22 }, scene);
      wing.position = new Vector3(side * 0.08, -0.02, -0.04);
      wing.rotation.z = side * 0.55;
      wing.material = pWingMat;
      wing.parent = wp;
      return wp;
    };

    pigeons.push({
      node: pNode,
      headPivot,
      leftWing: makePigeonWing(-1),
      rightWing: makePigeonWing(1),
      x: px0,
      z: pz0,
      targetX: px0,
      targetZ: pz0,
      yaw: ang0,
      waitTimer: 0.4 + i * 0.35,
      hopPhase: i * 1.1,
      speed: 1.15 + (i % 3) * 0.22,
    });
  }

  // 2 Park NPCs: Sit comfortably on benches -> Stand -> Walk around Alun-Alun -> Feed pigeons -> Sit again!
  const parkTheme = getIslandVisualTheme(islandSlug).parkNpcs;
  const parkVisitor = buildAvatarRig(
    scene,
    `npc_park_visitor_${islandSlug}`,
    {
      gender: 'male',
      hairStyle: 'short',
      hairColor: '#334155',
      shirtColor: parkTheme[0].shirt,
      pantsColor: parkTheme[0].pants,
      shoeColor: '#78350F',
      skinColor: '#E5B28A',
      accessory: parkTheme[0].accessory,
      characterName: isEng ? 'Park Visitor' : 'Warga Taman',
    },
    isEng ? 'Relaxing at Square' : 'Warga Alun-Alun',
    shadow,
  );

  const pigeonFeeder = buildAvatarRig(
    scene,
    `npc_pigeon_feeder_${islandSlug}`,
    {
      gender: 'female',
      hairStyle: 'ponytail',
      hairColor: '#451A03',
      shirtColor: parkTheme[1].shirt,
      pantsColor: parkTheme[1].pants,
      shoeColor: '#FFFFFF',
      skinColor: '#F3C6A5',
      accessory: parkTheme[1].accessory,
      characterName: isEng ? 'Pigeon Feeder' : 'Sahabat Merpati',
    },
    isEng ? 'Feeding Pigeons' : 'Pemberi Makan Merpati',
    shadow,
  );

  const setRigSitPose = (rig: AvatarRig, dt: number, phaseOffset: number, timeAcc: number) => {
    const k = Math.min(1, dt * 7);
    rig.bodyGroup.position.y += (-0.22 - rig.bodyGroup.position.y) * k;
    rig.leftLegPivot.rotation.x += (-1.35 - rig.leftLegPivot.rotation.x) * k;
    rig.rightLegPivot.rotation.x += (-1.35 - rig.rightLegPivot.rotation.x) * k;
    rig.leftArmPivot.rotation.x += (-0.42 - rig.leftArmPivot.rotation.x) * k;
    rig.rightArmPivot.rotation.x += (-0.42 - rig.rightArmPivot.rotation.x) * k;
    rig.headNode.rotation.y = Math.sin(timeAcc * 0.9 + phaseOffset) * 0.25;
  };

  const resetToStanding = (rig: AvatarRig) => {
    rig.bodyGroup.position.y = 0;
    rig.leftLegPivot.rotation.x = 0;
    rig.rightLegPivot.rotation.x = 0;
    rig.headNode.rotation.y = 0;
  };

  // State machine for NPC 1: sit bench 0 -> walk loop -> sit bench 1 -> walk loop -> repeat
  const vLoopPts: [number, number][] = [
    [ax - 2.6, az],
    [ax - 1.9, az + 1.9],
    [ax, az + 2.5],
    [ax + 1.9, az + 1.9],
    [ax + 2.6, az],
    [ax + 1.9, az - 1.9],
    [ax, az - 2.4],
    [ax - 1.9, az - 1.9],
  ];
  let vState: 'sit0' | 'walkTo1' | 'sit1' | 'walkTo0' = 'sit0';
  let vTimer = 6.5;
  let vWpIdx = 0;
  parkVisitor.root.position.set(ax - 3.5, 0.24, az);
  parkVisitor.root.rotation.y = Math.PI / 2;

  // State machine for NPC 2: sit bench 2 -> walk to feeding spot -> feed pigeons -> stroll -> sit bench 2
  const fWalkOut: [number, number][] = [
    [ax, az - 2.65],
    [ax + 1.85, az - 1.4],
    [ax + 2.1, az + 1.1],
    [ax + 0.45, az + 2.6],
  ];
  const fWalkBack: [number, number][] = [
    [ax - 1.95, az + 2.1],
    [ax - 2.35, az - 0.8],
    [ax - 1.4, az - 2.4],
    [ax, az - 2.75],
  ];
  let fState: 'sit' | 'walkOut' | 'feed' | 'walkBack' = 'sit';
  let fTimer = 5.0;
  let fWpIdx = 0;
  pigeonFeeder.root.position.set(ax, 0.24, az - 3.52);
  pigeonFeeder.root.rotation.y = 0;

  let pseudoRand = 13;
  const nextRand = () => {
    pseudoRand = (pseudoRand * 16807) % 2147483647;
    return (pseudoRand - 1) / 2147483646;
  };

  const stepWalkToward = (rig: AvatarRig, tx: number, tz: number, speed: number, dt: number): boolean => {
    const dx = tx - rig.root.position.x;
    const dz = tz - rig.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.16) {
      rig.root.position.x = tx;
      rig.root.position.z = tz;
      return true;
    }
    const move = Math.min(dist, speed * dt);
    rig.root.position.x += (dx / dist) * move;
    rig.root.position.z += (dz / dist) * move;
    const yaw = Math.atan2(dx, dz);
    let diff = yaw - rig.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    rig.root.rotation.y += diff * Math.min(1, dt * 8);
    animateAvatarRig(rig, 'walk', dt);
    return false;
  };

  customAnimators.push((dt, timeAcc) => {
    // 1. Update NPC 1 (Sit Bench 0 -> Stand & Stroll -> Sit Bench 1 -> Stand & Stroll)
    if (vState === 'sit0') {
      parkVisitor.root.position.set(ax - 3.5, 0.24, az);
      parkVisitor.root.rotation.y = Math.PI / 2;
      setRigSitPose(parkVisitor, dt, 0.2, timeAcc);
      vTimer -= dt;
      if (vTimer <= 0) {
        resetToStanding(parkVisitor);
        parkVisitor.root.position.set(ax - 2.85, 0, az);
        vState = 'walkTo1';
        vWpIdx = 1;
      }
    } else if (vState === 'walkTo1') {
      parkVisitor.root.position.y = 0;
      const [wx, wz] = vLoopPts[vWpIdx];
      if (stepWalkToward(parkVisitor, wx, wz, 2.05, dt)) {
        if (vWpIdx === 4) {
          vState = 'sit1';
          vTimer = 6.5;
        } else {
          vWpIdx = (vWpIdx + 1) % vLoopPts.length;
        }
      }
    } else if (vState === 'sit1') {
      parkVisitor.root.position.set(ax + 3.5, 0.24, az);
      parkVisitor.root.rotation.y = -Math.PI / 2;
      setRigSitPose(parkVisitor, dt, 2.1, timeAcc);
      vTimer -= dt;
      if (vTimer <= 0) {
        resetToStanding(parkVisitor);
        parkVisitor.root.position.set(ax + 2.85, 0, az);
        vState = 'walkTo0';
        vWpIdx = 5;
      }
    } else {
      parkVisitor.root.position.y = 0;
      const [wx, wz] = vLoopPts[vWpIdx];
      if (stepWalkToward(parkVisitor, wx, wz, 2.05, dt)) {
        if (vWpIdx === 0) {
          vState = 'sit0';
          vTimer = 6.5;
        } else {
          vWpIdx = (vWpIdx + 1) % vLoopPts.length;
        }
      }
    }

    // 2. Update NPC 2 (Sit Bench 2 -> Walk out -> Toss Feed to Pigeons -> Stroll Back)
    let isFeedingNow = false;
    if (fState === 'sit') {
      pigeonFeeder.root.position.set(ax, 0.24, az - 3.52);
      pigeonFeeder.root.rotation.y = 0;
      setRigSitPose(pigeonFeeder, dt, 1.4, timeAcc);
      fTimer -= dt;
      if (fTimer <= 0) {
        resetToStanding(pigeonFeeder);
        pigeonFeeder.root.position.set(ax, 0, az - 2.85);
        fState = 'walkOut';
        fWpIdx = 0;
      }
    } else if (fState === 'walkOut') {
      pigeonFeeder.root.position.y = 0;
      const [wx, wz] = fWalkOut[fWpIdx];
      if (stepWalkToward(pigeonFeeder, wx, wz, 2.15, dt)) {
        fWpIdx++;
        if (fWpIdx >= fWalkOut.length) {
          fState = 'feed';
          fTimer = 7.0;
        }
      }
    } else if (fState === 'feed') {
      isFeedingNow = true;
      pigeonFeeder.root.position.y = 0;
      pigeonFeeder.root.rotation.y = Math.PI; // Face toward seed spot (az + 1.9)
      animateAvatarRig(pigeonFeeder, 'idle', dt);
      // Seed-tossing arm swing
      pigeonFeeder.rightArmPivot.rotation.x = -0.95 + Math.sin(timeAcc * 5.8) * 0.48;
      pigeonFeeder.rightArmPivot.rotation.z = -0.18;
      pigeonFeeder.headNode.rotation.x = 0.24;
      fTimer -= dt;
      if (fTimer <= 0) {
        pigeonFeeder.headNode.rotation.x = 0;
        fState = 'walkBack';
        fWpIdx = 0;
      }
    } else {
      pigeonFeeder.root.position.y = 0;
      const [wx, wz] = fWalkBack[fWpIdx];
      if (stepWalkToward(pigeonFeeder, wx, wz, 2.05, dt)) {
        fWpIdx++;
        if (fWpIdx >= fWalkBack.length) {
          fState = 'sit';
          fTimer = 5.5;
        }
      }
    }

    feedGrainGroup.setEnabled(isFeedingNow);

    // 3. Update 7 Pigeons (flock to feedSpot when NPC is feeding, otherwise forage & hop around square)
    pigeons.forEach((pg, pi) => {
      if (isFeedingNow && pi < 5) {
        // Gather eagerly around the scattered seeds
        const fAng = (pi / 5) * Math.PI * 2;
        pg.targetX = feedTargetWorld.x + Math.cos(fAng) * 0.68;
        pg.targetZ = feedTargetWorld.z + Math.sin(fAng) * 0.68;
      }

      const dx = pg.targetX - pg.x;
      const dz = pg.targetZ - pg.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.14) {
        const spd = isFeedingNow && pi < 5 ? pg.speed * 1.45 : pg.speed;
        const step = Math.min(dist, spd * dt);
        pg.x += (dx / dist) * step;
        pg.z += (dz / dist) * step;
        pg.yaw = Math.atan2(dx, dz);

        // Quick hopping stride & wing flutter if rushing to seeds
        const hop = Math.abs(Math.sin(timeAcc * 9.0 + pg.hopPhase)) * (isFeedingNow ? 0.16 : 0.05);
        pg.node.position.set(pg.x, 0.09 + hop, pg.z);
        pg.node.rotation.y = pg.yaw;
        pg.headPivot.rotation.x = 0.12 + Math.sin(timeAcc * 11 + pg.hopPhase) * 0.14;
        const flutter = isFeedingNow ? Math.sin(timeAcc * 18 + pg.hopPhase) * 0.55 : 0;
        pg.leftWing.rotation.z = -0.35 - flutter;
        pg.rightWing.rotation.z = 0.35 + flutter;
      } else {
        // Peck ground crumbs rhythmically, with occasional little flutter hop
        pg.waitTimer -= dt;
        const peck = Math.max(0, Math.sin(timeAcc * (isFeedingNow ? 10.5 : 6.2) + pg.hopPhase)) * 0.62;
        pg.headPivot.rotation.x = peck;
        pg.node.position.set(pg.x, 0.09, pg.z);
        pg.node.rotation.y = pg.yaw;
        pg.leftWing.rotation.z = 0;
        pg.rightWing.rotation.z = 0;

        if (pg.waitTimer <= 0) {
          pg.waitTimer = 1.6 + nextRand() * 2.4;
          if (!isFeedingNow || pi >= 5) {
            const rAng = nextRand() * Math.PI * 2;
            const rDist = 1.55 + nextRand() * 2.15; // Stay around open stone plaza outside central fountain
            pg.targetX = ax + Math.cos(rAng) * rDist;
            pg.targetZ = az + Math.sin(rAng) * rDist;
          }
        }
      }
    });
  });
}

function buildShadyReadingGrove(
  scene: Scene,
  islandSlug: string,
  groveIdx: number,
  gx: number,
  gz: number,
  platforms: PlatformCollider[],
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  isEng = false,
) {
  const grove = new TransformNode(`shadyGrove_${islandSlug}_${groveIdx}`, scene);
  grove.position = new Vector3(gx, 0, gz);

  // Soft mossy grass & shaded garden patch
  const grassPatch = MeshBuilder.CreateCylinder(
    `sgPatch_${islandSlug}_${groveIdx}`,
    { diameter: 7.4, height: 0.06, tessellation: 18 },
    scene,
  );
  grassPatch.position.y = 0.02;
  grassPatch.material = mat(scene, `sgPatchM_${islandSlug}_${groveIdx}`, '#86EFAC');
  grassPatch.isPickable = false;
  grassPatch.parent = grove;
  grassPatch.receiveShadows = true;

  // 2-3 Dense leafy shade trees clustering overhead
  const treeOffsets: [number, number, number][] = [
    [-2.15, -1.65, 1.18],
    [2.25, -1.45, 1.12],
    [0.15, -2.55, 1.24],
  ];
  treeOffsets.forEach(([ox, oz, sc]) => {
    buildDenseShadeTree(scene, gx + ox, gz + oz, sc, shadow);
  });
  buildFloweringBush(scene, gx - 2.35, gz + 1.45, 0.72, groveIdx % 2 === 0 ? '#FB7185' : '#FACC15');
  buildFloweringBush(scene, gx + 2.4, gz + 1.35, 0.7, '#A78BFA');

  // Wooden shade bench (where NPC 1 sits relaxing and reading a book)
  const benchNode = new TransformNode(`sgBench_${islandSlug}_${groveIdx}`, scene);
  benchNode.position = new Vector3(-0.75, 0, -0.35);
  benchNode.rotation.y = 0.16;
  benchNode.parent = grove;

  const benchWoodMat = mat(scene, `sgBenchW_${islandSlug}_${groveIdx}`, '#9A3412');
  const benchIronMat = mat(scene, `sgBenchI_${islandSlug}_${groveIdx}`, '#1E293B');

  const seat = MeshBuilder.CreateBox(`sgSeat_${groveIdx}`, { width: 2.15, height: 0.1, depth: 0.72 }, scene);
  seat.position.y = 0.48;
  seat.material = benchWoodMat;
  seat.parent = benchNode;
  shadow.addShadowCaster(seat);

  const back = MeshBuilder.CreateBox(`sgBack_${groveIdx}`, { width: 2.15, height: 0.48, depth: 0.1 }, scene);
  back.position = new Vector3(0, 0.78, -0.3);
  back.rotation.x = -0.15;
  back.material = benchWoodMat;
  back.parent = benchNode;

  [-0.8, 0.8].forEach((lx, li) => {
    const leg = MeshBuilder.CreateBox(`sgBLeg_${groveIdx}_${li}`, { width: 0.1, height: 0.48, depth: 0.64 }, scene);
    leg.position = new Vector3(lx, 0.24, 0);
    leg.material = benchIronMat;
    leg.parent = benchNode;
  });

  platforms.push({
    id: `sg_bench_${islandSlug}_${groveIdx}`,
    minX: gx - 0.75 - 1.15,
    maxX: gx - 0.75 + 1.15,
    minZ: gz - 0.35 - 0.55,
    maxZ: gz - 0.35 + 0.55,
    minY: 0,
    topY: 0.56,
  });

  // Woven picnic mat on grass beside the bench (where NPC 2 relaxes / reads)
  const groveTheme = getIslandVisualTheme(islandSlug);
  const matDisc = MeshBuilder.CreateBox(`sgMat_${islandSlug}_${groveIdx}`, { width: 2.0, height: 0.05, depth: 1.7 }, scene);
  matDisc.position = new Vector3(1.55, 0.055, 0.65);
  matDisc.rotation.y = -0.22;
  matDisc.material = mat(scene, `sgMatM_${islandSlug}_${groveIdx}`, groveTheme.groveMats[groveIdx % 2]);
  matDisc.isPickable = false;
  matDisc.parent = grove;
  matDisc.receiveShadows = true;

  // Helper to attach an open 3D book to an NPC rig's chest/hands
  const attachOpenBook = (rig: AvatarRig, bookId: string, coverHex: string) => {
    const bookPivot = new TransformNode(bookId, scene);
    bookPivot.position = new Vector3(0, 0.26, 0.44);
    bookPivot.rotation.x = -0.45;
    bookPivot.parent = rig.bodyGroup;

    const spine = MeshBuilder.CreateBox(`${bookId}_sp`, { width: 0.05, height: 0.28, depth: 0.04 }, scene);
    spine.material = mat(scene, `${bookId}_spM`, coverHex);
    spine.parent = bookPivot;

    const coverL = MeshBuilder.CreateBox(`${bookId}_cL`, { width: 0.24, height: 0.3, depth: 0.02 }, scene);
    coverL.position = new Vector3(-0.12, 0, 0.02);
    coverL.rotation.y = 0.28;
    coverL.material = mat(scene, `${bookId}_cLM`, coverHex);
    coverL.parent = bookPivot;

    const coverR = MeshBuilder.CreateBox(`${bookId}_cR`, { width: 0.24, height: 0.3, depth: 0.02 }, scene);
    coverR.position = new Vector3(0.12, 0, 0.02);
    coverR.rotation.y = -0.28;
    coverR.material = mat(scene, `${bookId}_cRM`, coverHex);
    coverR.parent = bookPivot;

    const pageL = MeshBuilder.CreateBox(`${bookId}_pL`, { width: 0.21, height: 0.27, depth: 0.025 }, scene);
    pageL.position = new Vector3(-0.11, 0, 0.036);
    pageL.rotation.y = 0.28;
    pageL.material = mat(scene, `${bookId}_pLM`, '#FEFCE8');
    pageL.parent = bookPivot;

    const pageR = MeshBuilder.CreateBox(`${bookId}_pR`, { width: 0.21, height: 0.27, depth: 0.025 }, scene);
    pageR.position = new Vector3(0.11, 0, 0.036);
    pageR.rotation.y = -0.28;
    pageR.material = mat(scene, `${bookId}_pRM`, '#FFFBEB');
    pageR.parent = bookPivot;
    return bookPivot;
  };

  const shirtColors = groveTheme.groveShirts;
  const bookCovers = ['#1D4ED8', '#B91C1C', '#047857'];

  // NPC 1: Sitting comfortably on the wooden bench reading a book under the dense trees
  const readerNpc = buildAvatarRig(
    scene,
    `npc_grove_reader_${islandSlug}_${groveIdx}`,
    {
      gender: groveIdx % 2 === 0 ? 'female' : 'male',
      hairStyle: groveIdx % 2 === 0 ? 'ponytail' : 'short',
      hairColor: '#1E293B',
      shirtColor: shirtColors[groveIdx % shirtColors.length],
      pantsColor: '#1E3A8A',
      shoeColor: '#FFFFFF',
      skinColor: '#F3C6A5',
      accessory: 'glasses',
      characterName: isEng ? 'Reading in Shade' : 'Membaca di Bawah Pohon',
    },
    isEng ? 'Reading Book' : 'Duduk Membaca Buku',
    shadow,
  );
  readerNpc.root.position = new Vector3(gx - 0.75, 0.24, gz - 0.22);
  readerNpc.root.rotation.y = 0.16;
  const bookNode = attachOpenBook(
    readerNpc,
    `sgBook_${islandSlug}_${groveIdx}`,
    bookCovers[groveIdx % bookCovers.length],
  );

  // NPC 2: Sitting & relaxing on the woven picnic mat (alternates relaxing breeze look & reading)
  const loungerNpc = buildAvatarRig(
    scene,
    `npc_grove_relax_${islandSlug}_${groveIdx}`,
    {
      gender: groveIdx % 2 === 0 ? 'male' : 'female',
      hairStyle: groveIdx % 2 === 0 ? 'spiky' : 'long',
      hairColor: '#451A03',
      shirtColor: shirtColors[(groveIdx + 3) % shirtColors.length],
      pantsColor: '#334155',
      shoeColor: '#78350F',
      skinColor: '#E5B28A',
      accessory: groveIdx === 1 ? 'explorer_hat' : 'none',
      characterName: isEng ? 'Relaxing Under Trees' : 'Bersantai di Pohon Rindang',
    },
    isEng ? 'Relaxing in Shade' : 'Duduk Bersantai',
    shadow,
  );
  loungerNpc.root.position = new Vector3(gx + 1.55, 0.08, gz + 0.65);
  loungerNpc.root.rotation.y = -0.55;
  const secondHasBook = groveIdx % 2 === 1;
  const secondBook = secondHasBook
    ? attachOpenBook(loungerNpc, `sgBook2_${islandSlug}_${groveIdx}`, '#7C3AED')
    : null;

  customAnimators.push((_dt, timeAcc) => {
    const p1 = timeAcc + groveIdx * 1.3;
    // Reader seated pose on bench
    readerNpc.bodyGroup.position.y = -0.22;
    readerNpc.leftLegPivot.rotation.x = -1.36;
    readerNpc.rightLegPivot.rotation.x = -1.36;
    readerNpc.leftArmPivot.rotation.x = -0.82 + Math.sin(p1 * 1.1) * 0.04;
    readerNpc.rightArmPivot.rotation.x = -0.82 - Math.sin(p1 * 1.1) * 0.04;
    readerNpc.leftArmPivot.rotation.z = -0.18;
    readerNpc.rightArmPivot.rotation.z = 0.18;
    readerNpc.headNode.rotation.x = 0.28 + Math.sin(p1 * 1.6) * 0.05;
    readerNpc.headNode.rotation.y = Math.sin(p1 * 1.15) * 0.16;
    bookNode.position.y = 0.26 + Math.sin(p1 * 1.1) * 0.015;

    // Lounger seated relaxed pose on picnic mat under leafy canopy
    const p2 = timeAcc + groveIdx * 2.1;
    loungerNpc.bodyGroup.position.y = -0.44;
    loungerNpc.bodyGroup.rotation.x = secondHasBook ? 0.05 : -0.1;
    loungerNpc.leftLegPivot.rotation.x = -1.48;
    loungerNpc.rightLegPivot.rotation.x = -1.42;
    loungerNpc.leftLegPivot.rotation.z = -0.22;
    loungerNpc.rightLegPivot.rotation.z = 0.22;
    if (secondHasBook && secondBook) {
      loungerNpc.leftArmPivot.rotation.x = -0.8;
      loungerNpc.rightArmPivot.rotation.x = -0.8;
      loungerNpc.leftArmPivot.rotation.z = -0.18;
      loungerNpc.rightArmPivot.rotation.z = 0.18;
      loungerNpc.headNode.rotation.x = 0.26;
      loungerNpc.headNode.rotation.y = Math.sin(p2 * 1.05) * 0.15;
    } else {
      loungerNpc.leftArmPivot.rotation.x = 0.28;
      loungerNpc.rightArmPivot.rotation.x = -0.35 + Math.sin(p2 * 0.9) * 0.08;
      loungerNpc.leftArmPivot.rotation.z = -0.28;
      loungerNpc.rightArmPivot.rotation.z = 0.18;
      loungerNpc.headNode.rotation.x = -0.06 + Math.sin(p2 * 0.7) * 0.07;
      loungerNpc.headNode.rotation.y = Math.sin(p2 * 0.65) * 0.34;
    }
  });
}

function buildEnterableTallBuilding(
  scene: Scene,
  islandSlug: string,
  originX: number,
  originZ: number,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
) {
  // Gedung Bertingkat 4 Lantai Dalam + Dek Atap (Total 5 Tingkat Bisa Dimasuki & Dinaiki!)
  const root = new TransformNode(`tallBldg_${islandSlug}`, scene);
  root.position = new Vector3(originX, 0, originZ);

  const tbCol = getIslandVisualTheme(islandSlug).tallBuildingColors;
  const wallMat = mat(scene, `tbWall_${islandSlug}`, '#F8FAFC');
  const frameMat = mat(scene, `tbFrame_${islandSlug}`, tbCol.frame);
  const accentMat = mat(scene, `tbAcc_${islandSlug}`, tbCol.accent);
  const glassMat = mat(scene, `tbGlass_${islandSlug}`, tbCol.glass, tbCol.frame, 0.24);
  const floorMats = [
    mat(scene, `tbFl1_${islandSlug}`, '#E2E8F0'),
    mat(scene, `tbFl2_${islandSlug}`, '#DBEAFE'),
    mat(scene, `tbFl3_${islandSlug}`, '#DCFCE7'),
    mat(scene, `tbFl4_${islandSlug}`, '#FEF3C7'),
    mat(scene, `tbFl5_${islandSlug}`, '#FDE68A'),
  ];
  const stairMat = mat(scene, `tbStair_${islandSlug}`, '#64748B');

  // Lantai 1 base slab
  const groundFloor = MeshBuilder.CreateBox(`tbBase_${islandSlug}`, { width: 12.4, height: 0.16, depth: 12.4 }, scene);
  groundFloor.position.y = 0.04;
  groundFloor.material = floorMats[0];
  groundFloor.parent = root;
  groundFloor.receiveShadows = true;

  // Dinding samping penuh X = ±5.75 (pilar sudut + jendela kaca lebar agar terang di dalam)
  [-5.75, 5.75].forEach((wx, wi) => {
    const col1 = MeshBuilder.CreateBox(`tbSCol1_${wi}`, { width: 0.5, height: 13.0, depth: 2.2 }, scene);
    col1.position = new Vector3(wx, 6.5, -4.9);
    col1.material = wallMat;
    col1.parent = root;
    shadow.addShadowCaster(col1);

    const col2 = MeshBuilder.CreateBox(`tbSCol2_${wi}`, { width: 0.5, height: 13.0, depth: 2.2 }, scene);
    col2.position = new Vector3(wx, 6.5, 4.9);
    col2.material = wallMat;
    col2.parent = root;
    shadow.addShadowCaster(col2);

    const glass = MeshBuilder.CreateBox(`tbSGlass_${wi}`, { width: 0.16, height: 12.4, depth: 7.6 }, scene);
    glass.position = new Vector3(wx, 6.4, 0);
    glass.material = glassMat;
    glass.parent = root;

    platforms.push({
      id: `tb_sidewall_${wi}`,
      minX: originX + wx - 0.28,
      maxX: originX + wx + 0.28,
      minZ: originZ - 6.0,
      maxZ: originZ + 6.0,
      minY: 0,
      topY: 13.7,
    });
  });

  // Dinding Depan (-Z) & Belakang (+Z): Pintu Masuk Lebar 4.4m di Lantai 1!
  [-5.75, 5.75].forEach((wz, fi) => {
    // Tiang kiri & kanan di sebelah pintu terbuka (Lantai 1 bisa masuk bebas lewat x = -2.2..+2.2)
    [-4.1, 4.1].forEach((px, pi) => {
      const sidePillar = MeshBuilder.CreateBox(`tbFPil_${fi}_${pi}`, { width: 3.8, height: 13.0, depth: 0.5 }, scene);
      sidePillar.position = new Vector3(px, 6.5, wz);
      sidePillar.material = wallMat;
      sidePillar.parent = root;
      shadow.addShadowCaster(sidePillar);

      platforms.push({
        id: `tb_fpil_${fi}_${pi}`,
        minX: originX + px - 1.9,
        maxX: originX + px + 1.9,
        minZ: originZ + wz - 0.28,
        maxZ: originZ + wz + 0.28,
        minY: 0,
        topY: 13.7,
      });
    });

    // Bingkai gerbang pintu masuk Lantai 1 + jendela kaca lantai 2..4 di atas pintu
    const doorHeader = MeshBuilder.CreateBox(`tbDoorHd_${fi}`, { width: 4.5, height: 0.55, depth: 0.58 }, scene);
    doorHeader.position = new Vector3(0, 3.15, wz);
    doorHeader.material = accentMat;
    doorHeader.parent = root;

    const upperCenterGlass = MeshBuilder.CreateBox(`tbUCGlass_${fi}`, { width: 4.4, height: 9.4, depth: 0.18 }, scene);
    upperCenterGlass.position = new Vector3(0, 8.1, wz);
    upperCenterGlass.material = glassMat;
    upperCenterGlass.parent = root;

    platforms.push({
      id: `tb_upwall_${fi}`,
      minX: originX - 2.2,
      maxX: originX + 2.2,
      minZ: originZ + wz - 0.28,
      maxZ: originZ + wz + 0.28,
      minY: 3.1,
      topY: 13.7,
    });
  });

  // Lantai 2, 3, 4 & Atap (y = 3.2, 6.4, 9.6, 12.8) + Tangga Halus 9 Anak Tangga di Dalam Gedung
  const floorDefs = [
    { levelNum: 2, y: 3.2, stairSide: 'right' as const, roomLabel: 'Lantai 2 Sains' },
    { levelNum: 3, y: 6.4, stairSide: 'left' as const, roomLabel: 'Lantai 3 Kreatif' },
    { levelNum: 4, y: 9.6, stairSide: 'right' as const, roomLabel: 'Lantai 4 Astronomi' },
    { levelNum: 5, y: 12.8, stairSide: 'left' as const, roomLabel: 'Atap Observatorium' },
  ];

  floorDefs.forEach((fl, fi) => {
    const slabH = 0.26;
    const fMat = floorMats[fi + 1];

    // Bagian lantai utama (menyisakan lubang tangga 2.5m di sisi stairSide)
    const mainW = 8.55;
    const mainCx = fl.stairSide === 'right' ? -1.22 : 1.22;
    const mainSlab = MeshBuilder.CreateBox(`tbMainSlab_${fl.levelNum}`, { width: mainW, height: slabH, depth: 11.0 }, scene);
    mainSlab.position = new Vector3(mainCx, fl.y - slabH / 2, 0);
    mainSlab.material = fMat;
    mainSlab.parent = root;
    mainSlab.receiveShadows = true;

    platforms.push({
      id: `tb_slab_main_${fl.levelNum}`,
      minX: originX + mainCx - mainW / 2,
      maxX: originX + mainCx + mainW / 2,
      minZ: originZ - 5.5,
      maxZ: originZ + 5.5,
      minY: fl.y - slabH,
      topY: fl.y,
    });

    // Bagian lantai landing di ujung tangga agar tetap tersambung penuh
    const landX = fl.stairSide === 'right' ? 4.25 : -4.25;
    const landZ = fl.stairSide === 'right' ? 4.6 : -4.6;
    const landSlab = MeshBuilder.CreateBox(`tbLandSlab_${fl.levelNum}`, { width: 2.5, height: slabH, depth: 1.8 }, scene);
    landSlab.position = new Vector3(landX, fl.y - slabH / 2, landZ);
    landSlab.material = fMat;
    landSlab.parent = root;
    landSlab.receiveShadows = true;

    platforms.push({
      id: `tb_slab_land_${fl.levelNum}`,
      minX: originX + landX - 1.25,
      maxX: originX + landX + 1.25,
      minZ: originZ + landZ - 0.9,
      maxZ: originZ + landZ + 0.9,
      minY: fl.y - slabH,
      topY: fl.y,
    });

    // 9 Anak tangga dari floor sebelumnya (prevY = fl.y - 3.2) naik ke fl.y (kenaikan 0.355m/langkah = bisa langsung jalan naik!)
    const prevY = fl.y - 3.2;
    const stepCount = 9;
    const stairX = fl.stairSide === 'right' ? 4.25 : -4.25;
    for (let s = 0; s < stepCount; s++) {
      const stepTop = prevY + ((s + 1) / stepCount) * 3.2;
      const stepMinY = prevY + (s / stepCount) * 3.2 - 0.1;
      const tPos = s / (stepCount - 1);
      const stepZ = fl.stairSide === 'right' ? -3.5 + tPos * 6.8 : 3.5 - tPos * 6.8;

      const stepMesh = MeshBuilder.CreateBox(
        `tbStep_${fl.levelNum}_${s}`,
        { width: 2.25, height: 0.36, depth: 0.95 },
        scene,
      );
      stepMesh.position = new Vector3(stairX, stepTop - 0.18, stepZ);
      stepMesh.material = stairMat;
      stepMesh.parent = root;

      platforms.push({
        id: `tb_step_${fl.levelNum}_${s}`,
        minX: originX + stairX - 1.12,
        maxX: originX + stairX + 1.12,
        minZ: originZ + stepZ - 0.5,
        maxZ: originZ + stepZ + 0.5,
        minY: Math.max(0, stepMinY),
        topY: stepTop,
      });
    }

    // Lampu gantung ruangan + meja pameran di setiap lantai
    const lamp = MeshBuilder.CreateBox(`tbLamp_${fl.levelNum}`, { width: 1.6, height: 0.12, depth: 0.45 }, scene);
    lamp.position = new Vector3(0, fl.y - 0.35, 0);
    lamp.material = mat(scene, `tbLampM_${fl.levelNum}`, '#FEF9C3', '#FACC15');
    lamp.parent = root;

    if (fl.levelNum < 5) {
      // Koin bonus di ruang dalam lantai 2, 3, 4
      hotspots.push(
        buildCoinPickup(
          scene,
          `coin_${islandSlug}_tb_f${fl.levelNum}`,
          `coin_${islandSlug}_tb_f${fl.levelNum}`,
          originX + (fl.stairSide === 'right' ? -1.4 : 1.4),
          fl.y + 0.95,
          originZ,
          animatedMeshes,
        ),
      );
    }
  });

  // Perabot interior Lantai 1 (Meja Galeri Lobby) & Lantai 4 (Teleskop Mini)
  const lobbyDesk = MeshBuilder.CreateBox(`tbDesk1_${islandSlug}`, { width: 2.2, height: 0.9, depth: 1.0 }, scene);
  lobbyDesk.position = new Vector3(-1.8, 0.45, 0);
  lobbyDesk.material = frameMat;
  lobbyDesk.parent = root;

  // Parapet pengaman atap & Kunci Puncak Menara Tinggi
  const parapetH = 0.85;
  const parSides: [number, number, number, number][] = [
    [0, -5.8, 12.0, 0.35],
    [0, 5.8, 12.0, 0.35],
    [-5.8, 0, 0.35, 12.0],
    [5.8, 0, 0.35, 12.0],
  ];
  parSides.forEach(([px, pz, pw, pd], idx) => {
    const par = MeshBuilder.CreateBox(`tbPar_${idx}`, { width: pw, height: parapetH, depth: pd }, scene);
    par.position = new Vector3(px, 12.8 + parapetH / 2, pz);
    par.material = frameMat;
    par.parent = root;
    platforms.push({
      id: `tb_par_${idx}`,
      minX: originX + px - pw / 2,
      maxX: originX + px + pw / 2,
      minZ: originZ + pz - pd / 2,
      maxZ: originZ + pz + pd / 2,
      minY: 12.75,
      topY: 12.8 + parapetH,
    });
  });

  const isEng = islandSlug === 'english-island';
  // Kunci Peta & Koin Hadiah di Atap Gedung Tinggi!
  hotspots.push(
    buildKeyPickup(
      scene,
      `key_${islandSlug}_tallbldg`,
      `key_${islandSlug}_tallbldg`,
      isEng ? 'Tall Building Rooftop Key' : 'Kunci Atap Gedung Tinggi',
      originX + 1.2,
      13.85,
      originZ,
      animatedMeshes,
      isEng,
    ),
  );
  hotspots.push(
    buildCoinPickup(
      scene,
      `coin_${islandSlug}_tb_roof`,
      `coin_${islandSlug}_tb_roof`,
      originX - 1.5,
      13.75,
      originZ + 2.2,
      animatedMeshes,
      isEng,
    ),
  );

  const bSign = makeSignPlane(
    scene,
    `tbSign_${islandSlug}`,
    isEng ? '5-STORY TOWER · ENTER & CLIMB' : 'GEDUNG BERTINGKAT · MASUK & NAIK ATAP',
    '#1E3A8A',
    '#FEF08A',
    4.8,
    0.9,
  );
  bSign.position = new Vector3(0, 15.2, 0);
  bSign.parent = root;

  hotspots.push({
    id: `tall_building_${islandSlug}`,
    kind: 'tall_building',
    label: isEng ? '5-Story Adventure Building (Enterable)' : 'Gedung Petualang 5 Tingkat (Bisa Dimasuki)',
    sublabel: isEng
      ? 'Walk inside the ground entrance and climb the stairs to the rooftop!'
      : 'Jalan masuk lewat gerbang lantai 1 lalu ikuti tangga naik sampai ke puncak atap!',
    position: new Vector3(originX, 0, originZ - 6.8),
    radius: 3.4,
    mesh: root,
  });
}

interface EnterableHouseOptions {
  houseId: string;
  originX: number;
  originZ: number;
  wallHex: string;
  roofHex: string;
  trimHex: string;
  rugHex: string;
  signTitle: string;
  signBgHex: string;
  signTextHex?: string;
  isStudyHouse?: boolean;
  isEng?: boolean;
}

function buildEnterableHouse(
  scene: Scene,
  islandSlug: string,
  opts: EnterableHouseOptions,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
) {
  const { houseId, originX, originZ, wallHex, roofHex, trimHex, rugHex, signTitle, signBgHex, signTextHex, isStudyHouse, isEng } = opts;
  const root = new TransformNode(`${houseId}_root_${islandSlug}`, scene);
  root.position = new Vector3(originX, 0, originZ);

  const wallMat = mat(scene, `${houseId}_wall_${islandSlug}`, wallHex);
  const roofMat = mat(scene, `${houseId}_roof_${islandSlug}`, roofHex);
  const trimMat = mat(scene, `${houseId}_trim_${islandSlug}`, trimHex);
  const floorMat = mat(scene, `${houseId}_floor_${islandSlug}`, '#D97706');
  const rugMat = mat(scene, `${houseId}_rug_${islandSlug}`, rugHex);
  const woodMat = mat(scene, `${houseId}_wood_${islandSlug}`, '#78350F');
  const glassMat = mat(scene, `${houseId}_glass_${islandSlug}`, '#BAE6FD', '#38BDF8', 0.25);
  const lampMat = mat(scene, `${houseId}_lamp_${islandSlug}`, '#FEF9C3', '#FDE047');

  const floor = MeshBuilder.CreateBox(`${houseId}_floor_${islandSlug}`, { width: 7.0, height: 0.12, depth: 6.0 }, scene);
  floor.position.y = 0.03;
  floor.material = floorMat;
  floor.receiveShadows = true;
  floor.parent = root;

  const rug = MeshBuilder.CreateBox(`${houseId}_rug_${islandSlug}`, { width: 1.9, height: 0.03, depth: 3.4 }, scene);
  rug.position.y = 0.095;
  rug.material = rugMat;
  rug.isPickable = false;
  rug.parent = root;

  // Side walls X = ±3.25 with bright windows
  [-3.25, 3.25].forEach((wx, wi) => {
    for (const wz of [-2.0, 2.0]) {
      const pil = MeshBuilder.CreateBox(`${houseId}_spil_${wi}_${wz}`, { width: 0.36, height: 3.1, depth: 1.8 }, scene);
      pil.position = new Vector3(wx, 1.55, wz);
      pil.material = wallMat;
      pil.parent = root;
      shadow.addShadowCaster(pil);
    }
    const win = MeshBuilder.CreateBox(`${houseId}_swin_${wi}`, { width: 0.14, height: 1.85, depth: 2.2 }, scene);
    win.position = new Vector3(wx, 1.65, 0);
    win.material = glassMat;
    win.isPickable = false;
    win.parent = root;

    const sill = MeshBuilder.CreateBox(`${houseId}_ssill_${wi}`, { width: 0.38, height: 0.72, depth: 2.2 }, scene);
    sill.position = new Vector3(wx, 0.36, 0);
    sill.material = wallMat;
    sill.parent = root;

    platforms.push({
      id: `${houseId}_swall_${wi}`,
      minX: originX + wx - 0.24,
      maxX: originX + wx + 0.24,
      minZ: originZ - 2.95,
      maxZ: originZ + 2.95,
      minY: 0,
      topY: 3.25,
    });
  });

  // Front (-Z) & Back (+Z) walls with 2.2m open doorway & porch lamp
  [-2.75, 2.75].forEach((wz, fi) => {
    [-2.2, 2.2].forEach((px, pi) => {
      const pil = MeshBuilder.CreateBox(`${houseId}_fpil_${fi}_${pi}`, { width: 2.2, height: 3.1, depth: 0.36 }, scene);
      pil.position = new Vector3(px, 1.55, wz);
      pil.material = wallMat;
      pil.parent = root;
      shadow.addShadowCaster(pil);

      platforms.push({
        id: `${houseId}_fpil_${fi}_${pi}`,
        minX: originX + px - 1.1,
        maxX: originX + px + 1.1,
        minZ: originZ + wz - 0.22,
        maxZ: originZ + wz + 0.22,
        minY: 0,
        topY: 3.25,
      });
    });

    const lintel = MeshBuilder.CreateBox(`${houseId}_lint_${fi}`, { width: 2.3, height: 0.72, depth: 0.36 }, scene);
    lintel.position = new Vector3(0, 2.74, wz);
    lintel.material = wallMat;
    lintel.parent = root;

    const dFrame = MeshBuilder.CreateBox(`${houseId}_dframe_${fi}`, { width: 2.35, height: 0.14, depth: 0.5 }, scene);
    dFrame.position = new Vector3(0, 2.38, wz);
    dFrame.material = trimMat;
    dFrame.parent = root;

    const porchLantern = MeshBuilder.CreateBox(`${houseId}_lantern_${fi}`, { width: 0.28, height: 0.34, depth: 0.22 }, scene);
    porchLantern.position = new Vector3(1.38, 2.25, wz + (wz < 0 ? -0.24 : 0.24));
    porchLantern.material = lampMat;
    porchLantern.isPickable = false;
    porchLantern.parent = root;

    platforms.push({
      id: `${houseId}_lintel_${fi}`,
      minX: originX - 1.15,
      maxX: originX + 1.15,
      minZ: originZ + wz - 0.22,
      maxZ: originZ + wz + 0.22,
      minY: 2.35,
      topY: 3.25,
    });
  });

  // Pitched dual-slope roof
  [-1.78, 1.78].forEach((rx, ri) => {
    const slope = MeshBuilder.CreateBox(`${houseId}_rslope_${ri}`, { width: 4.15, height: 0.22, depth: 6.5 }, scene);
    slope.position = new Vector3(rx, 3.68, 0);
    slope.rotation.z = ri === 0 ? 0.44 : -0.44;
    slope.material = roofMat;
    slope.parent = root;
    shadow.addShadowCaster(slope);
  });
  const ridge = MeshBuilder.CreateBox(`${houseId}_ridge`, { width: 0.42, height: 0.32, depth: 6.6 }, scene);
  ridge.position = new Vector3(0, 4.46, 0);
  ridge.material = trimMat;
  ridge.parent = root;

  platforms.push({
    id: `${houseId}_roof_cap`,
    minX: originX - 3.6,
    maxX: originX + 3.6,
    minZ: originZ - 3.1,
    maxZ: originZ + 3.1,
    minY: 3.05,
    topY: 4.5,
  });

  // Interior Lamp & Cozy Furniture (center aisle X ∈ [-0.95, +0.95] open to walk through!)
  const ceilLamp = MeshBuilder.CreateBox(`${houseId}_clamp`, { width: 1.2, height: 0.12, depth: 0.7 }, scene);
  ceilLamp.position = new Vector3(0, 3.1, 0);
  ceilLamp.material = lampMat;
  ceilLamp.isPickable = false;
  ceilLamp.parent = root;

  // Left: Study Desk + Laptop + Book + Bookshelf
  const desk = MeshBuilder.CreateBox(`${houseId}_desk`, { width: 1.25, height: 0.85, depth: 1.9 }, scene);
  desk.position = new Vector3(-2.15, 0.425, -0.5);
  desk.material = woodMat;
  desk.parent = root;
  const laptop = MeshBuilder.CreateBox(`${houseId}_laptop`, { width: 0.42, height: 0.32, depth: 0.55 }, scene);
  laptop.position = new Vector3(-2.15, 1.0, -0.5);
  laptop.material = mat(scene, `${houseId}_lapmat_${islandSlug}`, '#38BDF8', '#0EA5E9');
  laptop.parent = root;
  platforms.push({
    id: `${houseId}_desk_col`,
    minX: originX - 2.8,
    maxX: originX - 1.5,
    minZ: originZ - 1.45,
    maxZ: originZ + 0.45,
    minY: 0,
    topY: 0.95,
  });

  const shelf = MeshBuilder.CreateBox(`${houseId}_shelf`, { width: 0.72, height: 2.15, depth: 1.35 }, scene);
  shelf.position = new Vector3(-2.55, 1.075, 1.45);
  shelf.material = woodMat;
  shelf.parent = root;
  const shelfBooks = MeshBuilder.CreateBox(`${houseId}_sbooks`, { width: 0.48, height: 0.42, depth: 1.1 }, scene);
  shelfBooks.position = new Vector3(-2.45, 1.25, 1.45);
  shelfBooks.material = trimMat;
  shelfBooks.parent = root;
  platforms.push({
    id: `${houseId}_shelf_col`,
    minX: originX - 2.95,
    maxX: originX - 2.15,
    minZ: originZ + 0.75,
    maxZ: originZ + 2.15,
    minY: 0,
    topY: 2.2,
  });

  // Right: Cozy Bed + Blanket + Pillow
  const bed = MeshBuilder.CreateBox(`${houseId}_bed`, { width: 1.65, height: 0.55, depth: 2.1 }, scene);
  bed.position = new Vector3(2.1, 0.275, -0.7);
  bed.material = trimMat;
  bed.parent = root;
  const pillow = MeshBuilder.CreateBox(`${houseId}_pillow`, { width: 1.2, height: 0.18, depth: 0.55 }, scene);
  pillow.position = new Vector3(2.1, 0.63, -1.45);
  pillow.material = mat(scene, `${houseId}_pilmat_${islandSlug}`, '#FFFFFF');
  pillow.parent = root;
  platforms.push({
    id: `${houseId}_bed_col`,
    minX: originX + 1.25,
    maxX: originX + 2.95,
    minZ: originZ - 1.75,
    maxZ: originZ + 0.35,
    minY: 0,
    topY: 0.65,
  });

  // Right rear: Lounge Sofa
  const sofa = MeshBuilder.CreateBox(`${houseId}_sofa`, { width: 1.05, height: 0.68, depth: 1.4 }, scene);
  sofa.position = new Vector3(2.25, 0.34, 1.35);
  sofa.material = rugMat;
  sofa.parent = root;
  platforms.push({
    id: `${houseId}_sofa_col`,
    minX: originX + 1.7,
    maxX: originX + 2.8,
    minZ: originZ + 0.65,
    maxZ: originZ + 2.05,
    minY: 0,
    topY: 0.72,
  });

  const sign = makeSignPlane(
    scene,
    `${houseId}_sign`,
    signTitle,
    signBgHex,
    signTextHex || '#FFFFFF',
    4.2,
    0.8,
  );
  sign.position = new Vector3(0, 5.2, 0);
  sign.parent = root;

  // Indoor Bonus Coin so entering every house rewards exploration
  hotspots.push(
    buildCoinPickup(
      scene,
      `coin_${islandSlug}_indoor_${houseId}`,
      `coin_${islandSlug}_indoor_${houseId}`,
      originX,
      0.95,
      originZ + 0.85,
      animatedMeshes,
      isEng,
    ),
  );

  if (isStudyHouse) {
    hotspots.push({
      id: `personal_study_house_${islandSlug}`,
      kind: 'study_house',
      label: isEng ? 'Personal Study House' : 'Rumah Belajar Pribadi',
      sublabel: isEng
        ? 'Walk inside to your Study Desk & press [E] to open your Study Missions!'
        : 'Masuk lewat pintu lalu tekan [E] di Meja Belajar untuk membuka Daftar Misi!',
      position: new Vector3(originX - 1.15, 0, originZ - 0.5),
      radius: 2.3,
      autoOpenOnEnter: false,
      mesh: root,
    });
  }
}

function buildEducationOfficeBuilding(
  scene: Scene,
  islandSlug: string,
  originX: number,
  originZ: number,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  npcRigs: AvatarRig[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  isEng = false,
) {
  // Gedung Tinggi Kantor Pendidikan (4 Lantai Dalam + Dek Atap, Bisa Dimasuki & Ada Staf Bekerja di Dalam!)
  const root = new TransformNode(`eduOffice_${islandSlug}`, scene);
  root.position = new Vector3(originX, 0, originZ);

  const eoCol = getIslandVisualTheme(islandSlug).eduOfficeColors;
  const wallMat = mat(scene, `eoWall_${islandSlug}`, '#F8FAFC');
  const frameMat = mat(scene, `eoFrame_${islandSlug}`, eoCol.frame);
  const navyMat = mat(scene, `eoNavy_${islandSlug}`, eoCol.navy);
  const goldMat = mat(scene, `eoGold_${islandSlug}`, '#F59E0B');
  const glassMat = mat(scene, `eoGlass_${islandSlug}`, eoCol.glass, eoCol.frame, 0.24);
  const deskWood = mat(scene, `eoDesk_${islandSlug}`, '#92400E');
  const screenMat = mat(scene, `eoScreen_${islandSlug}`, '#0EA5E9', '#38BDF8');
  const chairMat = mat(scene, `eoChair_${islandSlug}`, '#334155');
  const stairMat = mat(scene, `eoStair_${islandSlug}`, '#64748B');
  const floorMats = [
    mat(scene, `eoFl1_${islandSlug}`, '#E2E8F0'),
    mat(scene, `eoFl2_${islandSlug}`, '#E0F2FE'),
    mat(scene, `eoFl3_${islandSlug}`, '#ECFDF5'),
    mat(scene, `eoFl4_${islandSlug}`, '#FEF3C7'),
  ];

  // Ground Lobby Base Slab
  const groundFloor = MeshBuilder.CreateBox(`eoBase_${islandSlug}`, { width: 12.8, height: 0.16, depth: 11.6 }, scene);
  groundFloor.position.y = 0.04;
  groundFloor.material = floorMats[0];
  groundFloor.receiveShadows = true;
  groundFloor.parent = root;

  // Side walls X = ±5.95 with wide bright glass windows
  [-5.95, 5.95].forEach((wx, wi) => {
    for (const wz of [-4.6, 4.6]) {
      const col = MeshBuilder.CreateBox(`eoSCol_${wi}_${wz}`, { width: 0.52, height: 10.2, depth: 2.0 }, scene);
      col.position = new Vector3(wx, 5.1, wz);
      col.material = wallMat;
      col.parent = root;
      shadow.addShadowCaster(col);
    }

    const glass = MeshBuilder.CreateBox(`eoSGlass_${wi}`, { width: 0.16, height: 9.6, depth: 7.2 }, scene);
    glass.position = new Vector3(wx, 4.95, 0);
    glass.material = glassMat;
    glass.isPickable = false;
    glass.parent = root;

    // Horizontal teal architectural fascia bands per story
    for (const bandY of [3.25, 6.45, 9.65]) {
      const band = MeshBuilder.CreateBox(`eoBand_${wi}_${bandY}`, { width: 0.58, height: 0.28, depth: 11.4 }, scene);
      band.position = new Vector3(wx, bandY, 0);
      band.material = frameMat;
      band.parent = root;
    }

    platforms.push({
      id: `eo_sidewall_${wi}`,
      minX: originX + wx - 0.28,
      maxX: originX + wx + 0.28,
      minZ: originZ - 5.6,
      maxZ: originZ + 5.6,
      minY: 0,
      topY: 10.6,
    });
  });

  // Front (-Z) & Back (+Z) Curtain Walls with Wide Open 4.4m Ground Lobby Doors
  [-5.45, 5.45].forEach((wz, fi) => {
    [-4.2, 4.2].forEach((px, pi) => {
      const pil = MeshBuilder.CreateBox(`eoFPil_${fi}_${pi}`, { width: 3.9, height: 10.2, depth: 0.5 }, scene);
      pil.position = new Vector3(px, 5.1, wz);
      pil.material = wallMat;
      pil.parent = root;
      shadow.addShadowCaster(pil);

      platforms.push({
        id: `eo_fpil_${fi}_${pi}`,
        minX: originX + px - 1.95,
        maxX: originX + px + 1.95,
        minZ: originZ + wz - 0.28,
        maxZ: originZ + wz + 0.28,
        minY: 0,
        topY: 10.6,
      });
    });

    const doorCanopy = MeshBuilder.CreateBox(`eoDoorCan_${fi}`, { width: 4.8, height: 0.45, depth: 0.9 }, scene);
    doorCanopy.position = new Vector3(0, 3.15, wz);
    doorCanopy.material = goldMat;
    doorCanopy.parent = root;

    const upperGlass = MeshBuilder.CreateBox(`eoUGlass_${fi}`, { width: 4.5, height: 6.4, depth: 0.16 }, scene);
    upperGlass.position = new Vector3(0, 6.6, wz);
    upperGlass.material = glassMat;
    upperGlass.isPickable = false;
    upperGlass.parent = root;

    platforms.push({
      id: `eo_upwall_${fi}`,
      minX: originX - 2.25,
      maxX: originX + 2.25,
      minZ: originZ + wz - 0.28,
      maxZ: originZ + wz + 0.28,
      minY: 3.1,
      topY: 10.6,
    });
  });

  // Floors 2, 3, and Rooftop Terrace (y = 3.2, 6.4, 9.6) + Smooth 9-Step Indoor Staircases
  const floors = [
    { levelNum: 2, y: 3.2, stairSide: 'right' as const },
    { levelNum: 3, y: 6.4, stairSide: 'left' as const },
    { levelNum: 4, y: 9.6, stairSide: 'right' as const },
  ];

  floors.forEach((fl, fi) => {
    const slabH = 0.24;
    const fMat = floorMats[fi + 1];
    const mainW = 8.9;
    const mainCx = fl.stairSide === 'right' ? -1.25 : 1.25;

    const mainSlab = MeshBuilder.CreateBox(`eoMainSlab_${fl.levelNum}`, { width: mainW, height: slabH, depth: 10.4 }, scene);
    mainSlab.position = new Vector3(mainCx, fl.y - slabH / 2, 0);
    mainSlab.material = fMat;
    mainSlab.receiveShadows = true;
    mainSlab.parent = root;

    platforms.push({
      id: `eo_slab_main_${fl.levelNum}`,
      minX: originX + mainCx - mainW / 2,
      maxX: originX + mainCx + mainW / 2,
      minZ: originZ - 5.2,
      maxZ: originZ + 5.2,
      minY: fl.y - slabH,
      topY: fl.y,
    });

    const landX = fl.stairSide === 'right' ? 4.4 : -4.4;
    const landZ = fl.stairSide === 'right' ? 4.2 : -4.2;
    const landSlab = MeshBuilder.CreateBox(`eoLandSlab_${fl.levelNum}`, { width: 2.5, height: slabH, depth: 1.9 }, scene);
    landSlab.position = new Vector3(landX, fl.y - slabH / 2, landZ);
    landSlab.material = fMat;
    landSlab.receiveShadows = true;
    landSlab.parent = root;

    platforms.push({
      id: `eo_slab_land_${fl.levelNum}`,
      minX: originX + landX - 1.25,
      maxX: originX + landX + 1.25,
      minZ: originZ + landZ - 0.95,
      maxZ: originZ + landZ + 0.95,
      minY: fl.y - slabH,
      topY: fl.y,
    });

    const prevY = fl.y - 3.2;
    const stepCount = 9;
    const stairX = fl.stairSide === 'right' ? 4.4 : -4.4;
    for (let s = 0; s < stepCount; s++) {
      const stepTop = prevY + ((s + 1) / stepCount) * 3.2;
      const stepMinY = prevY + (s / stepCount) * 3.2 - 0.1;
      const tPos = s / (stepCount - 1);
      const stepZ = fl.stairSide === 'right' ? -3.3 + tPos * 6.4 : 3.3 - tPos * 6.4;

      const stepMesh = MeshBuilder.CreateBox(`eoStep_${fl.levelNum}_${s}`, { width: 2.25, height: 0.36, depth: 0.92 }, scene);
      stepMesh.position = new Vector3(stairX, stepTop - 0.18, stepZ);
      stepMesh.material = stairMat;
      stepMesh.parent = root;

      platforms.push({
        id: `eo_step_${fl.levelNum}_${s}`,
        minX: originX + stairX - 1.12,
        maxX: originX + stairX + 1.12,
        minZ: originZ + stepZ - 0.48,
        maxZ: originZ + stepZ + 0.48,
        minY: Math.max(0, stepMinY),
        topY: stepTop,
      });
    }

    const lamp = MeshBuilder.CreateBox(`eoLamp_${fl.levelNum}`, { width: 2.0, height: 0.1, depth: 0.5 }, scene);
    lamp.position = new Vector3(0, fl.y - 0.32, 0);
    lamp.material = mat(scene, `eoLampM_${fl.levelNum}`, '#FEF9C3', '#FACC15');
    lamp.parent = root;
  });

  // Helper to build an Office Desk + Glowing Computer Monitor + Chair
  const buildOfficeWorkstation = (tag: string, lx: number, ly: number, lz: number, rotY: number) => {
    const ws = new TransformNode(`eoWS_${tag}`, scene);
    ws.position = new Vector3(lx, ly, lz);
    ws.rotation.y = rotY;
    ws.parent = root;

    const top = MeshBuilder.CreateBox(`eoWT_${tag}`, { width: 1.9, height: 0.1, depth: 0.95 }, scene);
    top.position.y = 0.78;
    top.material = deskWood;
    top.parent = ws;

    for (const dx of [-0.82, 0.82]) {
      const leg = MeshBuilder.CreateBox(`eoWL_${tag}_${dx}`, { width: 0.12, height: 0.75, depth: 0.82 }, scene);
      leg.position = new Vector3(dx, 0.375, 0);
      leg.material = chairMat;
      leg.parent = ws;
    }

    const monStand = MeshBuilder.CreateBox(`eoWMS_${tag}`, { width: 0.18, height: 0.25, depth: 0.18 }, scene);
    monStand.position = new Vector3(0, 0.95, 0.15);
    monStand.material = chairMat;
    monStand.parent = ws;

    const monitor = MeshBuilder.CreateBox(`eoWM_${tag}`, { width: 0.75, height: 0.48, depth: 0.08 }, scene);
    monitor.position = new Vector3(0, 1.24, 0.15);
    monitor.material = screenMat;
    monitor.parent = ws;

    const keyboard = MeshBuilder.CreateBox(`eoWK_${tag}`, { width: 0.48, height: 0.05, depth: 0.22 }, scene);
    keyboard.position = new Vector3(0, 0.85, -0.15);
    keyboard.material = wallMat;
    keyboard.parent = ws;

    const chair = MeshBuilder.CreateBox(`eoWC_${tag}`, { width: 0.54, height: 0.52, depth: 0.52 }, scene);
    chair.position = new Vector3(0, 0.26, -0.78);
    chair.material = chairMat;
    chair.parent = ws;
  };

  // Floor 1 Furniture: Reception Counter + Bookshelf + Visitor Bench
  buildOfficeWorkstation('f1_reception', -1.8, 0, 1.5, Math.PI);
  const f1Shelf = MeshBuilder.CreateBox(`eoF1Shelf_${islandSlug}`, { width: 0.55, height: 2.3, depth: 2.8 }, scene);
  f1Shelf.position = new Vector3(-5.15, 1.15, 0.6);
  f1Shelf.material = deskWood;
  f1Shelf.parent = root;

  // Floor 2 Furniture: Curriculum Desk + Wall Whiteboard
  buildOfficeWorkstation('f2_deskA', -2.6, 3.2, -1.8, 0);
  buildOfficeWorkstation('f2_deskB', -2.6, 3.2, 2.0, Math.PI);
  const f2Board = MeshBuilder.CreateBox(`eoF2Board_${islandSlug}`, { width: 0.18, height: 1.5, depth: 3.2 }, scene);
  f2Board.position = new Vector3(-5.35, 4.9, 0);
  f2Board.material = mat(scene, `eoF2BoardM_${islandSlug}`, '#FFFFFF', '#E0F2FE');
  f2Board.parent = root;

  // Floor 3 Furniture: Long Meeting Table + Presentation Screen
  const f3Table = MeshBuilder.CreateBox(`eoF3Table_${islandSlug}`, { width: 2.2, height: 0.78, depth: 4.2 }, scene);
  f3Table.position = new Vector3(-1.4, 6.4 + 0.39, 0);
  f3Table.material = deskWood;
  f3Table.parent = root;
  const f3Board = MeshBuilder.CreateBox(`eoF3Board_${islandSlug}`, { width: 3.4, height: 1.5, depth: 0.16 }, scene);
  f3Board.position = new Vector3(-1.4, 8.1, 4.9);
  f3Board.material = mat(scene, `eoF3BoardM_${islandSlug}`, '#FFFFFF', '#ECFDF5');
  f3Board.parent = root;

  // Rooftop Parapet, Flag Mast & Coin Reward
  const parH = 0.82;
  const parSides: [number, number, number, number][] = [
    [0, -5.5, 12.2, 0.32],
    [0, 5.5, 12.2, 0.32],
    [-5.95, 0, 0.32, 11.2],
    [5.95, 0, 0.32, 11.2],
  ];
  parSides.forEach(([px, pz, pw, pd], idx) => {
    const par = MeshBuilder.CreateBox(`eoPar_${idx}`, { width: pw, height: parH, depth: pd }, scene);
    par.position = new Vector3(px, 9.6 + parH / 2, pz);
    par.material = navyMat;
    par.parent = root;
    platforms.push({
      id: `eo_par_${idx}`,
      minX: originX + px - pw / 2,
      maxX: originX + px + pw / 2,
      minZ: originZ + pz - pd / 2,
      maxZ: originZ + pz + pd / 2,
      minY: 9.55,
      topY: 9.6 + parH,
    });
  });

  const eoSign = makeSignPlane(
    scene,
    `eoSign_${islandSlug}`,
    isEng ? 'EDUCATION OFFICE · STAFF WORKING INSIDE' : 'GEDUNG KANTOR PENDIDIKAN · STAF BEKERJA',
    eoCol.signBg,
    '#FEF08A',
    5.4,
    0.92,
  );
  eoSign.position = new Vector3(0, 12.2, 0);
  eoSign.parent = root;

  const mast = MeshBuilder.CreateCylinder(`eoMast_${islandSlug}`, { diameter: 0.12, height: 3.4, tessellation: 8 }, scene);
  mast.position = new Vector3(-4.2, 11.3, 4.0);
  mast.material = wallMat;
  mast.parent = root;
  const flag = MeshBuilder.CreateBox(`eoFlag_${islandSlug}`, { width: 1.5, height: 0.85, depth: 0.06 }, scene);
  flag.position = new Vector3(-3.45, 12.55, 4.0);
  flag.material = navyMat;
  flag.parent = root;

  hotspots.push(
    buildCoinPickup(
      scene,
      `coin_${islandSlug}_eo_roof`,
      `coin_${islandSlug}_eo_roof`,
      originX - 1.2,
      10.55,
      originZ - 1.5,
      animatedMeshes,
      isEng,
    ),
  );

  // 6 Animated Working NPCs Inside the Education Office Building (Floors 1, 2, 3)!
  const eoShirts = getIslandVisualTheme(islandSlug).eduStaffShirts;
  const workerConfigs: {
    id: string;
    name: string;
    role: string;
    gender: 'male' | 'female';
    shirt: string;
    pants: string;
    hair: string;
    x: number;
    y: number;
    z: number;
    ry: number;
    mode: 'type' | 'present' | 'walk_f1';
  }[] = [
    {
      id: `eo_npc_1_${islandSlug}`,
      name: isEng ? 'Admin Dina' : 'Staf TU Dina',
      role: isEng ? 'Typing · Front Desk' : 'Mengetik · Pelayanan TU',
      gender: 'female',
      shirt: eoShirts[0],
      pants: '#1E293B',
      hair: '#1E293B',
      x: originX - 1.8,
      y: 0,
      z: originZ + 2.28,
      ry: Math.PI,
      mode: 'type',
    },
    {
      id: `eo_npc_2_${islandSlug}`,
      name: isEng ? 'Clerk Budi' : 'Staf Arsip Budi',
      role: isEng ? 'Filing Documents' : 'Mengantar Berkas',
      gender: 'male',
      shirt: eoShirts[1],
      pants: '#0F172A',
      hair: '#0F172A',
      x: originX - 4.1,
      y: 0,
      z: originZ - 2.0,
      ry: 0,
      mode: 'walk_f1',
    },
    {
      id: `eo_npc_3_${islandSlug}`,
      name: isEng ? 'Analyst Sari' : 'Analis Sari',
      role: isEng ? 'Curriculum Desk' : 'Staf Kurikulum (Lt.2)',
      gender: 'female',
      shirt: eoShirts[2],
      pants: '#0F172A',
      hair: '#451A03',
      x: originX - 2.6,
      y: 3.2,
      z: originZ - 2.58,
      ry: 0,
      mode: 'type',
    },
    {
      id: `eo_npc_4_${islandSlug}`,
      name: isEng ? 'Supervisor Eko' : 'Pengawas Eko',
      role: isEng ? 'Reviewing Board' : 'Rapat Kurikulum (Lt.2)',
      gender: 'male',
      shirt: eoShirts[3],
      pants: '#1E293B',
      hair: '#1E293B',
      x: originX - 4.35,
      y: 3.2,
      z: originZ + 0.1,
      ry: -Math.PI / 2,
      mode: 'present',
    },
    {
      id: `eo_npc_5_${islandSlug}`,
      name: isEng ? 'Director Rina' : 'Kabid Rina',
      role: isEng ? 'Briefing Meeting' : 'Presentasi Program (Lt.3)',
      gender: 'female',
      shirt: eoShirts[4],
      pants: '#1E293B',
      hair: '#0F172A',
      x: originX - 1.4,
      y: 6.4,
      z: originZ + 3.6,
      ry: Math.PI,
      mode: 'present',
    },
    {
      id: `eo_npc_6_${islandSlug}`,
      name: isEng ? 'Planner Hadi' : 'Staf Data Hadi',
      role: isEng ? 'Taking Notes' : 'Mencatat Rapat (Lt.3)',
      gender: 'male',
      shirt: eoShirts[5],
      pants: '#0F172A',
      hair: '#451A03',
      x: originX - 2.95,
      y: 6.4,
      z: originZ - 0.3,
      ry: Math.PI / 2,
      mode: 'type',
    },
  ];

  const builtWorkers = workerConfigs.map((wc) => {
    const rig = buildAvatarRig(
      scene,
      wc.id,
      {
        gender: wc.gender,
        hairStyle: wc.gender === 'female' ? 'ponytail' : 'short',
        hairColor: wc.hair,
        shirtColor: wc.shirt,
        pantsColor: wc.pants,
        shoeColor: '#0F172A',
        skinColor: '#F3C6A5',
        accessory: wc.mode === 'present' ? 'glasses' : 'none',
        characterName: wc.name,
      },
      `${wc.name} · ${wc.role}`,
      shadow,
    );
    rig.root.position = new Vector3(wc.x, wc.y, wc.z);
    rig.root.rotation.y = wc.ry;
    npcRigs.push(rig);

    // Give Clerk Budi a visible blue folder/clipboard prop
    if (wc.mode === 'walk_f1') {
      const folder = MeshBuilder.CreateBox(`eoFolder_${islandSlug}`, { width: 0.3, height: 0.4, depth: 0.06 }, scene);
      folder.position = new Vector3(0.06, -0.32, 0.2);
      folder.material = navyMat;
      folder.parent = rig.rightArmPivot;
    }
    return { rig, cfg: wc };
  });

  customAnimators.push((dt, timeAcc) => {
    builtWorkers.forEach(({ rig, cfg }, idx) => {
      if (cfg.mode === 'type') {
        // Seated/leaning forward office typing pose
        rig.leftLegPivot.rotation.x = -1.25;
        rig.rightLegPivot.rotation.x = -1.25;
        rig.bodyGroup.position.y = -0.32;
        rig.leftArmPivot.rotation.x = -1.05 + Math.sin(timeAcc * 9.5 + idx) * 0.14;
        rig.rightArmPivot.rotation.x = -1.05 + Math.cos(timeAcc * 10.2 + idx) * 0.14;
        rig.headNode.rotation.x = 0.12 + Math.sin(timeAcc * 1.4 + idx) * 0.05;
      } else if (cfg.mode === 'present') {
        // Standing & gesturing toward whiteboard / conference room
        rig.leftArmPivot.rotation.x = -0.55 + Math.sin(timeAcc * 3.1 + idx) * 0.32;
        rig.rightArmPivot.rotation.x = -0.85 + Math.cos(timeAcc * 2.6 + idx) * 0.36;
        rig.headNode.rotation.y = Math.sin(timeAcc * 1.5 + idx) * 0.25;
      } else if (cfg.mode === 'walk_f1') {
        // Pacing steadily back & forth between Floor 1 archive shelf & reception desk
        const t = (Math.sin(timeAcc * 0.65) + 1) * 0.5; // 0..1
        const targetZ = originZ - 2.6 + t * 4.4;
        const velZ = Math.cos(timeAcc * 0.65);
        rig.root.position.set(originX - 4.15, 0, targetZ);
        rig.root.rotation.y = velZ >= 0 ? 0 : Math.PI;
        animateAvatarRig(rig, 'walk', dt);
      }
    });
  });

  const useNorthDoor = Math.hypot(originX, originZ - 6.6) <= Math.hypot(originX, originZ + 6.6);
  hotspots.push({
    id: `education_office_${islandSlug}`,
    kind: 'education_office',
    label: isEng ? 'Education Office Building · Staff Working Inside' : 'Gedung Kantor Pendidikan · Staf Sedang Bekerja',
    sublabel: isEng
      ? 'Walk inside the open lobby & climb stairs to visit staff working on Floors 1–3!'
      : 'Masuk lewat lobi lantai 1 dan naik tangga untuk melihat staf bekerja di lantai 1–3!',
    position: new Vector3(originX, 0, useNorthDoor ? originZ - 6.6 : originZ + 6.6),
    radius: 3.6,
    mesh: root,
  });
}

function buildMazeGarden(
  scene: Scene,
  islandSlug: string,
  originX: number,
  originZ: number,
  platforms: PlatformCollider[],
  hotspots: InteractiveHotspot[],
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
) {
  const layout = getMazeLayoutForIsland(islandSlug);
  const { size, cellSize, wallT, wallH, startCol, endCol, vWalls, hWalls, coinCells } = layout;
  const root = new TransformNode(`maze_${islandSlug}`, scene);
  root.position = new Vector3(originX, 0, originZ);

  const halfSpan = (size * cellSize) / 2;
  const baseSpan = size * cellSize + 1.4;

  const stoneMat = mat(scene, `mzFloor_${islandSlug}`, '#F1F5F9');
  const hedgePalette =
    size >= 7
      ? { hedge: '#14532D', trim: '#16A34A', flower: '#E11D48', flowerEm: '#FB7185' }
      : size === 6
        ? { hedge: '#166534', trim: '#22C55E', flower: '#F59E0B', flowerEm: '#FBBF24' }
        : { hedge: '#15803D', trim: '#22C55E', flower: '#F43F5E', flowerEm: '#FB7185' };
  const hedgeMat = mat(scene, `mzHedge_${islandSlug}`, hedgePalette.hedge);
  const topTrimMat = mat(scene, `mzTop_${islandSlug}`, hedgePalette.trim);
  const flowerMat = mat(scene, `mzFl_${islandSlug}`, hedgePalette.flower, hedgePalette.flowerEm);

  const gardenBase = MeshBuilder.CreateBox(
    `mzBase_${islandSlug}`,
    { width: baseSpan, height: 0.14, depth: baseSpan },
    scene,
  );
  gardenBase.position.y = 0.03;
  gardenBase.material = stoneMat;
  gardenBase.parent = root;
  gardenBase.receiveShadows = true;

  const addHedgeWall = (id: string, cx: number, cz: number, w: number, d: number) => {
    const hBox = MeshBuilder.CreateBox(`mzW_${id}`, { width: w, height: wallH, depth: d }, scene);
    hBox.position = new Vector3(cx, wallH / 2, cz);
    hBox.material = hedgeMat;
    hBox.parent = root;
    shadow.addShadowCaster(hBox);

    const cap = MeshBuilder.CreateBox(
      `mzWC_${id}`,
      { width: w + 0.07, height: 0.22, depth: d + 0.07 },
      scene,
    );
    cap.position = new Vector3(cx, wallH + 0.06, cz);
    cap.material = topTrimMat;
    cap.parent = root;

    const bud = MeshBuilder.CreateSphere(`mzFB_${id}`, { diameter: 0.28, segments: 5 }, scene);
    bud.position = new Vector3(cx, wallH + 0.24, cz);
    bud.material = flowerMat;
    bud.parent = root;

    platforms.push({
      id: `maze_wall_${id}`,
      minX: originX + cx - w / 2,
      maxX: originX + cx + w / 2,
      minZ: originZ + cz - d / 2,
      maxZ: originZ + cz + d / 2,
      minY: 0,
      topY: wallH + 0.3,
    });
  };

  // Dinding luar sekeliling labirin (kecuali celah Pintu AWAL di (startCol, size-1, S) & AKHIR di (endCol, 0, N))
  for (let c = 0; c < size; c++) {
    const cx = -halfSpan + (c + 0.5) * cellSize;
    if (c !== endCol) {
      addHedgeWall(`${islandSlug}_top_${c}`, cx, -halfSpan, cellSize + wallT, wallT);
    }
    if (c !== startCol) {
      addHedgeWall(`${islandSlug}_bot_${c}`, cx, halfSpan, cellSize + wallT, wallT);
    }
  }
  for (let r = 0; r < size; r++) {
    const cz = -halfSpan + (r + 0.5) * cellSize;
    addHedgeWall(`${islandSlug}_left_${r}`, -halfSpan, cz, wallT, cellSize + wallT);
    addHedgeWall(`${islandSlug}_right_${r}`, halfSpan, cz, wallT, cellSize + wallT);
  }

  // Dinding dalam vertikal (antara (c, r) dan (c+1, r))
  for (let r = 0; r < size; r++) {
    const cz = -halfSpan + (r + 0.5) * cellSize;
    for (let c = 0; c < size - 1; c++) {
      if (vWalls[r][c] === 1) {
        const wx = -halfSpan + (c + 1) * cellSize;
        addHedgeWall(`${islandSlug}_v_${r}_${c}`, wx, cz, wallT, cellSize + wallT * 0.4);
      }
    }
  }

  // Dinding dalam horizontal (antara (c, r) dan (c, r+1))
  for (let r = 0; r < size - 1; r++) {
    const wz = -halfSpan + (r + 1) * cellSize;
    for (let c = 0; c < size; c++) {
      if (hWalls[r][c] === 1) {
        const cx = -halfSpan + (c + 0.5) * cellSize;
        addHedgeWall(`${islandSlug}_h_${r}_${c}`, cx, wz, cellSize + wallT * 0.4, wallT);
      }
    }
  }

  // Gerbang AWAL (START) di (startCol, size-1) bagian selatan
  const startLocalX = -halfSpan + (startCol + 0.5) * cellSize;
  const startLocalZ = halfSpan + 0.4;
  const startPad = MeshBuilder.CreateBox(
    `mzStartPad_${islandSlug}`,
    { width: Math.min(2.2, cellSize - 0.1), height: 0.12, depth: 1.5 },
    scene,
  );
  startPad.position = new Vector3(startLocalX, 0.08, startLocalZ);
  startPad.material = mat(scene, `mzStartPadM_${islandSlug}`, '#10B981', '#059669');
  startPad.parent = root;

  const startArch = MeshBuilder.CreateTorus(
    `mzStartArch_${islandSlug}`,
    { diameter: Math.min(2.3, cellSize), thickness: 0.2, tessellation: 16 },
    scene,
  );
  startArch.position = new Vector3(startLocalX, 1.3, startLocalZ);
  startArch.material = mat(scene, `mzStartArchM_${islandSlug}`, '#22C55E', '#10B981');
  startArch.parent = root;

  const isEng = islandSlug === 'english-island';
  const startSign = makeSignPlane(
    scene,
    `mzStartSign_${islandSlug}`,
    isEng ? 'MAZE START' : `LABIRIN ${size}×${size} · AWAL`,
    '#065F46',
    '#FEF08A',
    3.6,
    0.75,
  );
  startSign.position = new Vector3(startLocalX, wallH + 0.9, startLocalZ);
  startSign.parent = root;

  hotspots.push({
    id: `maze_start_${islandSlug}`,
    kind: 'maze_start',
    label: isEng
      ? 'English Maze Start Gate'
      : `Gerbang Awal Labirin (${layout.difficultyLabel})`,
    sublabel: isEng
      ? `Enter the green gate to begin the ${size}x${size} Garden Maze challenge!`
      : `Tantangan ${size}×${size} berliku & penuh cabang buntu! Masuk untuk mulai.`,
    position: new Vector3(originX + startLocalX, 0, originZ + startLocalZ),
    radius: 2.0,
    autoOpenOnEnter: true,
    mesh: startArch,
  });

  // Gerbang AKHIR (FINISH) di (endCol, 0) bagian utara
  const endLocalX = -halfSpan + (endCol + 0.5) * cellSize;
  const endLocalZ = -halfSpan - 0.4;
  const endPad = MeshBuilder.CreateBox(
    `mzEndPad_${islandSlug}`,
    { width: Math.min(2.2, cellSize - 0.1), height: 0.12, depth: 1.5 },
    scene,
  );
  endPad.position = new Vector3(endLocalX, 0.08, endLocalZ);
  endPad.material = mat(scene, `mzEndPadM_${islandSlug}`, '#FACC15', '#EAB308');
  endPad.parent = root;

  const endArch = MeshBuilder.CreateTorus(
    `mzEndArch_${islandSlug}`,
    { diameter: Math.min(2.3, cellSize), thickness: 0.22, tessellation: 16 },
    scene,
  );
  endArch.position = new Vector3(endLocalX, 1.3, endLocalZ);
  endArch.material = mat(scene, `mzEndArchM_${islandSlug}`, '#FACC15', '#F59E0B');
  endArch.parent = root;

  const endSign = makeSignPlane(
    scene,
    `mzEndSign_${islandSlug}`,
    isEng ? 'MAZE EXIT · FINISH!' : 'AKHIR LABIRIN · FINISH!',
    '#92400E',
    '#FEF08A',
    3.8,
    0.78,
  );
  endSign.position = new Vector3(endLocalX, wallH + 0.9, endLocalZ);
  endSign.parent = root;

  hotspots.push({
    id: `maze_finish_${islandSlug}`,
    kind: 'maze_finish',
    label: isEng ? 'English Maze Finish Gate (FINISH)' : 'Gerbang Akhir Taman Labirin (FINISH)',
    sublabel: isEng
      ? 'Maze cleared! Claim bonus XP, Coins & Heart recovery.'
      : 'Selamat keluar dari labirin! Klaim bonus XP, Koin, dan pemulihan Hati.',
    position: new Vector3(originX + endLocalX, 0, originZ + endLocalZ),
    radius: 2.1,
    autoOpenOnEnter: true,
    mesh: endArch,
  });

  // 3 Koin Khusus di cabang buntu / jalur tersembunyi labirin
  coinCells.forEach(([mc, mr], idx) => {
    const cx = originX - halfSpan + (mc + 0.5) * cellSize;
    const cz = originZ - halfSpan + (mr + 0.5) * cellSize;
    const coin = MeshBuilder.CreateCylinder(
      `mzCoin_${islandSlug}_${idx}`,
      { diameter: 0.82, height: 0.2, tessellation: 14 },
      scene,
    );
    coin.rotation.x = Math.PI / 2;
    coin.position = new Vector3(cx, 0.95, cz);
    coin.material = mat(scene, `mzCoinM_${islandSlug}_${idx}`, '#FACC15', '#F59E0B');
    animatedMeshes.push({ mesh: coin, speed: 3.2, baseY: 0.95, spin: true });

    hotspots.push({
      id: `maze_coin_${islandSlug}_${idx + 1}`,
      kind: 'maze_coin',
      label: isEng ? `Maze Coin #${idx + 1}` : `Koin Labirin #${idx + 1}`,
      sublabel: isEng ? 'Touch to collect bonus maze coin!' : 'Sentuh untuk mengambil koin bonus labirin!',
      position: new Vector3(cx, 0.95, cz),
      radius: 1.5,
      itemId: `maze_coin_${islandSlug}_${idx + 1}`,
      mesh: coin,
    });
  });
}

function buildFishingPier(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  npcRigs: AvatarRig[],
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  movingActors: MovingWorldActor[],
  pierZones: PierZone[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  outwardAngle?: number,
): InteractiveHotspot {
  const pier = new TransformNode(`fishPier_${islandSlug}`, scene);
  const ry = outwardAngle ?? Math.atan2(x, z);
  const dirX = Math.sin(ry);
  const dirZ = Math.cos(ry);
  pier.position = new Vector3(x, 0, z);
  pier.rotation.y = ry;

  const isEng = islandSlug === 'english-island';
  const woodMat = mat(scene, `fpWood_${islandSlug}`, '#78350F');
  const wetWoodMat = mat(scene, `fpWetWood_${islandSlug}`, '#451A03');
  const plankMatA = mat(scene, `fpPlankA_${islandSlug}`, '#B45309');
  const plankMatB = mat(scene, `fpPlankB_${islandSlug}`, '#9A3412');
  const ropeMat = mat(scene, `fpRope_${islandSlug}`, '#D97706');

  // Wooden ramp from grass/sand onto the pier deck
  const ramp = MeshBuilder.CreateBox(`fpRamp_${islandSlug}`, { width: 3.4, height: 0.16, depth: 2.0 }, scene);
  ramp.position = new Vector3(0, 0.16, -0.75);
  ramp.rotation.x = -0.18;
  ramp.material = plankMatA;
  ramp.parent = pier;
  ramp.receiveShadows = true;

  // Main timber stringers running out over the shallow ocean
  const pierLen = 20.5;
  for (const sx of [-1.25, 1.25]) {
    const beam = MeshBuilder.CreateBox(`fpBeam_${sx}`, { width: 0.24, height: 0.26, depth: pierLen }, scene);
    beam.position = new Vector3(sx, 0.16, pierLen / 2);
    beam.material = woodMat;
    beam.parent = pier;
  }

  // Individual weathered wooden planks across the pier
  for (let pz = 0.3, pi = 0; pz <= pierLen; pz += 0.65, pi++) {
    const plank = MeshBuilder.CreateBox(`fpPlk_${pi}`, { width: 3.6, height: 0.14, depth: 0.54 }, scene);
    plank.position = new Vector3(0, 0.29, pz);
    plank.material = pi % 2 === 0 ? plankMatA : plankMatB;
    plank.parent = pier;
    plank.receiveShadows = true;
    shadow.addShadowCaster(plank);
  }

  // Deep timber stilts reaching down into the seabed + mooring bollards
  for (let pz = 0.5; pz <= pierLen; pz += 4.0) {
    for (const px of [-1.55, 1.55]) {
      const post = MeshBuilder.CreateCylinder(
        `fpPost_${px}_${pz}`,
        { diameter: 0.26, height: 2.45, tessellation: 8 },
        scene,
      );
      post.position = new Vector3(px, -0.35, pz);
      post.material = woodMat;
      post.parent = pier;
      shadow.addShadowCaster(post);

      const wetBand = MeshBuilder.CreateCylinder(
        `fpWet_${px}_${pz}`,
        { diameter: 0.29, height: 0.55, tessellation: 8 },
        scene,
      );
      wetBand.position = new Vector3(px, -0.78, pz);
      wetBand.material = wetWoodMat;
      wetBand.parent = pier;
    }
  }

  // Side wooden railings along beach & shallow shore (leaving the tip open for fishing)
  for (const rx of [-1.62, 1.62]) {
    const rail = MeshBuilder.CreateBox(`fpRail_${rx}`, { width: 0.12, height: 0.1, depth: 16.0 }, scene);
    rail.position = new Vector3(rx, 0.92, 8.5);
    rail.material = plankMatA;
    rail.parent = pier;
  }

  // Warm pier lantern on timber post near the tip
  const lanternPost = MeshBuilder.CreateCylinder(`fpLanP_${islandSlug}`, { diameter: 0.14, height: 2.35, tessellation: 8 }, scene);
  lanternPost.position = new Vector3(-1.45, 1.45, 19.6);
  lanternPost.material = woodMat;
  lanternPost.parent = pier;

  const lanternArm = MeshBuilder.CreateBox(`fpLanA_${islandSlug}`, { width: 0.65, height: 0.1, depth: 0.1 }, scene);
  lanternArm.position = new Vector3(-1.18, 2.55, 19.6);
  lanternArm.material = woodMat;
  lanternArm.parent = pier;

  const lanternGlow = MeshBuilder.CreateSphere(`fpLanG_${islandSlug}`, { diameter: 0.34, segments: 10 }, scene);
  lanternGlow.position = new Vector3(-0.92, 2.38, 19.6);
  lanternGlow.material = mat(scene, `fpLanGM_${islandSlug}`, '#FEF08A', '#F59E0B');
  lanternGlow.parent = pier;

  // Wooden stool & tackle box + bucket with caught fish next to the angler
  const stool = MeshBuilder.CreateBox(`fpStool_${islandSlug}`, { width: 0.85, height: 0.42, depth: 0.58 }, scene);
  stool.position = new Vector3(0.45, 0.56, 19.6);
  stool.material = woodMat;
  stool.parent = pier;
  shadow.addShadowCaster(stool);

  const bucket = MeshBuilder.CreateCylinder(
    `fpBucket_${islandSlug}`,
    { diameterTop: 0.68, diameterBottom: 0.5, height: 0.66, tessellation: 10 },
    scene,
  );
  bucket.position = new Vector3(-0.78, 0.68, 19.55);
  bucket.material = mat(scene, `fpBucketM_${islandSlug}`, '#0EA5E9');
  bucket.parent = pier;

  // Caught fish tails sticking out of the bucket
  for (const [fx, fz, fcol] of [
    [-0.86, 19.55, '#EF4444'],
    [-0.68, 19.6, '#F59E0B'],
  ] as [number, number, string][]) {
    const caughtTail = MeshBuilder.CreateCylinder(
      `fpBucketFish_${fx}`,
      { diameterTop: 0.24, diameterBottom: 0.08, height: 0.45, tessellation: 6 },
      scene,
    );
    caughtTail.position = new Vector3(fx, 1.06, fz);
    caughtTail.rotation.z = 0.22;
    caughtTail.material = mat(scene, `fpBF_${fx}`, fcol);
    caughtTail.parent = pier;
  }

  const tackleBox = MeshBuilder.CreateBox(`fpTackle_${islandSlug}`, { width: 0.65, height: 0.34, depth: 0.42 }, scene);
  tackleBox.position = new Vector3(1.25, 0.52, 19.1);
  tackleBox.material = mat(scene, `fpTackleM_${islandSlug}`, '#DC2626');
  tackleBox.parent = pier;

  const ropeCoil = MeshBuilder.CreateTorus(`fpRopeCoil_${islandSlug}`, { diameter: 0.58, thickness: 0.14, tessellation: 12 }, scene);
  ropeCoil.position = new Vector3(-1.15, 0.42, 18.2);
  ropeCoil.material = ropeMat;
  ropeCoil.parent = pier;

  // Seated NPC Angler (Pak Nelayan / Fisherman) at the edge of the pier over the water
  const angler = buildAvatarRig(
    scene,
    `npc_fisher_${islandSlug}`,
    {
      gender: 'male',
      hairStyle: 'short',
      hairColor: '#1E293B',
      shirtColor: '#0284C7',
      pantsColor: '#1E3A8A',
      shoeColor: '#78350F',
      skinColor: '#E5B28A',
      accessory: 'explorer_hat',
      characterName: isEng ? 'Fisherman' : 'Pak Nelayan',
    },
    isEng ? 'Fisherman · Fishing Pier' : 'Pak Nelayan · Memancing',
    shadow,
  );
  angler.root.parent = pier;
  angler.root.position = new Vector3(0.45, 0.48, 19.75);
  angler.bodyGroup.position.set(0, -0.14, 0);
  angler.leftLegPivot.rotation.x = -1.38;
  angler.rightLegPivot.rotation.x = -1.38;
  angler.leftArmPivot.rotation.x = -0.95;
  angler.rightArmPivot.rotation.x = -0.95;
  angler.namePlane.position.y = 2.6;
  npcRigs.push(angler);

  // Angled bamboo fishing rod extending from angler's hands out over the sea
  const rod = MeshBuilder.CreateCylinder(
    `fpRod_${islandSlug}`,
    { diameterTop: 0.035, diameterBottom: 0.09, height: 3.9, tessellation: 8 },
    scene,
  );
  rod.position = new Vector3(0.45, 1.72, 21.55);
  rod.rotation.x = 0.92;
  rod.material = mat(scene, `fpRodM_${islandSlug}`, '#F59E0B');
  rod.parent = pier;

  // Thin white fishing line dropping straight to the floating bobber on the sea surface
  const line = MeshBuilder.CreateCylinder(
    `fpLine_${islandSlug}`,
    { diameter: 0.02, height: 3.6, tessellation: 6 },
    scene,
  );
  line.position = new Vector3(0.45, 1.05, 23.1);
  line.material = mat(scene, `fpLineM_${islandSlug}`, '#FFFFFF', '#E2E8F0');
  line.parent = pier;

  // Red & white bobber resting right on the shallow sea surface (y = -0.72)
  const bobber = new TransformNode(`fpBob_${islandSlug}`, scene);
  bobber.position = new Vector3(0.45, -0.68, 23.1);
  bobber.parent = pier;

  const bobTop = MeshBuilder.CreateSphere(`fpBobT_${islandSlug}`, { diameter: 0.34, segments: 10 }, scene);
  bobTop.position.y = 0.06;
  bobTop.material = mat(scene, `fpBobTM_${islandSlug}`, '#EF4444', '#DC2626');
  bobTop.parent = bobber;

  const bobRing = MeshBuilder.CreateTorus(`fpBobR_${islandSlug}`, { diameter: 0.85, thickness: 0.04, tessellation: 16 }, scene);
  bobRing.position.y = -0.02;
  bobRing.material = mat(scene, `fpBobRM_${islandSlug}`, '#E0F2FE', '#BAE6FD', 0.72);
  bobRing.parent = bobber;
  animatedMeshes.push({ mesh: bobber, speed: 2.6, baseY: -0.68 });

  // 5 colorful 3D fish near the bobber, always facing toward the angler on the pier!
  const bobWorldX = x + dirX * 23.0;
  const bobWorldZ = z + dirZ * 23.0;
  const anglerWorldX = x + dirX * 19.75;
  const anglerWorldZ = z + dirZ * 19.75;
  const sideX = dirZ;
  const sideZ = -dirX;
  const fishSpecs = [
    { color: '#EF4444', offSide: -1.3, offOut: 0.4, spd: 1.5, ph: 0.0, size: 0.55 },
    { color: '#2563EB', offSide: 1.4, offOut: 0.8, spd: 1.25, ph: 1.4, size: 0.62 },
    { color: '#F59E0B', offSide: -0.4, offOut: 1.6, spd: 1.35, ph: 2.7, size: 0.58 },
    { color: '#38BDF8', offSide: 0.8, offOut: -0.3, spd: 1.7, ph: 4.1, size: 0.48 },
    { color: '#EC4899', offSide: 0.0, offOut: 2.1, spd: 1.45, ph: 5.2, size: 0.52 },
  ];
  fishSpecs.forEach((fs, fi) => {
    const fNode = new TransformNode(`fpSwimFish_${islandSlug}_${fi}`, scene);
    const body = MeshBuilder.CreateSphere(`fpFBody_${fi}`, { diameter: fs.size, segments: 8 }, scene);
    body.scaling = new Vector3(0.58, 0.72, 1.55);
    body.material = mat(scene, `fpFMat_${fi}`, fs.color, fs.color);
    body.parent = fNode;

    const tail = MeshBuilder.CreateCylinder(
      `fpFTail_${fi}`,
      { diameterTop: 0.02, diameterBottom: fs.size * 0.65, height: fs.size * 0.55, tessellation: 4 },
      scene,
    );
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -fs.size * 0.82;
    tail.material = body.material;
    tail.parent = fNode;

    const updateFish = (timeAcc: number) => {
      const swaySide = fs.offSide + Math.sin(timeAcc * fs.spd + fs.ph) * 0.55;
      const swayOut = fs.offOut + Math.cos(timeAcc * fs.spd * 0.9 + fs.ph) * 0.45;
      const fx = bobWorldX + sideX * swaySide + dirX * swayOut;
      const fz = bobWorldZ + sideZ * swaySide + dirZ * swayOut;
      fNode.position.set(fx, -0.78 + Math.sin(timeAcc * 3.0 + fs.ph) * 0.04, fz);
      // Orient fish head (+Z) directly toward the angler sitting at the pier tip
      fNode.rotation.y = Math.atan2(anglerWorldX - fx, anglerWorldZ - fz) + Math.sin(timeAcc * 4.5 + fs.ph) * 0.14;
      tail.rotation.y = Math.sin(timeAcc * 7.5 + fs.ph) * 0.35;
    };
    updateFish(0);
    customAnimators.push((_dt, timeAcc) => updateFish(timeAcc));
  });
  void movingActors;

  // Entrance signboard
  const sign = makeSignPlane(
    scene,
    `fpSign_${islandSlug}`,
    isEng ? 'FISHING PIER' : 'DERMAGA MEMANCING',
    '#0369A1',
    '#FEF08A',
    3.6,
    0.8,
  );
  sign.position = new Vector3(0, 2.75, 0.5);
  sign.parent = pier;

  // Moored wooden skiff bobbing gently beside the fishing pier
  const mooredSkiff = MeshBuilder.CreateBox(`fpSkiff_${islandSlug}`, { width: 1.1, height: 0.44, depth: 3.0 }, scene);
  mooredSkiff.position = new Vector3(-2.35, -0.66, 17.4);
  mooredSkiff.material = mat(scene, `fpSkiffM_${islandSlug}`, '#0284C7');
  mooredSkiff.parent = pier;
  customAnimators.push((_dt, timeAcc) => {
    mooredSkiff.position.y = -0.66 + Math.sin(timeAcc * 2.2) * 0.08;
    mooredSkiff.rotation.z = Math.sin(timeAcc * 1.8) * 0.06;
    mooredSkiff.rotation.x = Math.cos(timeAcc * 1.5) * 0.04;
  });

  // Register walkable pier zone so players can walk all the way out over the ocean
  pierZones.push({
    originX: x,
    originZ: z,
    dirX,
    dirZ,
    minAlong: -1.4,
    maxAlong: 19.2,
    halfWidth: 1.5,
    topY: 0.36,
  });

  return {
    id: `fishing_pier_${islandSlug}`,
    kind: 'fishing',
    label: isEng ? 'Fisherman Fishing Pier' : 'Dermaga Memancing Nelayan',
    sublabel: isEng
      ? 'Press [E] or tap Action to play the Nusantara Fishing Mini-Game!'
      : 'Tekan [E] atau ketuk Aksi untuk bermain Game Memancing Ikan Nusantara!',
    position: new Vector3(x + dirX * 10.5, 0, z + dirZ * 10.5),
    radius: 12.2,
    mesh: pier,
  };
}

function buildBoatRaceDock(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  pierZones: PierZone[],
  customAnimators: ((dt: number, timeAcc: number) => void)[],
  outwardAngle?: number,
): InteractiveHotspot {
  const dock = new TransformNode(`boatDock_${islandSlug}`, scene);
  const ry = outwardAngle ?? Math.atan2(x, z);
  const dirX = Math.sin(ry);
  const dirZ = Math.cos(ry);
  dock.position = new Vector3(x, 0, z);
  dock.rotation.y = ry;

  const deckLen = 17.0;
  const deck = MeshBuilder.CreateBox(`bdDeck_${islandSlug}`, { width: 3.8, height: 0.24, depth: deckLen }, scene);
  deck.position = new Vector3(0, 0.22, deckLen / 2);
  deck.material = mat(scene, `bdDeckM_${islandSlug}`, '#78350F');
  deck.parent = dock;
  deck.receiveShadows = true;
  shadow.addShadowCaster(deck);

  for (let pz = 1.0; pz <= deckLen; pz += 4.5) {
    for (const px of [-1.6, 1.6]) {
      const post = MeshBuilder.CreateCylinder(`bdPost_${px}_${pz}`, { diameter: 0.24, height: 2.3, tessellation: 8 }, scene);
      post.position = new Vector3(px, -0.32, pz);
      post.material = mat(scene, `bdPostM_${px}_${pz}`, '#451A03');
      post.parent = dock;
    }
  }

  // Parked racing outrigger canoe floating on the turquoise sea right next to the dock tip
  const canoe = MeshBuilder.CreateBox(`bdCanoe_${islandSlug}`, { width: 1.05, height: 0.48, depth: 3.8 }, scene);
  canoe.position = new Vector3(2.3, -0.62, 15.6);
  canoe.material = mat(scene, `bdCanoeM_${islandSlug}`, '#EF4444');
  canoe.parent = dock;
  animatedMeshes.push({ mesh: canoe, speed: 2.1, baseY: -0.62 });

  const flagPole = MeshBuilder.CreateCylinder(`bdFlagP_${islandSlug}`, { diameter: 0.14, height: 2.8, tessellation: 8 }, scene);
  flagPole.position = new Vector3(-1.3, 1.5, 0.4);
  flagPole.material = mat(scene, `bdFlagPM_${islandSlug}`, '#F8FAFC');
  flagPole.parent = dock;

  const flag = MeshBuilder.CreateBox(`bdFlag_${islandSlug}`, { width: 1.1, height: 0.62, depth: 0.08 }, scene);
  flag.position = new Vector3(-0.7, 2.5, 0.4);
  flag.material = mat(scene, `bdFlagM_${islandSlug}`, '#FACC15', '#EAB308');
  flag.parent = dock;
  customAnimators.push((_dt, timeAcc) => {
    canoe.rotation.z = Math.sin(timeAcc * 2.1) * 0.07;
    canoe.rotation.x = Math.cos(timeAcc * 1.65) * 0.04;
    flag.rotation.y = Math.sin(timeAcc * 4.8) * 0.28;
    flag.position.y = 2.5 + Math.sin(timeAcc * 3.2) * 0.05;
  });

  const isEng = islandSlug === 'english-island';
  const sign = makeSignPlane(
    scene,
    `bdSign_${islandSlug}`,
    isEng ? 'BOAT RACE DOCK' : 'LOMBA DAYUNG PERAHU',
    '#9A3412',
    '#FEF08A',
    3.8,
    0.8,
  );
  sign.position = new Vector3(0, 3.25, 0.6);
  sign.parent = dock;

  pierZones.push({
    originX: x,
    originZ: z,
    dirX,
    dirZ,
    minAlong: -1.0,
    maxAlong: 16.0,
    halfWidth: 1.6,
    topY: 0.34,
  });

  return {
    id: `boat_race_dock_${islandSlug}`,
    kind: 'boat_race',
    label: isEng ? 'Outrigger Boat Race Dock' : 'Dermaga Balap Perahu & Dayung',
    sublabel: isEng
      ? 'Press [E] or tap Action to join the 5-boat island race!'
      : 'Tekan [E] atau ketuk Aksi untuk lomba dayung perahu antar pulau!',
    position: new Vector3(x + dirX * 8.0, 0, z + dirZ * 8.0),
    radius: 10.5,
    mesh: dock,
  };
}

function buildSmartMarketStall(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  platforms?: PlatformCollider[],
): InteractiveHotspot {
  const stall = new TransformNode(`marketStall_${islandSlug}`, scene);
  stall.position = new Vector3(x, 0, z);

  const base = MeshBuilder.CreateBox(`mkBase_${islandSlug}`, { width: 4.4, height: 0.26, depth: 3.4 }, scene);
  base.position.y = 0.13;
  base.material = mat(scene, `mkBaseM_${islandSlug}`, '#FEF3C7');
  base.parent = stall;
  base.receiveShadows = true;

  const counter = MeshBuilder.CreateBox(`mkCount_${islandSlug}`, { width: 3.4, height: 1.05, depth: 1.1 }, scene);
  counter.position = new Vector3(0, 0.72, 0.65);
  counter.material = mat(scene, `mkCountM_${islandSlug}`, '#EA580C');
  counter.parent = stall;
  shadow.addShadowCaster(counter);

  for (const px of [-1.8, 1.8]) {
    for (const pz of [-1.2, 1.2]) {
      const pole = MeshBuilder.CreateCylinder(`mkPole_${px}_${pz}`, { diameter: 0.16, height: 2.7, tessellation: 6 }, scene);
      pole.position = new Vector3(px, 1.45, pz);
      pole.material = mat(scene, `mkPoleM_${px}_${pz}`, '#78350F');
      pole.parent = stall;
    }
  }

  const awning = MeshBuilder.CreateBox(`mkRoof_${islandSlug}`, { width: 4.4, height: 0.3, depth: 3.5 }, scene);
  awning.position = new Vector3(0, 2.9, 0);
  awning.rotation.x = 0.08;
  awning.material = mat(scene, `mkRoofM_${islandSlug}`, '#F59E0B');
  awning.parent = stall;
  shadow.addShadowCaster(awning);

  const coinEmblem = MeshBuilder.CreateCylinder(`mkCoin_${islandSlug}`, { diameter: 0.95, height: 0.2, tessellation: 14 }, scene);
  coinEmblem.rotation.x = Math.PI / 2;
  coinEmblem.position = new Vector3(0, 3.65, 0);
  coinEmblem.material = mat(scene, `mkCoinM_${islandSlug}`, '#FACC15', '#EAB308');
  coinEmblem.parent = stall;
  animatedMeshes.push({ mesh: coinEmblem, speed: 2.4, baseY: 3.65, spin: true });

  const isEng = islandSlug === 'english-island';
  const sign = makeSignPlane(
    scene,
    `mkSign_${islandSlug}`,
    isEng ? 'SMART ENGLISH MARKET' : 'PASAR PULAU CERDAS',
    '#9A3412',
    '#FEF08A',
    3.9,
    0.8,
  );
  sign.position = new Vector3(0, 4.55, 0);
  sign.parent = stall;

  platforms?.push({
    id: `mk_col_${islandSlug}`,
    minX: x - 1.8,
    maxX: x + 1.8,
    minZ: z + 0.05,
    maxZ: z + 1.25,
    minY: 0,
    topY: 1.4,
  });

  return {
    id: `market_stall_${islandSlug}`,
    kind: 'market',
    label: isEng ? 'Smart English Market' : 'Pasar Pulau & Belanja Cerdas',
    sublabel: isEng
      ? 'Press [E] or tap Action for smart shopping, saving & change missions!'
      : 'Tekan [E] atau ketuk Aksi untuk misi mengatur anggaran, menabung & kembalian!',
    position: new Vector3(x, 0, z),
    radius: 3.8,
    mesh: stall,
  };
}

function buildEnglishVillageZone(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  npcRigs: AvatarRig[],
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  platforms?: PlatformCollider[],
): InteractiveHotspot {
  const village = new TransformNode(`engVillage_${islandSlug}`, scene);
  village.position = new Vector3(x, 0, z);

  // Lawn & walkway stone pad
  const pad = MeshBuilder.CreateBox(`evPad_${islandSlug}`, { width: 7.4, height: 0.2, depth: 6.2 }, scene);
  pad.position.y = 0.1;
  pad.material = mat(scene, `evPadM_${islandSlug}`, '#EFF6FF');
  pad.parent = village;
  pad.receiveShadows = true;

  // Gazebo columns & British-blue roof
  const pillarMat = mat(scene, `evPilM_${islandSlug}`, '#FFFFFF');
  for (const px of [-2.4, 2.4]) {
    for (const pz of [-1.8, 1.4]) {
      const col = MeshBuilder.CreateCylinder(`evCol_${px}_${pz}`, { diameter: 0.22, height: 3.1, tessellation: 8 }, scene);
      col.position = new Vector3(px, 1.65, pz);
      col.material = pillarMat;
      col.parent = village;
      shadow.addShadowCaster(col);
    }
  }

  const roof = MeshBuilder.CreateCylinder(
    `evRoof_${islandSlug}`,
    { diameterTop: 0.4, diameterBottom: 7.4, height: 1.65, tessellation: 4 },
    scene,
  );
  roof.position = new Vector3(0, 3.95, -0.2);
  roof.rotation.y = Math.PI / 4;
  roof.material = mat(scene, `evRoofM_${islandSlug}`, '#1D4ED8');
  roof.parent = village;
  shadow.addShadowCaster(roof);

  const isEng = islandSlug === 'english-island';
  // Tutor NPC: Miss Clara
  const clara = buildAvatarRig(
    scene,
    `npc_clara_${islandSlug}`,
    {
      gender: 'female',
      hairStyle: 'ponytail',
      hairColor: '#92400E',
      shirtColor: '#EC4899',
      pantsColor: '#1E3A8A',
      shoeColor: '#FFFFFF',
      skinColor: '#FDE6D4',
      accessory: 'glasses',
      characterName: 'Miss Clara',
    },
    isEng ? 'Miss Clara · English Practice' : 'Miss Clara · Kampung Inggris',
    shadow,
  );
  clara.root.parent = village;
  clara.root.position = new Vector3(0, 0.2, -0.4);
  npcRigs.push(clara);

  // 3D Real Objects Around Kampung Inggris
  const woodMat = mat(scene, `evWood_${islandSlug}`, '#92400E');

  // 1. Table + Book + Lamp
  const tableTop = MeshBuilder.CreateBox(`evTableTop_${islandSlug}`, { width: 2.1, height: 0.14, depth: 1.1 }, scene);
  tableTop.position = new Vector3(-2.1, 1.0, 1.65);
  tableTop.material = woodMat;
  tableTop.parent = village;
  for (const lx of [-2.95, -1.25]) {
    for (const lz of [1.22, 2.08]) {
      const leg = MeshBuilder.CreateBox(`evTLeg_${lx}_${lz}`, { width: 0.12, height: 0.85, depth: 0.12 }, scene);
      leg.position = new Vector3(lx, 0.52, lz);
      leg.material = woodMat;
      leg.parent = village;
    }
  }

  // Book on table
  const book = MeshBuilder.CreateBox(`evBook_${islandSlug}`, { width: 0.62, height: 0.16, depth: 0.48 }, scene);
  book.position = new Vector3(-2.45, 1.16, 1.65);
  book.material = mat(scene, `evBookM_${islandSlug}`, '#DC2626');
  book.parent = village;
  const bookPages = MeshBuilder.CreateBox(`evBookPg_${islandSlug}`, { width: 0.56, height: 0.12, depth: 0.44 }, scene);
  bookPages.position = new Vector3(-2.45, 1.18, 1.65);
  bookPages.material = pillarMat;
  bookPages.parent = village;
  const bookTag = makeSignPlane(
    scene,
    `evTagBook_${islandSlug}`,
    isEng ? 'BOOK' : 'BOOK · Buku',
    '#1E3A8A',
    '#FEF08A',
    1.85,
    0.45,
  );
  bookTag.position = new Vector3(-2.45, 1.75, 1.65);
  bookTag.parent = village;

  // Lamp on table
  const lampBase = MeshBuilder.CreateCylinder(`evLampB_${islandSlug}`, { diameter: 0.28, height: 0.48, tessellation: 8 }, scene);
  lampBase.position = new Vector3(-1.55, 1.3, 1.65);
  lampBase.material = mat(scene, `evLampBM_${islandSlug}`, '#475569');
  lampBase.parent = village;
  const lampShade = MeshBuilder.CreateCylinder(`evLampS_${islandSlug}`, { diameterTop: 0.22, diameterBottom: 0.52, height: 0.36, tessellation: 10 }, scene);
  lampShade.position = new Vector3(-1.55, 1.65, 1.65);
  lampShade.material = mat(scene, `evLampSM_${islandSlug}`, '#FACC15', '#EAB308');
  lampShade.parent = village;
  const lampTag = makeSignPlane(
    scene,
    `evTagLamp_${islandSlug}`,
    isEng ? 'LAMP' : 'LAMP · Lampu',
    '#1E3A8A',
    '#FEF08A',
    1.85,
    0.45,
  );
  lampTag.position = new Vector3(-1.55, 2.22, 1.65);
  lampTag.parent = village;

  // 2. Chair (Kursi) + Backpack (Tas)
  const chairSeat = MeshBuilder.CreateBox(`evChairS_${islandSlug}`, { width: 0.72, height: 0.12, depth: 0.72 }, scene);
  chairSeat.position = new Vector3(1.85, 0.68, 1.75);
  chairSeat.material = woodMat;
  chairSeat.parent = village;
  const chairBack = MeshBuilder.CreateBox(`evChairB_${islandSlug}`, { width: 0.72, height: 0.78, depth: 0.12 }, scene);
  chairBack.position = new Vector3(1.85, 1.12, 2.05);
  chairBack.material = woodMat;
  chairBack.parent = village;
  for (const cx of [1.55, 2.15]) {
    for (const cz of [1.45, 2.05]) {
      const leg = MeshBuilder.CreateBox(`evCLeg_${cx}_${cz}`, { width: 0.1, height: 0.52, depth: 0.1 }, scene);
      leg.position = new Vector3(cx, 0.38, cz);
      leg.material = woodMat;
      leg.parent = village;
    }
  }
  const chairTag = makeSignPlane(
    scene,
    `evTagChair_${islandSlug}`,
    isEng ? 'CHAIR' : 'CHAIR · Kursi',
    '#065F46',
    '#FEF08A',
    1.85,
    0.45,
  );
  chairTag.position = new Vector3(1.85, 1.95, 1.85);
  chairTag.parent = village;

  // Bag (Tas) next to chair
  const bag = MeshBuilder.CreateBox(`evBag_${islandSlug}`, { width: 0.56, height: 0.66, depth: 0.34 }, scene);
  bag.position = new Vector3(2.85, 0.54, 1.55);
  bag.material = mat(scene, `evBagM_${islandSlug}`, '#10B981');
  bag.parent = village;
  const bagTag = makeSignPlane(
    scene,
    `evTagBag_${islandSlug}`,
    isEng ? 'BAG' : 'BAG · Tas',
    '#065F46',
    '#FEF08A',
    1.65,
    0.45,
  );
  bagTag.position = new Vector3(2.85, 1.32, 1.55);
  bagTag.parent = village;

  // 3. Wall Clock emblem on roof front
  const clockDisc = MeshBuilder.CreateCylinder(`evClock_${islandSlug}`, { diameter: 0.9, height: 0.14, tessellation: 16 }, scene);
  clockDisc.rotation.x = Math.PI / 2;
  clockDisc.position = new Vector3(0, 3.0, 1.65);
  clockDisc.material = mat(scene, `evClockM_${islandSlug}`, '#FEF08A', '#FACC15');
  clockDisc.parent = village;
  animatedMeshes.push({ mesh: clockDisc, speed: 1.8, baseY: 3.0 });

  const mainSign = makeSignPlane(
    scene,
    `evMainSign_${islandSlug}`,
    isEng ? 'ENGLISH PRACTICE PAVILION' : 'KAMPUNG INGGRIS · ENGLISH ZONE',
    '#1E3A8A',
    '#FEF08A',
    4.6,
    0.88,
  );
  mainSign.position = new Vector3(0, 5.25, 0);
  mainSign.parent = village;

  platforms?.push(
    {
      id: `ev_table_col_${islandSlug}`,
      minX: x - 3.2,
      maxX: x - 1.0,
      minZ: z + 1.05,
      maxZ: z + 2.25,
      minY: 0,
      topY: 1.3,
    },
    {
      id: `ev_chair_col_${islandSlug}`,
      minX: x + 1.4,
      maxX: x + 2.3,
      minZ: z + 1.35,
      maxZ: z + 2.15,
      minY: 0,
      topY: 1.5,
    },
  );

  return {
    id: `english_village_${islandSlug}`,
    kind: 'english_village',
    label: isEng ? 'English Practice Hub (Grades 7, 8 & 9)' : 'Kampung Inggris (Kelas 7, 8 & 9)',
    sublabel: isEng
      ? 'Press [E] to explore objects, listen to pronunciation & play! (Indonesian guide inside)'
      : 'Tekan [E] atau ketuk Aksi untuk belajar Bahasa Inggris & benda-benda dasar!',
    position: new Vector3(x, 0, z),
    radius: 4.5,
    mesh: village,
  };
}

function buildKiteFieldZone(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  customAnimators: ((dt: number, timeAcc: number) => void)[],
): InteractiveHotspot {
  const isEng = islandSlug === 'english-island';
  const root = new TransformNode(`kiteZone_${islandSlug}`, scene);
  root.position = new Vector3(x, 0, z);

  const pad = MeshBuilder.CreateCylinder(`kfPad_${islandSlug}`, { diameter: 5.6, height: 0.16, tessellation: 18 }, scene);
  pad.position.y = 0.08;
  pad.material = mat(scene, `kfPadM_${islandSlug}`, '#ECFDF5');
  pad.parent = root;
  pad.receiveShadows = true;

  const spoolBase = MeshBuilder.CreateCylinder(`kfSpoolB_${islandSlug}`, { diameter: 0.72, height: 0.65, tessellation: 10 }, scene);
  spoolBase.position = new Vector3(-1.15, 0.4, -0.7);
  spoolBase.material = mat(scene, `kfSpoolBM_${islandSlug}`, '#92400E');
  spoolBase.parent = root;
  shadow.addShadowCaster(spoolBase);

  // Full NPC Kite Flyer with legs, arms & raised head flying the kite
  const flyerRig = buildAvatarRig(
    scene,
    `npc_kite_flyer_${islandSlug}`,
    {
      gender: 'male',
      hairStyle: 'spiky',
      hairColor: '#0F172A',
      shirtColor: '#F43F5E',
      pantsColor: '#1E3A8A',
      shoeColor: '#FFFFFF',
      skinColor: '#F3C6A5',
      accessory: 'explorer_hat',
      characterName: isEng ? 'Kite Flyer' : 'Pemain Layangan',
    },
    isEng ? 'Kite Flyer' : 'Pemain Layangan',
    shadow,
  );
  flyerRig.root.parent = root;
  flyerRig.root.position = new Vector3(-0.45, 0.14, -0.4);
  flyerRig.root.rotation.y = 0.62;
  flyerRig.namePlane.position.y = 2.45;
  flyerRig.headNode.rotation.x = -0.52; // Look up toward the flying kite!

  // Wooden string spool held in NPC's right hand
  const handSpool = MeshBuilder.CreateCylinder(
    `kfHandSpool_${islandSlug}`,
    { diameter: 0.24, height: 0.28, tessellation: 10 },
    scene,
  );
  handSpool.position = new Vector3(0, -0.56, 0.12);
  handSpool.rotation.z = Math.PI / 2;
  handSpool.material = mat(scene, `kfHSpM_${islandSlug}`, '#D97706');
  handSpool.parent = flyerRig.rightArmPivot;

  const stringMesh = MeshBuilder.CreateCylinder(`kfString_${islandSlug}`, { diameter: 0.03, height: 1.0, tessellation: 6 }, scene);
  stringMesh.material = mat(scene, `kfStrM_${islandSlug}`, '#FFFFFF');
  stringMesh.parent = root;

  const kiteNode = new TransformNode(`kfKite_${islandSlug}`, scene);
  kiteNode.position = new Vector3(0.95, 5.5, 0.6);
  kiteNode.rotation.x = 0.42;
  kiteNode.rotation.z = -0.16;
  kiteNode.parent = root;

  const kiteBody = MeshBuilder.CreateBox(`kfBody_${islandSlug}`, { width: 1.55, height: 1.55, depth: 0.08 }, scene);
  kiteBody.rotation.z = Math.PI / 4;
  kiteBody.material = mat(scene, `kfBodyM_${islandSlug}`, '#F43F5E', '#E11D48');
  kiteBody.parent = kiteNode;

  const kiteCore = MeshBuilder.CreateBox(`kfCore_${islandSlug}`, { width: 0.78, height: 0.78, depth: 0.1 }, scene);
  kiteCore.rotation.z = Math.PI / 4;
  kiteCore.material = mat(scene, `kfCoreM_${islandSlug}`, '#FACC15', '#EAB308');
  kiteCore.parent = kiteNode;

  const tail = MeshBuilder.CreateBox(`kfTail_${islandSlug}`, { width: 0.14, height: 1.9, depth: 0.06 }, scene);
  tail.position = new Vector3(0, -1.6, 0);
  tail.material = mat(scene, `kfTailM_${islandSlug}`, '#38BDF8');
  tail.parent = kiteNode;

  const updateKiteAndFlyer = (timeAcc: number) => {
    // Rhythmic repeating Pull (Tarik) <-> Release in pulses (Ulur-ulur) <-> Pull again cycle (7.2s)
    const cycle = (timeAcc % 7.2) / 7.2;
    let reach = 0; // -1 = pulled firmly back (tarik), +1 = extended forward feeding slack (ulur-ulur)
    if (cycle < 0.36) {
      // Double energetic pull back toward chest
      const p = cycle / 0.36;
      reach = -0.78 - Math.sin(p * Math.PI * 2) * 0.22;
    } else if (cycle < 0.8) {
      // Feed line out in 3 gentle rhythmic pulses (diulur-ulur)
      const p = (cycle - 0.36) / 0.44;
      reach = -0.35 + p * 1.32 + Math.sin(p * Math.PI * 6) * 0.16;
    } else {
      // Smooth reel back into pull phase again
      const p = (cycle - 0.8) / 0.2;
      reach = 0.92 - p * 1.7;
    }

    const extensionFrac = (reach + 1) * 0.5; // 0 when pulled taut, 1 when fed out far
    kiteNode.position.x = 0.58 + extensionFrac * 1.25 + Math.sin(timeAcc * 1.8) * 0.28;
    kiteNode.position.y = 4.95 + extensionFrac * 1.85 + Math.sin(timeAcc * 2.3) * 0.22;
    kiteNode.position.z = 0.35 + extensionFrac * 0.85 + Math.cos(timeAcc * 1.5) * 0.2;
    kiteNode.rotation.z = -0.16 + Math.sin(timeAcc * 2.0) * 0.16 + reach * 0.08;
    kiteNode.rotation.y = Math.cos(timeAcc * 1.2) * 0.22;

    // Animate NPC kite flyer leaning back while pulling vs leaning forward while feeding out string
    flyerRig.bodyGroup.rotation.x = reach * 0.14;
    flyerRig.leftLegPivot.rotation.x = -0.22 + reach * 0.08;
    flyerRig.rightLegPivot.rotation.x = 0.24 - reach * 0.08;
    flyerRig.rightArmPivot.rotation.x = -1.28 - reach * 0.48;
    flyerRig.leftArmPivot.rotation.x = -1.06 - reach * 0.38;
    flyerRig.headNode.rotation.x = -0.52 - extensionFrac * 0.12 + Math.sin(timeAcc * 1.5) * 0.05;
    handSpool.rotation.x = timeAcc * (reach >= 0 ? 4.2 : -5.0);

    // Attach kite string directly from NPC's moving hand/spool up to the kite
    const handStart = new Vector3(-0.08 + reach * 0.14, 1.48 - reach * 0.16, -0.05 + reach * 0.22);
    const kiteEnd = kiteNode.position;
    const diff = kiteEnd.subtract(handStart);
    const len = Math.max(0.5, diff.length());
    stringMesh.position = handStart.add(kiteEnd).scale(0.5);
    stringMesh.scaling.y = len;
    const dir = diff.normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const horiz = Math.hypot(dir.x, dir.z);
    const pitch = Math.atan2(horiz, dir.y);
    stringMesh.rotation.set(pitch, yaw, 0);
  };
  updateKiteAndFlyer(0);
  customAnimators.push((_dt, timeAcc) => updateKiteAndFlyer(timeAcc));

  const sign = makeSignPlane(
    scene,
    `kfSign_${islandSlug}`,
    isEng ? 'KITE FLYING & MATH' : 'LAYANG-LAYANG & HITUNG',
    '#BE123C',
    '#FEF08A',
    4.0,
    0.78,
  );
  sign.position = new Vector3(0, 3.25, 0);
  sign.parent = root;

  return {
    id: `kite_zone_${islandSlug}`,
    kind: 'kite',
    label: isEng ? 'Kite Flying & Math Challenge' : 'Lapangan Layang-Layang & Perhitungan',
    sublabel: isEng
      ? 'Press [E] to fly a kite & solve wind/geometry math!'
      : 'Tekan [E] untuk menerbangkan layang-layang & menghitung rumus tali/angin!',
    position: new Vector3(x, 0, z),
    radius: 3.9,
    mesh: root,
  };
}

function buildMarbleArenaZone(
  scene: Scene,
  islandSlug: string,
  x: number,
  z: number,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
): InteractiveHotspot {
  const isEng = islandSlug === 'english-island';
  const root = new TransformNode(`marbleZone_${islandSlug}`, scene);
  root.position = new Vector3(x, 0, z);

  const sandPad = MeshBuilder.CreateCylinder(`mbPad_${islandSlug}`, { diameter: 5.2, height: 0.14, tessellation: 20 }, scene);
  sandPad.position.y = 0.07;
  sandPad.material = mat(scene, `mbPadM_${islandSlug}`, '#FEF3C7');
  sandPad.parent = root;
  sandPad.receiveShadows = true;

  const ring = MeshBuilder.CreateTorus(`mbRing_${islandSlug}`, { diameter: 3.6, thickness: 0.14, tessellation: 20 }, scene);
  ring.position.y = 0.18;
  ring.material = mat(scene, `mbRingM_${islandSlug}`, '#EA580C', '#C2410C');
  ring.parent = root;

  const marblePalette = ['#2563EB', '#10B981', '#EC4899', '#38BDF8', '#A855F7', '#EF4444'];
  marblePalette.forEach((hex, idx) => {
    const ang = (idx / marblePalette.length) * Math.PI * 2;
    const m = MeshBuilder.CreateSphere(`mbBall_${islandSlug}_${idx}`, { diameter: 0.48, segments: 10 }, scene);
    m.position = new Vector3(Math.cos(ang) * 0.95, 0.38, Math.sin(ang) * 0.95);
    m.material = mat(scene, `mbBallM_${islandSlug}_${idx}`, hex);
    m.parent = root;
    shadow.addShadowCaster(m);
  });

  const goldMarble = MeshBuilder.CreateSphere(`mbGold_${islandSlug}`, { diameter: 0.64, segments: 12 }, scene);
  goldMarble.position = new Vector3(0, 1.05, 0);
  goldMarble.material = mat(scene, `mbGoldM_${islandSlug}`, '#FACC15', '#EAB308');
  goldMarble.parent = root;
  animatedMeshes.push({ mesh: goldMarble, speed: 2.5, baseY: 1.05, spin: true });

  const sign = makeSignPlane(
    scene,
    `mbSign_${islandSlug}`,
    isEng ? 'MARBLE ARENA & MATH' : 'ARENA KELERENG & BELAJAR',
    '#1E3A8A',
    '#FEF08A',
    4.0,
    0.78,
  );
  sign.position = new Vector3(0, 3.05, 0);
  sign.parent = root;

  return {
    id: `marble_zone_${islandSlug}`,
    kind: 'marble',
    label: isEng ? 'Marbles Arena & Math Learning' : 'Arena Bermain & Belajar Kelereng',
    sublabel: isEng
      ? 'Press [E] to shoot marbles & solve ratio/probability math!'
      : 'Tekan [E] untuk bermain sentil kelereng & soal perhitungan!',
    position: new Vector3(x, 0, z),
    radius: 3.9,
    mesh: root,
  };
}

function buildEnglishObjectsShowcase(
  scene: Scene,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
) {
  // Welcome Archway + 5 Large Labeled 3D Objects around Kampung Inggris Central Plaza (clear of center fountain & inner road)
  const arch = new TransformNode('engWelcomeArch', scene);
  arch.position = new Vector3(0, 0, -21.0);
  for (const ax of [-3.4, 3.4]) {
    const col = MeshBuilder.CreateCylinder(`ewCol_${ax}`, { diameter: 0.42, height: 4.0, tessellation: 10 }, scene);
    col.position = new Vector3(ax, 2.0, 0);
    col.material = mat(scene, `ewColM_${ax}`, '#1E3A8A');
    col.parent = arch;
    shadow.addShadowCaster(col);
  }
  const beam = MeshBuilder.CreateBox('ewBeam', { width: 7.4, height: 0.42, depth: 0.5 }, scene);
  beam.position = new Vector3(0, 4.1, 0);
  beam.material = mat(scene, 'ewBeamM', '#FACC15');
  beam.parent = arch;
  const welcomeSign = makeSignPlane(
    scene,
    'ewWelcomeSign',
    'WELCOME TO KAMPUNG INGGRIS',
    '#1E3A8A',
    '#FEF08A',
    5.6,
    0.95,
  );
  welcomeSign.position = new Vector3(0, 5.15, 0);
  welcomeSign.parent = arch;

  // 1. Globe on Pedestal (-8.5, -23.5)
  const globeStand = new TransformNode('engObjGlobe', scene);
  globeStand.position = new Vector3(-8.5, 0, -23.5);
  const gPed = MeshBuilder.CreateCylinder('eG_ped', { diameter: 1.5, height: 1.1, tessellation: 12 }, scene);
  gPed.position.y = 0.55;
  gPed.material = mat(scene, 'eG_pedM', '#F8FAFC');
  gPed.parent = globeStand;
  const gSphere = MeshBuilder.CreateSphere('eG_sph', { diameter: 1.35, segments: 12 }, scene);
  gSphere.position.y = 1.95;
  gSphere.material = mat(scene, 'eG_sphM', '#0284C7', '#0369A1');
  gSphere.parent = globeStand;
  animatedMeshes.push({ mesh: gSphere, speed: 1.3, baseY: 1.95, spin: true });
  const gSign = makeSignPlane(scene, 'eG_sign', 'GLOBE · WORLD MAP', '#065F46', '#FEF08A', 2.9, 0.58);
  gSign.position = new Vector3(0, 3.25, 0);
  gSign.parent = globeStand;

  // 2. Guitar on Display (8.5, -23.5)
  const guitarStand = new TransformNode('engObjGuitar', scene);
  guitarStand.position = new Vector3(8.5, 0, -23.5);
  const guPed = MeshBuilder.CreateCylinder('eGu_ped', { diameter: 1.5, height: 0.9, tessellation: 12 }, scene);
  guPed.position.y = 0.45;
  guPed.material = mat(scene, 'eGu_pedM', '#F8FAFC');
  guPed.parent = guitarStand;
  const guBody = MeshBuilder.CreateCylinder('eGu_body', { diameter: 1.0, height: 0.25, tessellation: 14 }, scene);
  guBody.rotation.x = Math.PI / 2;
  guBody.position = new Vector3(0, 1.45, 0);
  guBody.material = mat(scene, 'eGu_bodyM', '#D97706');
  guBody.parent = guitarStand;
  const guNeck = MeshBuilder.CreateBox('eGu_neck', { width: 0.16, height: 1.35, depth: 0.12 }, scene);
  guNeck.position = new Vector3(0, 2.35, 0);
  guNeck.material = mat(scene, 'eGu_neckM', '#78350F');
  guNeck.parent = guitarStand;
  const guSign = makeSignPlane(scene, 'eGu_sign', 'GUITAR · MUSIC', '#9A3412', '#FEF08A', 2.8, 0.58);
  guSign.position = new Vector3(0, 3.5, 0);
  guSign.parent = guitarStand;

  // 3. Umbrella (-9.5, -30.5)
  const umbStand = new TransformNode('engObjUmb', scene);
  umbStand.position = new Vector3(-9.5, 0, -30.5);
  const uPole = MeshBuilder.CreateCylinder('eU_pole', { diameter: 0.12, height: 2.3, tessellation: 8 }, scene);
  uPole.position.y = 1.15;
  uPole.material = mat(scene, 'eU_poleM', '#475569');
  uPole.parent = umbStand;
  const uTop = MeshBuilder.CreateCylinder('eU_top', { diameterTop: 0.2, diameterBottom: 2.2, height: 0.75, tessellation: 10 }, scene);
  uTop.position.y = 2.25;
  uTop.material = mat(scene, 'eU_topM', '#EF4444');
  uTop.parent = umbStand;
  const uSign = makeSignPlane(scene, 'eU_sign', 'UMBRELLA · RAIN GEAR', '#991B1B', '#FEF08A', 3.0, 0.58);
  uSign.position = new Vector3(0, 3.2, 0);
  uSign.parent = umbStand;

  // 4. Telescope (9.5, -30.5)
  const telStand = new TransformNode('engObjTel', scene);
  telStand.position = new Vector3(9.5, 0, -30.5);
  const tTripod = MeshBuilder.CreateCylinder('eT_tri', { diameterTop: 0.25, diameterBottom: 1.1, height: 1.5, tessellation: 6 }, scene);
  tTripod.position.y = 0.75;
  tTripod.material = mat(scene, 'eT_triM', '#334155');
  tTripod.parent = telStand;
  const tTube = MeshBuilder.CreateCylinder('eT_tube', { diameterTop: 0.34, diameterBottom: 0.22, height: 1.85, tessellation: 12 }, scene);
  tTube.position = new Vector3(0, 1.75, 0);
  tTube.rotation.x = Math.PI / 3;
  tTube.material = mat(scene, 'eT_tubeM', '#FACC15', '#CA8A04');
  tTube.parent = telStand;
  const tSign = makeSignPlane(scene, 'eT_sign', 'TELESCOPE · SCIENCE', '#1E3A8A', '#FEF08A', 3.0, 0.58);
  tSign.position = new Vector3(0, 3.1, 0);
  tSign.parent = telStand;
}

interface IslandLayoutConfig {
  grassHex: string;
  beachHex: string;
  accentHex: string;
  habitPos: [number, number];
  mathPos: [number, number];
  clockPos: [number, number];
  tower5Pos: [number, number];
  trashBinPos: [number, number];
  tuanGuruPos: [number, number];
  tallBuildingPos: [number, number];
  mazePos: [number, number];
  civic: CivicPlacementConfig;
  vehicles: { type: VehicleType; x: number; z: number; rotY: number }[];
  trashItems: [number, number, string, 'Organik' | 'Anorganik' | 'Kertas'][];
  palms: [number, number, number][];
  pines: [number, number, number][];
  lushTrees: [number, number, number][];
  bushes: [number, number, string][];
  bamboos: [number, number][];
  landmarkStyle?: 'book' | 'abacus' | 'observatory' | 'windmill' | 'pillars' | 'radar' | 'crown';
  backPortal?: { x: number; z: number };
  nextPortal?: { x: number; z: number };
}

const ISLAND_LAYOUTS: Record<string, IslandLayoutConfig> = {
  'smile-central': {
    grassHex: '#22C55E',
    beachHex: '#FDE68A',
    accentHex: '#1D4ED8',
    habitPos: [-25, 16],
    mathPos: [25, -16],
    clockPos: [-16, -15],
    tower5Pos: [-3, 29],
    trashBinPos: [13, 6],
    tuanGuruPos: [-49, 23],
    tallBuildingPos: [40, 38],
    mazePos: [-39, -39],
    civic: {
      hospitalPos: [-29, -20],
      libraryPos: [12, -30],
      policePos: [-32, 2],
      firePos: [-21, 30],
      parkKeyPos: [35, -3],
      groundCoins: [
        [-12, 22],
        [22, -4],
        [-8, -28],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: 36, z: -14, rotY: Math.PI / 2 },
      { type: 'scooter', x: -12, z: 36, rotY: 0 },
      { type: 'motorcycle', x: -35, z: -9, rotY: -Math.PI / 2 },
      { type: 'car', x: 18, z: 35, rotY: Math.PI / 4 },
    ],
    trashItems: [
      [-9, 18, 'Botol Plastik Bekas', 'Anorganik'],
      [8, -2, 'Bungkus Jajan', 'Anorganik'],
      [-19, 6, 'Daun Kering Taman', 'Organik'],
      [30, -24, 'Kertas Catatan Sobek', 'Kertas'],
      [-3, -27, 'Kaleng Minuman', 'Anorganik'],
    ],
    palms: [
      [49, 24, 1.15],
      [-49, -18, 1.05],
      [25, 51, 1.1],
      [-26, -50, 1.1],
    ],
    pines: [
      [-37, -28, 1.15],
      [34, -30, 1.2],
      [49, -24, 1.1],
      [22, -49, 1.15],
      [-33, 40, 1.0],
    ],
    lushTrees: [
      [-38, 22, 1.15],
      [-6, 37, 1.1],
      [33, 35, 1.15],
      [-21, -35, 1.05],
      [51, 8, 1.1],
    ],
    bushes: [
      [-15, 7, '#F43F5E'],
      [15, -7, '#FACC15'],
      [-7, -18, '#A855F7'],
      [6, 16, '#FB923C'],
      [-36, -12, '#F43F5E'],
      [28, 3, '#FACC15'],
    ],
    bamboos: [
      [29, -35],
      [-36, 11],
      [37, 22],
    ],
  },
  'literacy-island': {
    grassHex: '#10B981',
    beachHex: '#FEF3C7',
    accentHex: '#2563EB',
    habitPos: [25, -20],
    mathPos: [-27, 15],
    clockPos: [17, -14],
    tower5Pos: [4, 28],
    trashBinPos: [-14, 8],
    tuanGuruPos: [48, -23],
    tallBuildingPos: [-39, 39],
    mazePos: [38, 40],
    civic: {
      hospitalPos: [26, 17],
      libraryPos: [-24, -18],
      policePos: [14, -30],
      firePos: [30, -4],
      parkKeyPos: [-34, -3],
      groundCoins: [
        [15, 19],
        [-18, -8],
        [6, -24],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: -35, z: 11, rotY: -Math.PI / 2 },
      { type: 'scooter', x: 16, z: 35, rotY: 0 },
      { type: 'motorcycle', x: 35, z: -14, rotY: Math.PI / 2 },
      { type: 'car', x: -18, z: -33, rotY: -Math.PI / 4 },
    ],
    trashItems: [
      [-11, 21, 'Kertas Koran Lama', 'Kertas'],
      [15, 4, 'Botol Air Mineral', 'Anorganik'],
      [-26, -4, 'Ranting & Daun Kering', 'Organik'],
      [23, -8, 'Kardus Bekas', 'Kertas'],
      [-5, 22, 'Sedotan Plastik', 'Anorganik'],
    ],
    palms: [
      [50, 29, 1.15],
      [-50, -29, 1.1],
      [10, 52, 1.1],
    ],
    pines: [
      [35, -28, 1.2],
      [-10, -36, 1.15],
      [-32, -36, 1.1],
      [25, 49, 1.15],
      [-48, 22, 1.1],
    ],
    lushTrees: [
      [-35, 28, 1.15],
      [18, 35, 1.1],
      [-29, 4, 1.05],
      [36, 9, 1.1],
      [-12, -51, 1.1],
    ],
    bushes: [
      [-15, -14, '#38BDF8'],
      [12, 14, '#FACC15'],
      [-7, 17, '#F43F5E'],
      [21, -28, '#A855F7'],
      [-35, -16, '#FB923C'],
    ],
    bamboos: [
      [-34, 20],
      [26, 31],
      [-5, -33],
    ],
    landmarkStyle: 'book',
    backPortal: { x: -52, z: -12 },
    nextPortal: { x: 52, z: 12 },
  },
  'numeracy-island': {
    grassHex: '#84CC16',
    beachHex: '#FDE047',
    accentHex: '#EAB308',
    habitPos: [-15, 29],
    mathPos: [-24, -17],
    clockPos: [19, -15],
    tower5Pos: [24, 15],
    trashBinPos: [14, 10],
    tuanGuruPos: [-49, -22],
    tallBuildingPos: [39, 39],
    mazePos: [-39, 39],
    civic: {
      hospitalPos: [-12, -30],
      libraryPos: [26, -24],
      policePos: [-32, 6],
      firePos: [4, 31],
      parkKeyPos: [-34, -12],
      groundCoins: [
        [-10, 16],
        [18, -2],
        [-22, 4],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: 11, z: 35, rotY: 0 },
      { type: 'scooter', x: -35, z: -5, rotY: Math.PI / 2 },
      { type: 'motorcycle', x: 35, z: 4, rotY: -Math.PI / 2 },
      { type: 'car', x: -25, z: 26, rotY: Math.PI / 3 },
    ],
    trashItems: [
      [-13, 12, 'Kaleng Soda', 'Anorganik'],
      [12, 22, 'Kertas Coretan Hitung', 'Kertas'],
      [27, -6, 'Kulit Pisang', 'Organik'],
      [-20, -3, 'Gelas Plastik', 'Anorganik'],
      [4, 18, 'Daun Kering', 'Organik'],
    ],
    palms: [
      [-49, 16, 1.05],
      [49, 20, 1.1],
      [49, -22, 1.1],
    ],
    pines: [
      [-35, -28, 1.2],
      [28, -33, 1.15],
      [-28, 46, 1.1],
      [34, -44, 1.15],
      [33, 41, 1.1],
    ],
    lushTrees: [
      [34, 29, 1.15],
      [-36, 20, 1.1],
      [10, -35, 1.1],
      [-24, -36, 1.05],
      [50, -3, 1.1],
    ],
    bushes: [
      [-12, -6, '#FACC15'],
      [14, -10, '#F43F5E'],
      [8, 22, '#FB923C'],
      [-26, 15, '#A855F7'],
      [32, -13, '#FACC15'],
    ],
    bamboos: [
      [-25, -31],
      [34, 18],
      [-48, 30],
    ],
    landmarkStyle: 'abacus',
    backPortal: { x: 0, z: 53 },
    nextPortal: { x: 0, z: -53 },
  },
  'hots-island': {
    grassHex: '#34D399',
    beachHex: '#E0E7FF',
    accentHex: '#7C3AED',
    habitPos: [18, -8],
    mathPos: [-28, 22],
    clockPos: [-18, 12],
    tower5Pos: [-24, -16],
    trashBinPos: [-13, -6],
    tuanGuruPos: [48, 22],
    tallBuildingPos: [-38, -40],
    mazePos: [0, 55],
    civic: {
      hospitalPos: [25, -20],
      libraryPos: [25, 17],
      policePos: [-12, 30],
      firePos: [12, 30],
      parkKeyPos: [35, 0],
      groundCoins: [
        [8, 17],
        [-15, 22],
        [16, -25],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: -35, z: 3, rotY: Math.PI / 2 },
      { type: 'scooter', x: 35, z: -8, rotY: 0 },
      { type: 'motorcycle', x: -1, z: 36, rotY: Math.PI },
      { type: 'car', x: 11, z: -34, rotY: -Math.PI / 4 },
    ],
    trashItems: [
      [12, 14, 'Botol Plastik Biru', 'Anorganik'],
      [-13, 19, 'Majalah Bekas', 'Kertas'],
      [28, 6, 'Sisa Buah Taman', 'Organik'],
      [-23, 2, 'Kantong Kresek', 'Anorganik'],
      [2, 23, 'Daun Gugur', 'Organik'],
    ],
    palms: [
      [-49, -18, 1.1],
      [16, 51, 1.1],
      [-18, -50, 1.1],
    ],
    pines: [
      [-34, -30, 1.2],
      [35, -31, 1.15],
      [-34, 30, 1.1],
      [12, -52, 1.15],
      [-20, 49, 1.1],
    ],
    lushTrees: [
      [-37, -14, 1.1],
      [36, 28, 1.15],
      [-2, -35, 1.1],
      [23, -34, 1.05],
      [51, 0, 1.1],
    ],
    bushes: [
      [10, -2, '#A855F7'],
      [-10, 4, '#38BDF8'],
      [14, 24, '#F43F5E'],
      [-21, -28, '#FACC15'],
      [33, -15, '#A855F7'],
    ],
    bamboos: [
      [-36, 15],
      [24, 32],
      [-5, 36],
    ],
    landmarkStyle: 'observatory',
    backPortal: { x: -52, z: -8 },
    nextPortal: { x: 48, z: -22 },
  },
  'life-skill-island': {
    grassHex: '#16A34A',
    beachHex: '#FED7AA',
    accentHex: '#059669',
    habitPos: [18, 25],
    mathPos: [17, -4],
    clockPos: [-16, 2],
    tower5Pos: [2, 29],
    trashBinPos: [12, 11],
    tuanGuruPos: [-48, 22],
    tallBuildingPos: [39, -39],
    mazePos: [0, 55],
    civic: {
      hospitalPos: [24, -19],
      libraryPos: [-26, -18],
      policePos: [-26, 20],
      firePos: [27, 13],
      parkKeyPos: [-35, 1],
      groundCoins: [
        [-10, 19],
        [20, -10],
        [-12, -24],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: 35, z: -3, rotY: 0 },
      { type: 'scooter', x: -16, z: 34, rotY: Math.PI / 2 },
      { type: 'motorcycle', x: -14, z: -33, rotY: -Math.PI / 2 },
      { type: 'car', x: 32, z: 21, rotY: Math.PI / 4 },
    ],
    trashItems: [
      [-9, 17, 'Kemasan Minuman', 'Anorganik'],
      [11, 20, 'Daun Kompos', 'Organik'],
      [-20, 11, 'Karton Bekas', 'Kertas'],
      [26, -5, 'Botol Plastik Hijau', 'Anorganik'],
      [14, -27, 'Ranting Kering', 'Organik'],
    ],
    palms: [
      [-48, -10, 1.1],
      [48, -14, 1.1],
      [16, -51, 1.1],
    ],
    pines: [
      [-36, -29, 1.2],
      [36, -29, 1.2],
      [35, 29, 1.15],
      [-14, 51, 1.15],
      [49, -32, 1.1],
    ],
    lushTrees: [
      [-35, 29, 1.15],
      [6, -35, 1.1],
      [-24, -34, 1.1],
      [29, 34, 1.1],
      [51, 4, 1.1],
    ],
    bushes: [
      [8, -14, '#FB923C'],
      [-11, -12, '#FACC15'],
      [14, 4, '#F43F5E'],
      [-16, 26, '#A855F7'],
      [34, -15, '#FB923C'],
    ],
    bamboos: [
      [-24, 32],
      [24, -32],
      [-37, -14],
    ],
    landmarkStyle: 'windmill',
    backPortal: { x: -46, z: -26 },
    nextPortal: { x: 46, z: 26 },
  },
  'harmony-island': {
    grassHex: '#22C55E',
    beachHex: '#FDE68A',
    accentHex: '#10B981',
    habitPos: [6, 28],
    mathPos: [31, -2],
    clockPos: [4, -26],
    tower5Pos: [-26, -20],
    trashBinPos: [-14, 29],
    tuanGuruPos: [0, -52],
    tallBuildingPos: [-38, -40],
    mazePos: [39, 39],
    civic: {
      hospitalPos: [27, -20],
      libraryPos: [27, 18],
      policePos: [-33, 2],
      firePos: [-25, 22],
      parkKeyPos: [19, 30],
      groundCoins: [
        [-18, 12],
        [21, -8],
        [-14, -27],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: -35, z: -12, rotY: 0 },
      { type: 'scooter', x: 14, z: -34, rotY: Math.PI / 2 },
      { type: 'motorcycle', x: 35, z: 10, rotY: -Math.PI / 2 },
      { type: 'car', x: -4, z: 36, rotY: Math.PI },
    ],
    trashItems: [
      [-18, 12, 'Botol Minum Plastik', 'Anorganik'],
      [20, 10, 'Daun Kering Halaman', 'Organik'],
      [18, -14, 'Kertas Brosur', 'Kertas'],
      [-19, -11, 'Bungkus Makanan', 'Anorganik'],
      [0, 22, 'Kelopak Bunga Gugur', 'Organik'],
    ],
    palms: [
      [-49, -12, 1.05],
      [48, -14, 1.1],
      [-14, 51, 1.1],
    ],
    pines: [
      [-36, -30, 1.2],
      [34, -30, 1.2],
      [35, 32, 1.1],
      [-36, 30, 1.15],
      [26, 48, 1.1],
    ],
    lushTrees: [
      [4, 37, 1.15],
      [-15, -35, 1.1],
      [18, -35, 1.1],
      [-49, 24, 1.1],
      [49, 25, 1.1],
    ],
    bushes: [
      [20, 2, '#FACC15'],
      [-20, 2, '#F43F5E'],
      [2, 18, '#A855F7'],
      [2, -20, '#FB923C'],
      [-26, -32, '#FACC15'],
    ],
    bamboos: [
      [35, -14],
      [-36, -19],
      [14, 36],
    ],
  },
  'master-island': {
    grassHex: '#14B8A6',
    beachHex: '#FEF08A',
    accentHex: '#1D4ED8',
    habitPos: [-16, -2],
    mathPos: [18, 2],
    clockPos: [14, 28],
    tower5Pos: [24, -18],
    trashBinPos: [-14, 11],
    tuanGuruPos: [0, 52],
    tallBuildingPos: [39, 39],
    mazePos: [-39, -39],
    civic: {
      hospitalPos: [-24, -21],
      libraryPos: [-26, 17],
      policePos: [27, 15],
      firePos: [-8, 30],
      parkKeyPos: [34, -2],
      groundCoins: [
        [8, 19],
        [-11, 22],
        [5, -28],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: -35, z: -3, rotY: Math.PI / 2 },
      { type: 'scooter', x: 26, z: 27, rotY: Math.PI / 4 },
      { type: 'motorcycle', x: 12, z: -34, rotY: 0 },
      { type: 'car', x: -25, z: 30, rotY: -Math.PI / 4 },
    ],
    trashItems: [
      [8, 19, 'Kaleng Bekas', 'Anorganik'],
      [-11, 22, 'Kertas Soal Lama', 'Kertas'],
      [20, -6, 'Daun Kering', 'Organik'],
      [-27, 4, 'Gelas Plastik', 'Anorganik'],
      [5, -28, 'Karton Kecil', 'Kertas'],
    ],
    palms: [
      [49, 15, 1.05],
      [-49, -15, 1.1],
      [24, -49, 1.1],
    ],
    pines: [
      [-35, -31, 1.2],
      [35, -30, 1.15],
      [-35, 29, 1.1],
      [0, -52, 1.15],
      [-48, -28, 1.1],
    ],
    lushTrees: [
      [36, 30, 1.15],
      [-12, -35, 1.1],
      [23, -34, 1.1],
      [-36, 10, 1.05],
      [48, 30, 1.1],
    ],
    bushes: [
      [10, -14, '#38BDF8'],
      [-10, -14, '#FACC15'],
      [4, 14, '#F43F5E'],
      [-24, -10, '#FB923C'],
      [26, 2, '#A855F7'],
    ],
    bamboos: [
      [34, -15],
      [-19, 34],
      [6, -36],
    ],
    landmarkStyle: 'pillars',
    backPortal: { x: -52, z: 16 },
    nextPortal: { x: 52, z: -16 },
  },
  'innovation-island': {
    grassHex: '#0D9488',
    beachHex: '#DBEAFE',
    accentHex: '#0EA5E9',
    habitPos: [-18, 2],
    mathPos: [25, -15],
    clockPos: [-15, -30],
    tower5Pos: [-24, 18],
    trashBinPos: [15, 4],
    tuanGuruPos: [0, -52],
    tallBuildingPos: [-39, 39],
    mazePos: [39, -39],
    civic: {
      hospitalPos: [-26, -18],
      libraryPos: [12, 29],
      policePos: [28, 12],
      firePos: [10, -30],
      parkKeyPos: [35, -4],
      groundCoins: [
        [-11, 16],
        [10, 17],
        [-3, 25],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: 26, z: 26, rotY: Math.PI / 4 },
      { type: 'scooter', x: -35, z: 1, rotY: Math.PI / 2 },
      { type: 'motorcycle', x: 35, z: -16, rotY: -Math.PI / 2 },
      { type: 'car', x: -5, z: 35, rotY: 0 },
    ],
    trashItems: [
      [-11, 16, 'Botol Plastik Lab', 'Anorganik'],
      [10, 17, 'Kertas Cetak Bekas', 'Kertas'],
      [24, -4, 'Daun Tanaman', 'Organik'],
      [-26, -5, 'Kemasan Snack', 'Anorganik'],
      [-3, 25, 'Karton Prototipe', 'Kertas'],
    ],
    palms: [
      [-49, -22, 1.05],
      [49, 24, 1.1],
      [-22, 50, 1.1],
    ],
    pines: [
      [-36, -28, 1.15],
      [34, -29, 1.15],
      [34, 28, 1.15],
      [0, 52, 1.15],
      [-48, 24, 1.1],
    ],
    lushTrees: [
      [-36, 30, 1.1],
      [-2, -36, 1.1],
      [23, -34, 1.1],
      [36, -2, 1.05],
      [48, -24, 1.1],
    ],
    bushes: [
      [10, -10, '#38BDF8'],
      [-11, -9, '#FACC15'],
      [12, 15, '#F43F5E'],
      [-15, 25, '#A855F7'],
      [28, 2, '#38BDF8'],
    ],
    bamboos: [
      [-29, -31],
      [22, 34],
      [-35, -10],
    ],
    landmarkStyle: 'radar',
    backPortal: { x: -52, z: -8 },
    nextPortal: { x: 52, z: 8 },
  },
  'summit-island': {
    grassHex: '#15803D',
    beachHex: '#FEF08A',
    accentHex: '#FACC15',
    habitPos: [-16, 4],
    mathPos: [14, -27],
    clockPos: [16, 4],
    tower5Pos: [0, 29],
    trashBinPos: [-14, -27],
    tuanGuruPos: [-48, -22],
    tallBuildingPos: [39, 39],
    mazePos: [-39, 39],
    civic: {
      hospitalPos: [27, -14],
      libraryPos: [-27, -14],
      policePos: [25, 19],
      firePos: [-25, 20],
      parkKeyPos: [35, 3],
      groundCoins: [
        [10, 16],
        [-10, 16],
        [0, -29],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: -35, z: 3, rotY: Math.PI / 2 },
      { type: 'scooter', x: 34, z: -3, rotY: -Math.PI / 2 },
      { type: 'motorcycle', x: 15, z: 33, rotY: Math.PI / 4 },
      { type: 'car', x: -15, z: 33, rotY: -Math.PI / 4 },
    ],
    trashItems: [
      [10, 16, 'Botol Plastik', 'Anorganik'],
      [-10, 16, 'Bungkus Jajan', 'Anorganik'],
      [22, -2, 'Daun Cemara Kering', 'Organik'],
      [-22, -2, 'Kertas Peta Lama', 'Kertas'],
      [0, -29, 'Kaleng Minuman', 'Anorganik'],
    ],
    palms: [
      [48, 18, 1.1],
      [-48, 25, 1.1],
      [20, -50, 1.1],
    ],
    pines: [
      [-36, -28, 1.25],
      [36, -28, 1.25],
      [-34, 30, 1.2],
      [34, 30, 1.2],
      [0, 52, 1.2],
      [0, -52, 1.2],
    ],
    lushTrees: [
      [-24, -33, 1.1],
      [24, -33, 1.1],
      [-26, 32, 1.1],
      [26, 32, 1.1],
      [50, -24, 1.1],
    ],
    bushes: [
      [-12, -11, '#FACC15'],
      [12, -11, '#FACC15'],
      [-8, 22, '#F43F5E'],
      [8, 22, '#38BDF8'],
      [0, -35, '#FB923C'],
    ],
    bamboos: [
      [-36, -6],
      [36, 12],
      [-8, -36],
    ],
    landmarkStyle: 'crown',
    backPortal: { x: -52, z: 10 },
    nextPortal: { x: 52, z: -10 },
  },
  'bonus-sky-arena': {
    grassHex: '#14B8A6',
    beachHex: '#FEF08A',
    accentHex: '#F97316',
    habitPos: [-25, 22],
    mathPos: [25, -22],
    clockPos: [-18, -19],
    tower5Pos: [0, 30],
    trashBinPos: [14, 15],
    tuanGuruPos: [48, 22],
    tallBuildingPos: [-39, -39],
    mazePos: [0, 55],
    civic: {
      hospitalPos: [-28, -16],
      libraryPos: [28, 16],
      policePos: [0, -30],
      firePos: [-26, 4],
      parkKeyPos: [34, -4],
      groundCoins: [
        [-14, 24],
        [14, -24],
        [24, 4],
      ],
    },
    vehicles: [
      { type: 'car', x: -12, z: 34, rotY: Math.PI / 2 },
      { type: 'motorcycle', x: 14, z: 34, rotY: -Math.PI / 2 },
      { type: 'scooter', x: 35, z: 10, rotY: 0 },
      { type: 'bicycle', x: -35, z: -10, rotY: Math.PI },
    ],
    trashItems: [
      [-10, 14, 'Botol Energi Kosong', 'Anorganik'],
      [18, -12, 'Kertas Peta Sirkuit', 'Kertas'],
      [-22, -8, 'Daun Pinus Kering', 'Organik'],
      [8, 24, 'Kaleng Minuman', 'Anorganik'],
      [-4, -24, 'Kardus Pitstop', 'Kertas'],
    ],
    palms: [
      [-49, 24, 1.15],
      [49, -24, 1.15],
      [-24, 50, 1.1],
    ],
    pines: [
      [35, 32, 1.25],
      [-35, -32, 1.2],
      [49, 10, 1.2],
      [-48, -22, 1.15],
      [18, -50, 1.15],
    ],
    lushTrees: [
      [-36, 26, 1.15],
      [26, 36, 1.1],
      [-24, -36, 1.1],
      [36, -30, 1.15],
    ],
    bushes: [
      [-14, -12, '#F97316'],
      [14, 12, '#FACC15'],
      [-12, 18, '#38BDF8'],
      [12, -18, '#F43F5E'],
    ],
    bamboos: [
      [38, 24],
      [-38, -14],
      [10, 38],
    ],
    landmarkStyle: 'windmill',
    backPortal: { x: -52, z: 10 },
    nextPortal: { x: 52, z: -10 },
  },
  'bonus-galaxy-festival': {
    grassHex: '#059669',
    beachHex: '#FDE68A',
    accentHex: '#EC4899',
    habitPos: [25, 22],
    mathPos: [-25, -22],
    clockPos: [19, -18],
    tower5Pos: [29, -2],
    trashBinPos: [-14, 16],
    tuanGuruPos: [-48, 24],
    tallBuildingPos: [39, 39],
    mazePos: [-39, -39],
    civic: {
      hospitalPos: [26, -24],
      libraryPos: [-26, 22],
      policePos: [-16, -28],
      firePos: [18, 28],
      parkKeyPos: [-35, -2],
      groundCoins: [
        [10, 18],
        [-10, -18],
        [20, 6],
      ],
    },
    vehicles: [
      { type: 'car', x: 0, z: 36, rotY: 0 },
      { type: 'motorcycle', x: -34, z: 12, rotY: Math.PI / 2 },
      { type: 'scooter', x: 34, z: -12, rotY: -Math.PI / 2 },
      { type: 'bicycle', x: 0, z: -36, rotY: Math.PI },
    ],
    trashItems: [
      [8, 16, 'Kertas Konfeti Festival', 'Kertas'],
      [-18, 10, 'Botol Jus Festival', 'Anorganik'],
      [22, -10, 'Kelopak Bunga Kering', 'Organik'],
      [-8, -22, 'Gelas Plastik', 'Anorganik'],
      [14, 24, 'Kardus Hadiah', 'Kertas'],
    ],
    palms: [
      [50, 26, 1.15],
      [-50, -26, 1.15],
      [22, 50, 1.1],
    ],
    pines: [
      [-36, 32, 1.25],
      [36, -32, 1.25],
      [-48, 12, 1.2],
      [48, -12, 1.2],
      [0, -52, 1.2],
    ],
    lushTrees: [
      [-34, -30, 1.15],
      [34, 30, 1.15],
      [-22, 34, 1.1],
      [22, -34, 1.1],
    ],
    bushes: [
      [-14, 12, '#EC4899'],
      [14, -12, '#FACC15'],
      [-12, -18, '#A855F7'],
      [12, 18, '#38BDF8'],
      [0, 28, '#F43F5E'],
    ],
    bamboos: [
      [-38, 20],
      [38, -20],
      [-12, -38],
    ],
    landmarkStyle: 'crown',
    backPortal: { x: -52, z: 10 },
    nextPortal: { x: 52, z: -10 },
  },
  'english-island': {
    grassHex: '#10B981',
    beachHex: '#FEF3C7',
    accentHex: '#1D4ED8',
    habitPos: [-25, 18],
    mathPos: [25, -18],
    clockPos: [-17, -15],
    tower5Pos: [4, 29],
    trashBinPos: [14, 11],
    tuanGuruPos: [-48, 22],
    tallBuildingPos: [39, 39],
    mazePos: [-39, -39],
    civic: {
      hospitalPos: [-28, -20],
      libraryPos: [27, 17],
      policePos: [-32, 3],
      firePos: [-19, 30],
      parkKeyPos: [35, -3],
      groundCoins: [
        [-12, 22],
        [20, -4],
        [-7, -28],
      ],
    },
    vehicles: [
      { type: 'bicycle', x: 35, z: -12, rotY: Math.PI / 2 },
      { type: 'scooter', x: -12, z: 36, rotY: 0 },
      { type: 'motorcycle', x: -35, z: -10, rotY: -Math.PI / 2 },
      { type: 'car', x: 18, z: 34, rotY: Math.PI / 4 },
    ],
    trashItems: [
      [-10, 17, 'Plastic Water Bottle', 'Anorganik'],
      [11, 2, 'Snack Wrapper', 'Anorganik'],
      [-21, 7, 'Dry Garden Leaves', 'Organik'],
      [29, -23, 'Notebook Paper', 'Kertas'],
      [-2, -26, 'Soda Can', 'Anorganik'],
    ],
    palms: [
      [49, 24, 1.15],
      [-49, -18, 1.05],
      [25, 51, 1.1],
      [-26, -50, 1.1],
    ],
    pines: [
      [-37, -28, 1.15],
      [34, -30, 1.2],
      [49, -24, 1.1],
      [22, -49, 1.15],
      [-33, 40, 1.0],
    ],
    lushTrees: [
      [-38, 22, 1.15],
      [-6, 37, 1.1],
      [33, 35, 1.15],
      [-21, -35, 1.05],
      [51, 8, 1.1],
    ],
    bushes: [
      [-15, 9, '#F43F5E'],
      [15, -9, '#FACC15'],
      [-7, -19, '#38BDF8'],
      [6, 17, '#FB923C'],
      [-36, -12, '#F43F5E'],
      [28, 3, '#FACC15'],
    ],
    bamboos: [
      [29, -35],
      [-36, 11],
      [37, 22],
    ],
    landmarkStyle: 'book',
    backPortal: { x: -52, z: 10 },
    nextPortal: { x: 52, z: -10 },
  },
};

function buildIslandUniqueMonument(
  scene: Scene,
  style: IslandLayoutConfig['landmarkStyle'],
  colorHex: string,
  shadow: ShadowGenerator,
  animatedMeshes: BuiltIslandWorld['animatedMeshes'],
  originX = 0,
  originZ = -30.5,
  platforms?: PlatformCollider[],
) {
  if (!style) return;
  const mon = new TransformNode(`mon_${style}`, scene);
  mon.position = new Vector3(originX, 0.45, originZ);
  platforms?.push({
    id: `mon_col_${style}`,
    minX: originX - 2.4,
    maxX: originX + 2.4,
    minZ: originZ - 2.0,
    maxZ: originZ + 2.0,
    minY: 0,
    topY: 4.5,
  });

  if (style === 'book') {
    const pedestal = MeshBuilder.CreateBox('monBookPed', { width: 4.5, height: 2.2, depth: 3.4 }, scene);
    pedestal.position.y = 1.1;
    pedestal.material = mat(scene, 'monBookPedM', '#EFF6FF');
    pedestal.parent = mon;
    shadow.addShadowCaster(pedestal);

    const leftPage = MeshBuilder.CreateBox('monBookL', { width: 2.4, height: 0.35, depth: 3.2 }, scene);
    leftPage.position = new Vector3(-1.1, 2.7, 0);
    leftPage.rotation.z = 0.28;
    leftPage.material = mat(scene, 'monBookLM', '#FFFFFF');
    leftPage.parent = mon;

    const rightPage = MeshBuilder.CreateBox('monBookR', { width: 2.4, height: 0.35, depth: 3.2 }, scene);
    rightPage.position = new Vector3(1.1, 2.7, 0);
    rightPage.rotation.z = -0.28;
    rightPage.material = mat(scene, 'monBookRM', '#F8FAFC');
    rightPage.parent = mon;

    const spine = MeshBuilder.CreateBox('monBookSpine', { width: 0.45, height: 0.5, depth: 3.3 }, scene);
    spine.position = new Vector3(0, 2.4, 0);
    spine.material = mat(scene, 'monBookSpM', colorHex);
    spine.parent = mon;
  } else if (style === 'abacus') {
    for (const px of [-2.2, 2.2]) {
      const post = MeshBuilder.CreateBox(`monAbPost_${px}`, { width: 0.55, height: 5.5, depth: 0.55 }, scene);
      post.position = new Vector3(px, 2.75, 0);
      post.material = mat(scene, `monAbPostM_${px}`, '#1E3A8A');
      post.parent = mon;
      shadow.addShadowCaster(post);
    }
    const barColors = ['#EF4444', '#FACC15', '#10B981'];
    barColors.forEach((bCol, rIdx) => {
      const bar = MeshBuilder.CreateBox(`monAbBar_${rIdx}`, { width: 4.6, height: 0.22, depth: 0.22 }, scene);
      bar.position.y = 1.6 + rIdx * 1.4;
      bar.material = mat(scene, `monAbBarM_${rIdx}`, '#CBD5E1');
      bar.parent = mon;
      for (let b = -1; b <= 1; b++) {
        const bead = MeshBuilder.CreateSphere(`monAbBead_${rIdx}_${b}`, { diameter: 0.85 }, scene);
        bead.position = new Vector3(b * 1.15, 1.6 + rIdx * 1.4, 0);
        bead.material = mat(scene, `monAbBeadM_${rIdx}_${b}`, bCol);
        bead.parent = mon;
      }
    });
  } else if (style === 'observatory') {
    const base = MeshBuilder.CreateCylinder('monObsBase', { diameter: 5.4, height: 4.0, tessellation: 12 }, scene);
    base.position.y = 2.0;
    base.material = mat(scene, 'monObsBaseM', '#EDE9FE');
    base.parent = mon;
    shadow.addShadowCaster(base);

    const dome = MeshBuilder.CreateSphere('monObsDome', { diameter: 5.2, slice: 0.5 }, scene);
    dome.position.y = 4.0;
    dome.material = mat(scene, 'monObsDomeM', colorHex);
    dome.parent = mon;

    const scope = MeshBuilder.CreateCylinder('monObsScope', { diameter: 0.7, height: 3.2, tessellation: 10 }, scene);
    scope.position = new Vector3(0.6, 5.5, 1.4);
    scope.rotation.x = Math.PI / 3;
    scope.material = mat(scene, 'monObsScopeM', '#FACC15');
    scope.parent = mon;
  } else if (style === 'windmill') {
    const tower = MeshBuilder.CreateCylinder(
      'monWindTower',
      { diameterTop: 2.2, diameterBottom: 4.0, height: 6.4, tessellation: 8 },
      scene,
    );
    tower.position.y = 3.2;
    tower.material = mat(scene, 'monWindTowerM', '#FFFFFF');
    tower.parent = mon;
    shadow.addShadowCaster(tower);

    const rotor = new TransformNode('monWindRotor', scene);
    rotor.position = new Vector3(0, 5.6, 1.35);
    rotor.parent = mon;
    for (let i = 0; i < 4; i++) {
      const blade = MeshBuilder.CreateBox(`monWindB_${i}`, { width: 0.55, height: 3.2, depth: 0.12 }, scene);
      blade.position = new Vector3(
        Math.sin((i * Math.PI) / 2) * 1.5,
        Math.cos((i * Math.PI) / 2) * 1.5,
        0,
      );
      blade.rotation.z = -(i * Math.PI) / 2;
      blade.material = mat(scene, `monWindBM_${i}`, colorHex);
      blade.parent = rotor;
    }
    animatedMeshes.push({ mesh: rotor, speed: 1.5, baseY: 5.6, spin: true, spinAxis: 'z' });
  } else if (style === 'pillars') {
    for (const px of [-2.4, 2.4]) {
      const col = MeshBuilder.CreateCylinder(`monPil_${px}`, { diameter: 1.3, height: 6.0, tessellation: 10 }, scene);
      col.position = new Vector3(px, 3.0, 0);
      col.material = mat(scene, `monPilM_${px}`, '#1E3A8A');
      col.parent = mon;
      shadow.addShadowCaster(col);
    }
    const arch = MeshBuilder.CreateBox('monPilArch', { width: 6.6, height: 1.0, depth: 1.4 }, scene);
    arch.position.y = 6.3;
    arch.material = mat(scene, 'monPilArchM', '#FACC15');
    arch.parent = mon;
  } else if (style === 'radar') {
    const mast = MeshBuilder.CreateCylinder('monRadMast', { diameter: 1.8, height: 5.2, tessellation: 8 }, scene);
    mast.position.y = 2.6;
    mast.material = mat(scene, 'monRadMastM', '#E0F2FE');
    mast.parent = mon;
    shadow.addShadowCaster(mast);

    const dish = MeshBuilder.CreateCylinder(
      'monRadDish',
      { diameterTop: 4.2, diameterBottom: 0.6, height: 1.4, tessellation: 16 },
      scene,
    );
    dish.position = new Vector3(0, 5.8, 0.5);
    dish.rotation.x = 0.6;
    dish.material = mat(scene, 'monRadDishM', colorHex, colorHex);
    dish.parent = mon;
    animatedMeshes.push({ mesh: dish, speed: 1.4, baseY: 5.8, spin: true });
  } else {
    // Crown monument for Summit Island
    const plinth = MeshBuilder.CreateCylinder('monCrownP', { diameter: 5.2, height: 3.4, tessellation: 10 }, scene);
    plinth.position.y = 1.7;
    plinth.material = mat(scene, 'monCrownPM', '#1E293B');
    plinth.parent = mon;
    shadow.addShadowCaster(plinth);

    const crown = MeshBuilder.CreateTorus('monCrownRing', { diameter: 3.8, thickness: 0.7, tessellation: 14 }, scene);
    crown.position.y = 4.3;
    crown.material = mat(scene, 'monCrownRingM', '#FACC15', '#CA8A04');
    crown.parent = mon;
    animatedMeshes.push({ mesh: crown, speed: 2.0, baseY: 4.3, spin: true });
  }
}

export function buildIslandWorld(
  scene: Scene,
  islandSlug: string,
): BuiltIslandWorld {
  const layout = ISLAND_LAYOUTS[islandSlug] || ISLAND_LAYOUTS['smile-central'];
  const visualTheme = getIslandVisualTheme(islandSlug);
  const islandShape = getIslandShape(islandSlug);
  const islandIdx = getIslandIndex(islandSlug);
  const currentHour = new Date().getHours();
  const isEvening = currentHour >= 18 || currentHour < 6;
  const isAfternoon = currentHour >= 15 && currentHour < 18;
  const [sr, sg, sb] = visualTheme.skyRgb;

  if (isEvening) {
    scene.clearColor = new Color4(0.11, 0.18, 0.34, 1);
    scene.fogColor = new Color3(0.11, 0.18, 0.34);
  } else if (isAfternoon) {
    scene.clearColor = new Color4(Math.min(1, sr + 0.08), Math.min(1, sg), Math.min(1, sb), 1);
    scene.fogColor = new Color3(Math.min(1, sr + 0.08), Math.min(1, sg), Math.min(1, sb));
  } else {
    scene.clearColor = new Color4(sr, sg, sb, 1);
    scene.fogColor = new Color3(sr, sg, sb);
  }
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0018;

  const hemi = new HemisphericLight('hemiLight', new Vector3(0, 1, 0), scene);
  hemi.intensity = isEvening ? 0.78 : 0.92;
  hemi.groundColor = new Color3(0.32, 0.55, 0.65);

  const dir = new DirectionalLight('sunLight', new Vector3(-0.45, -1, 0.35), scene);
  dir.position = new Vector3(45, 72, -38);
  dir.intensity = isEvening ? 0.65 : 1.08;

  const shadowGenerator = new ShadowGenerator(1024, dir);
  shadowGenerator.useBlurExponentialShadowMap = true;
  shadowGenerator.blurKernel = 12;

  const ocean = MeshBuilder.CreateDisc('ocean', { radius: 560, tessellation: 52 }, scene);
  ocean.rotation.x = Math.PI / 2;
  ocean.position.y = -0.92;
  ocean.material = mat(scene, 'oceanMat', isEvening ? '#0369A1' : visualTheme.oceanHex, visualTheme.oceanHex);

  const islandRadius = islandShape === 'square' ? 102 : islandShape === 'diamond' ? 114 : 106;
  const shallowSeaMat = mat(scene, 'shallowSeaMat', visualTheme.shallowSeaHex, visualTheme.oceanHex, 0.65);

  let shallowSea: Mesh;
  if (islandShape === 'square') {
    shallowSea = MeshBuilder.CreateBox(
      'shallowSea',
      { width: islandRadius * 2.54, height: 0.24, depth: islandRadius * 2.54 },
      scene,
    );
    const beach = MeshBuilder.CreateBox(
      'beach',
      { width: islandRadius * 2.22, height: 0.75, depth: islandRadius * 2.22 },
      scene,
    );
    beach.position.y = -0.52;
    beach.material = mat(scene, 'sandMat', layout.beachHex);
    beach.receiveShadows = true;

    const grass = MeshBuilder.CreateBox(
      'grass',
      { width: islandRadius * 2, height: 0.65, depth: islandRadius * 2 },
      scene,
    );
    grass.position.y = -0.32;
    grass.material = mat(scene, 'grassMat', layout.grassHex);
    grass.receiveShadows = true;
  } else if (islandShape === 'diamond') {
    shallowSea = MeshBuilder.CreateBox(
      'shallowSea',
      { width: islandRadius * 1.28 * Math.SQRT2, height: 0.24, depth: islandRadius * 1.28 * Math.SQRT2 },
      scene,
    );
    shallowSea.rotation.y = Math.PI / 4;

    const beach = MeshBuilder.CreateBox(
      'beach',
      { width: islandRadius * 1.11 * Math.SQRT2, height: 0.75, depth: islandRadius * 1.11 * Math.SQRT2 },
      scene,
    );
    beach.rotation.y = Math.PI / 4;
    beach.position.y = -0.52;
    beach.material = mat(scene, 'sandMat', layout.beachHex);
    beach.receiveShadows = true;

    const grass = MeshBuilder.CreateBox(
      'grass',
      { width: islandRadius * Math.SQRT2, height: 0.65, depth: islandRadius * Math.SQRT2 },
      scene,
    );
    grass.rotation.y = Math.PI / 4;
    grass.position.y = -0.32;
    grass.material = mat(scene, 'grassMat', layout.grassHex);
    grass.receiveShadows = true;
  } else {
    shallowSea = MeshBuilder.CreateCylinder(
      'shallowSea',
      { diameter: islandRadius * 2.58, height: 0.24, tessellation: 44 },
      scene,
    );
    const beach = MeshBuilder.CreateCylinder(
      'beach',
      { diameter: islandRadius * 2.24, height: 0.75, tessellation: 44 },
      scene,
    );
    beach.position.y = -0.52;
    beach.material = mat(scene, 'sandMat', layout.beachHex);
    beach.receiveShadows = true;

    const grass = MeshBuilder.CreateCylinder(
      'grass',
      { diameter: islandRadius * 2, height: 0.65, tessellation: 44 },
      scene,
    );
    grass.position.y = -0.32;
    grass.material = mat(scene, 'grassMat', layout.grassHex);
    grass.receiveShadows = true;
  }
  shallowSea.position.y = -0.84;
  shallowSea.material = shallowSeaMat;

  const hotspots: InteractiveHotspot[] = [];
  const platforms: PlatformCollider[] = [];
  const pierZones: PierZone[] = [];
  const vehicles: VehicleActor[] = [];
  const npcRigs: AvatarRig[] = [];
  const animatedMeshes: BuiltIslandWorld['animatedMeshes'] = [];
  const movingActors: MovingWorldActor[] = [];
  const customAnimators: ((dt: number, timeAcc: number) => void)[] = [];

  // Fluffy multi-puff clouds drifting smoothly across the expanded island sky
  const cloudMatHex = isEvening ? '#CBD5E1' : '#FFFFFF';
  for (let i = 0; i < 10; i++) {
    const baseAngle = (i / 10) * Math.PI * 2;
    const orbitR = 136 + (i % 3) * 16;
    const baseY = 29 + (i % 3) * 3.5;
    const cloudGroup = new TransformNode(`cloud_${i}`, scene);
    cloudGroup.position = new Vector3(Math.cos(baseAngle) * orbitR, baseY, Math.sin(baseAngle) * orbitR);

    const cMat = mat(scene, `cloudMat_${i}`, cloudMatHex, '#E2E8F0', 0.94);
    const puffs: [number, number, number, number, number, number][] = [
      [0, 0, 0, 8.2 + (i % 3) * 2.4, 2.4, 4.8],
      [-3.8, -0.35, 0.5, 5.2, 1.8, 3.8],
      [3.9, -0.3, -0.4, 5.6, 1.9, 4.0],
    ];
    puffs.forEach(([px, py, pz, w, h, d], pi) => {
      const puff = MeshBuilder.CreateBox(`cloud_${i}_${pi}`, { width: w, height: h, depth: d }, scene);
      puff.position = new Vector3(px, py, pz);
      puff.material = cMat;
      puff.parent = cloudGroup;
    });

    const driftSpd = 0.013 + (i % 3) * 0.003;
    customAnimators.push((_dt, timeAcc) => {
      const a = baseAngle + timeAcc * driftSpd;
      cloudGroup.position.x = Math.cos(a) * orbitR;
      cloudGroup.position.z = Math.sin(a) * orbitR;
      cloudGroup.position.y = baseY + Math.sin(timeAcc * 0.45 + i) * 0.45;
      cloudGroup.rotation.y = -a;
    });
  }

  customAnimators.push((_dt, timeAcc) => {
    shallowSea.position.y = -0.84 + Math.sin(timeAcc * 1.25) * 0.055;
    shallowSeaMat.alpha = 0.62 + Math.sin(timeAcc * 1.6) * 0.06;
  });

  const isEng = islandSlug === 'english-island';

  // Dead-center themed Fountain Pool with unique level statue/artifact + shape-specific road layout + Traffic Lights
  buildCenterFourTierFountain(scene, islandSlug, platforms, shadowGenerator, customAnimators, isEng);
  if (islandShape === 'square') {
    buildSquareAndCrossRoads(scene, islandSlug, platforms, customAnimators);
  } else if (islandShape === 'diamond') {
    buildDiamondMobaRoads(scene, islandSlug, platforms, customAnimators);
  } else {
    buildCenterRingRoad(scene, 13.0, islandSlug);
    buildRingRoad(scene, 64.0, islandSlug);
  }
  if (isEvening) {
    buildNightFireworksFestival(scene, islandSlug, islandRadius, customAnimators);
  }

  const shapeDist = (x: number, z: number) => {
    if (islandShape === 'square') return Math.max(Math.abs(x), Math.abs(z));
    if (islandShape === 'diamond') return Math.abs(x) + Math.abs(z);
    return Math.hypot(x, z);
  };

  const innerMaxSD = islandShape === 'square' ? 55.5 : islandShape === 'diamond' ? 57.5 : 57.0;

  // Exact road, traffic-pole & shoreline belt exclusion covering every lane, curb & intersection
  const isRoadOrFountainBelt = (x: number, z: number, allowCoast = false) => {
    const centerBlockR = islandShape === 'circle' ? 16.5 : 17.2;
    if (Math.hypot(x, z) < centerBlockR) return true;
    const coastLimit = islandRadius - (allowCoast ? 1.8 : 3.4);
    if (islandShape === 'square') {
      const m = Math.max(Math.abs(x), Math.abs(z));
      if ((Math.abs(x) < 4.9 || Math.abs(z) < 4.9) && m < 67.5) return true;
      if (m >= 56.8 && m <= 67.2) return true;
      if (m > coastLimit) return true;
      return false;
    }
    if (islandShape === 'diamond') {
      const d = Math.abs(x) + Math.abs(z);
      if ((Math.abs(x) < 4.9 || Math.abs(z) < 4.9) && d < 73.5) return true;
      if (d >= 59.0 && d <= 73.0) return true;
      if (
        Math.hypot(x - 66, z) < 5.9 ||
        Math.hypot(x + 66, z) < 5.9 ||
        Math.hypot(x, z - 66) < 5.9 ||
        Math.hypot(x, z + 66) < 5.9
      ) {
        return true;
      }
      if (d > coastLimit) return true;
      return false;
    }
    const r = Math.hypot(x, z);
    if (r >= 58.6 && r <= 69.4) return true;
    if (r > coastLimit) return true;
    return false;
  };

  interface FootprintExtent {
    negX: number;
    posX: number;
    negZ: number;
    posZ: number;
  }
  const placedBoxes: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];

  const isFootprintClearOfRoads = (cx: number, cz: number, ext: FootprintExtent, allowCoast = false): boolean => {
    const pad = 0.85;
    const minX = cx - ext.negX - pad;
    const maxX = cx + ext.posX + pad;
    const minZ = cz - ext.negZ - pad;
    const maxZ = cz + ext.posZ + pad;
    const stepsX = Math.max(2, Math.ceil((maxX - minX) / 1.4));
    const stepsZ = Math.max(2, Math.ceil((maxZ - minZ) / 1.4));
    for (let ix = 0; ix <= stepsX; ix++) {
      const sx = minX + ((maxX - minX) * ix) / stepsX;
      for (let iz = 0; iz <= stepsZ; iz++) {
        const sz = minZ + ((maxZ - minZ) * iz) / stepsZ;
        if (isRoadOrFountainBelt(sx, sz, allowCoast)) return false;
      }
    }
    return true;
  };

  const isFootprintFree = (
    cx: number,
    cz: number,
    ext: FootprintExtent,
    clearance = 1.4,
    allowCoast = false,
  ): boolean => {
    if (!isFootprintClearOfRoads(cx, cz, ext, allowCoast)) return false;
    const minX = cx - ext.negX - clearance;
    const maxX = cx + ext.posX + clearance;
    const minZ = cz - ext.negZ - clearance;
    const maxZ = cz + ext.posZ + clearance;
    for (const b of placedBoxes) {
      if (maxX > b.minX && minX < b.maxX && maxZ > b.minZ && minZ < b.maxZ) {
        return false;
      }
    }
    return true;
  };

  const registerFootprint = (cx: number, cz: number, ext: FootprintExtent) => {
    placedBoxes.push({
      minX: cx - ext.negX,
      maxX: cx + ext.posX,
      minZ: cz - ext.negZ,
      maxZ: cz + ext.posZ,
    });
  };

  // Relocate main stage/plaza cleanly away from center ring road, crossroads, and outer roads
  const sqStageQuadrants: [number, number][] = [
    [28, -28],
    [-28, -28],
    [-28, 28],
    [28, 28],
  ];
  const dmStageQuadrants: [number, number][] = [
    [20.5, -20.5],
    [-20.5, -20.5],
    [-20.5, 20.5],
    [20.5, 20.5],
  ];
  const stagePos: [number, number] =
    islandShape === 'square'
      ? sqStageQuadrants[islandIdx % 4]
      : islandShape === 'diamond'
        ? dmStageQuadrants[islandIdx % 4]
        : [0, -27.5];
  const monPos: [number, number] =
    islandShape === 'circle'
      ? [0, -33.5]
      : islandShape === 'diamond'
        ? [stagePos[0] + (stagePos[0] >= 0 ? 2.6 : -2.6), stagePos[1] + (stagePos[1] >= 0 ? 2.6 : -2.6)]
        : [stagePos[0] + (stagePos[0] >= 0 ? 4.2 : -4.2), stagePos[1] + (stagePos[1] >= 0 ? 4.2 : -4.2)];
  const stageNpcPos: [number, number] =
    islandShape === 'circle'
      ? [0, islandSlug === 'harmony-island' ? -24.5 : -23.5]
      : islandShape === 'diamond'
        ? [stagePos[0] - (stagePos[0] >= 0 ? 2.4 : -2.4), stagePos[1] - (stagePos[1] >= 0 ? 2.4 : -2.4)]
        : [stagePos[0] - (stagePos[0] >= 0 ? 3.8 : -3.8), stagePos[1] - (stagePos[1] >= 0 ? 3.8 : -3.8)];

  const stageHalfR = islandSlug === 'smile-central' ? 11.2 : islandShape === 'diamond' ? 6.2 : 10.2;
  registerFootprint(stagePos[0], stagePos[1], { negX: stageHalfR, posX: stageHalfR, negZ: stageHalfR, posZ: stageHalfR });
  if (isEng) {
    registerFootprint(0, -21.0, { negX: 4.0, posX: 4.0, negZ: 1.0, posZ: 1.0 });
    registerFootprint(-8.5, -23.5, { negX: 1.4, posX: 1.4, negZ: 1.4, posZ: 1.4 });
    registerFootprint(8.5, -23.5, { negX: 1.4, posX: 1.4, negZ: 1.4, posZ: 1.4 });
    registerFootprint(-9.5, -30.5, { negX: 1.5, posX: 1.5, negZ: 1.5, posZ: 1.5 });
    registerFootprint(9.5, -30.5, { negX: 1.5, posX: 1.5, negZ: 1.5, posZ: 1.5 });
  }

  const placedInteriorCenters: [number, number][] = [stagePos, monPos, stageNpcPos];
  if (islandSlug === 'smile-central') {
    placedInteriorCenters.push([-10.5, -24.0]);
  }
  if (isEng) {
    placedInteriorCenters.push([0, -21.0], [-8.5, -23.5], [8.5, -23.5], [-9.5, -30.5], [9.5, -30.5]);
  }

  const rotateByIsland = (p: [number, number], extraAngle = 0): [number, number] => {
    const a = islandIdx * 0.45 + extraAngle;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  };

  const placeInteriorBuilding = (
    p: [number, number],
    ext: FootprintExtent,
    allowOuterFallback = false,
    clearance = 1.6,
  ): [number, number] => {
    const baseP = islandIdx > 0 && !isEng ? rotateByIsland(p) : p;
    const r = Math.hypot(baseP[0], baseP[1]);
    const ang0 = Math.atan2(baseP[1], baseP[0]);
    const targetR = Math.max(22.0, Math.min(48.0, r * 1.48));
    const initX = Math.round(Math.cos(ang0) * targetR * 10) / 10;
    const initZ = Math.round(Math.sin(ang0) * targetR * 10) / 10;

    if (shapeDist(initX, initZ) <= innerMaxSD && isFootprintFree(initX, initZ, ext, clearance)) {
      registerFootprint(initX, initZ, ext);
      placedInteriorCenters.push([initX, initZ]);
      return [initX, initZ];
    }

    // Concentric polar search inside town ring
    for (const rad of [targetR, 27, 34, 41, 47, 23, 52]) {
      for (let step = 0; step < 36; step++) {
        const a = ang0 + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * ((Math.PI * 2) / 36);
        const [tx, tz] = getCoastalPoint(islandShape, Math.min(rad, innerMaxSD - 2), a, 0);
        if (isFootprintFree(tx, tz, ext, clearance)) {
          registerFootprint(tx, tz, ext);
          placedInteriorCenters.push([tx, tz]);
          return [tx, tz];
        }
      }
    }

    // Fine cartesian grid scan across all 4 interior quadrants
    const scanMax = innerMaxSD - 1;
    const gridPts: { x: number; z: number; dAng: number }[] = [];
    for (let gx = -scanMax; gx <= scanMax; gx += 2.5) {
      for (let gz = -scanMax; gz <= scanMax; gz += 2.5) {
        const sd = shapeDist(gx, gz);
        if (sd > scanMax || Math.hypot(gx, gz) < 18.0) continue;
        let da = Math.abs(Math.atan2(gz, gx) - ang0);
        if (da > Math.PI) da = Math.PI * 2 - da;
        gridPts.push({ x: Math.round(gx * 10) / 10, z: Math.round(gz * 10) / 10, dAng: da });
      }
    }
    gridPts.sort((a, b) => a.dAng - b.dAng);
    for (const gp of gridPts) {
      if (isFootprintFree(gp.x, gp.z, ext, clearance)) {
        registerFootprint(gp.x, gp.z, ext);
        placedInteriorCenters.push([gp.x, gp.z]);
        return [gp.x, gp.z];
      }
    }
    for (const gp of gridPts) {
      if (isFootprintFree(gp.x, gp.z, ext, 0.7)) {
        registerFootprint(gp.x, gp.z, ext);
        placedInteriorCenters.push([gp.x, gp.z]);
        return [gp.x, gp.z];
      }
    }

    // On compact Diamond islands, overflow non-mandatory-inner structures cleanly to outer park boulevard
    if (allowOuterFallback || islandShape === 'diamond') {
      const outerRings = islandShape === 'diamond' ? [82, 88, 94, 78, 99] : [78, 84, 90, 74];
      for (const rad of outerRings) {
        for (let step = 0; step < 48; step++) {
          const a = ang0 + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * ((Math.PI * 2) / 48);
          const [tx, tz] = getCoastalPoint(islandShape, rad, a, 0);
          if (isFootprintFree(tx, tz, ext, clearance)) {
            registerFootprint(tx, tz, ext);
            placedInteriorCenters.push([tx, tz]);
            return [tx, tz];
          }
        }
      }
    }

    // Last-resort interior scan with minimum 0.35m clearance (still strictly road-clear!)
    for (const gp of gridPts) {
      if (isFootprintFree(gp.x, gp.z, ext, 0.35)) {
        registerFootprint(gp.x, gp.z, ext);
        placedInteriorCenters.push([gp.x, gp.z]);
        return [gp.x, gp.z];
      }
    }
    registerFootprint(initX, initZ, ext);
    placedInteriorCenters.push([initX, initZ]);
    return [initX, initZ];
  };

  const pullInsideRoad = (
    p: [number, number],
    maxCenterR: number,
    minCenterR = 20.0,
    margin = 1.1,
  ): [number, number] => {
    const baseP = islandIdx > 0 && !isEng ? rotateByIsland(p, 0.25) : p;
    const r = Math.hypot(baseP[0], baseP[1]);
    const ang = Math.atan2(baseP[1], baseP[0]);
    const scaled = r < 0.001 ? minCenterR : Math.max(minCenterR, Math.min(Math.min(maxCenterR, innerMaxSD), r * 1.46));
    let cx = Math.round(Math.cos(ang) * scaled * 10) / 10;
    let cz = Math.round(Math.sin(ang) * scaled * 10) / 10;
    const spotExt: FootprintExtent = { negX: margin, posX: margin, negZ: margin, posZ: margin };
    const isPointValid = (tx: number, tz: number) =>
      shapeDist(tx, tz) <= innerMaxSD &&
      Math.hypot(tx, tz) >= minCenterR &&
      isFootprintClearOfRoads(tx, tz, spotExt) &&
      !placedBoxes.some(
        (b) => tx + margin > b.minX && tx - margin < b.maxX && tz + margin > b.minZ && tz - margin < b.maxZ,
      );
    if (!isPointValid(cx, cz)) {
      let fixed = false;
      for (const rad of [29, 36, 42, 24, 48, 32]) {
        for (let s = 0; s <= 32; s++) {
          const a = ang + (s % 2 === 0 ? 1 : -1) * Math.ceil(s / 2) * (Math.PI / 16);
          const [tx, tz] = getCoastalPoint(islandShape, rad, a, 0);
          if (isPointValid(tx, tz)) {
            cx = tx;
            cz = tz;
            fixed = true;
            break;
          }
        }
        if (fixed) break;
      }
      if (!fixed) {
        const scanLim = innerMaxSD - 2;
        for (let gx = -scanLim; gx <= scanLim && !fixed; gx += 3) {
          for (let gz = -scanLim; gz <= scanLim && !fixed; gz += 3) {
            if (isPointValid(gx, gz)) {
              cx = gx;
              cz = gz;
              fixed = true;
            }
          }
        }
      }
    }
    return [cx, cz];
  };

  const placeOuterBuilding = (
    p: [number, number],
    ext: FootprintExtent,
    minSD: number,
    maxSD: number,
    clearance = 1.8,
  ): [number, number] => {
    const baseP = islandIdx > 0 && !isEng ? rotateByIsland(p, 0.35) : p;
    const ang0 = Math.atan2(baseP[1], baseP[0]);
    const startSD = Math.max(minSD, Math.min(maxSD, Math.hypot(baseP[0], baseP[1]) * 1.42));
    const rings = [startSD, (minSD + maxSD) / 2, minSD + 2, maxSD - 2, maxSD, minSD];
    for (const sd of rings) {
      for (let s = 0; s < 48; s++) {
        const a = ang0 + (s % 2 === 0 ? 1 : -1) * Math.ceil(s / 2) * ((Math.PI * 2) / 48);
        const [tx, tz] = getCoastalPoint(islandShape, sd, a, 0);
        if (isFootprintFree(tx, tz, ext, clearance)) {
          registerFootprint(tx, tz, ext);
          placedInteriorCenters.push([tx, tz]);
          return [tx, tz];
        }
      }
    }
    // Fine grid fallback in outer park
    for (let gx = -maxSD; gx <= maxSD; gx += 3) {
      for (let gz = -maxSD; gz <= maxSD; gz += 3) {
        const sd = shapeDist(gx, gz);
        if (sd < minSD || sd > maxSD) continue;
        if (isFootprintFree(gx, gz, ext, 1.0)) {
          registerFootprint(gx, gz, ext);
          placedInteriorCenters.push([gx, gz]);
          return [gx, gz];
        }
      }
    }
    const [fx, fz] = getCoastalPoint(islandShape, (minSD + maxSD) / 2, ang0 + 0.35, 0);
    registerFootprint(fx, fz, ext);
    return [fx, fz];
  };

  const scaleOuterPortal = (p: { x: number; z: number }): { x: number; z: number } => {
    const rot = islandIdx > 0 ? rotateByIsland([p.x, p.z], 0.2) : [p.x, p.z];
    const ang = Math.atan2(rot[1], rot[0]);
    const targetSD = islandShape === 'diamond' ? 84 : islandShape === 'square' ? 80 : 78;
    const ext: FootprintExtent = { negX: 2.5, posX: 2.5, negZ: 2.5, posZ: 2.5 };
    for (const sd of [targetSD, targetSD + 5, targetSD - 3]) {
      for (let s = 0; s < 36; s++) {
        const a = ang + (s % 2 === 0 ? 1 : -1) * Math.ceil(s / 2) * ((Math.PI * 2) / 36);
        const [tx, tz] = getCoastalPoint(islandShape, sd, a, 0);
        if (isFootprintFree(tx, tz, ext, 1.5)) {
          const rx = Math.round(tx);
          const rz = Math.round(tz);
          registerFootprint(rx, rz, ext);
          return { x: rx, z: rz };
        }
      }
    }
    const [fx, fz] = getCoastalPoint(islandShape, targetSD, ang + 0.35, 0);
    registerFootprint(Math.round(fx), Math.round(fz), ext);
    return { x: Math.round(fx), z: Math.round(fz) };
  };

  const smileCentralPortals: [number, number][] = [
    [-78, 0],
    [78, -8],
    [0, -78],
    [0, 78],
  ];
  if (islandSlug === 'smile-central') {
    for (const [px, pz] of smileCentralPortals) {
      registerFootprint(px, pz, { negX: 2.6, posX: 2.6, negZ: 2.6, posZ: 2.6 });
    }
    registerFootprint(-10.5, -24.0, { negX: 2.6, posX: 2.6, negZ: 1.5, posZ: 1.5 });
  }
  const safeBackPortal = layout.backPortal ? scaleOuterPortal(layout.backPortal) : undefined;
  const safeNextPortal = layout.nextPortal ? scaleOuterPortal(layout.nextPortal) : undefined;

  // Exact per-building footprints (including staircases, awnings, flags, pads)
  const EXT = {
    habit: { negX: 2.0, posX: 2.0, negZ: 1.6, posZ: 1.6 },
    math: { negX: 2.2, posX: 2.2, negZ: 2.2, posZ: 2.2 },
    clock: { negX: 2.2, posX: 2.2, negZ: 2.2, posZ: 2.2 },
    trashBin: { negX: 2.3, posX: 2.3, negZ: 1.2, posZ: 1.2 },
    tower5: { negX: 6.2, posX: 5.0, negZ: 3.2, posZ: 4.6 },
    hospital: { negX: 4.1, posX: 6.1, negZ: 3.4, posZ: 3.4 },
    library: { negX: 6.1, posX: 4.1, negZ: 3.4, posZ: 3.4 },
    police: { negX: 2.6, posX: 2.6, negZ: 2.2, posZ: 2.2 },
    fire: { negX: 2.8, posX: 4.8, negZ: 2.4, posZ: 2.4 },
    tallBuilding: { negX: 6.4, posX: 6.4, negZ: 6.8, posZ: 6.4 },
    educationOffice: { negX: 6.6, posX: 6.6, negZ: 6.6, posZ: 6.6 },
    maze: { negX: 8.0, posX: 8.0, negZ: 8.0, posZ: 8.0 },
    tuanGuru: { negX: 2.5, posX: 2.5, negZ: 2.5, posZ: 2.5 },
    house: { negX: 3.75, posX: 3.75, negZ: 3.3, posZ: 3.3 },
    alunAlun: { negX: 6.2, posX: 6.2, negZ: 6.2, posZ: 6.2 },
    grove: { negX: 4.0, posX: 4.0, negZ: 4.0, posZ: 4.0 },
    market: { negX: 2.3, posX: 2.3, negZ: 1.9, posZ: 1.9 },
    engVillage: { negX: 5.3, posX: 5.3, negZ: 5.3, posZ: 5.3 },
    kite: { negX: 3.0, posX: 3.0, negZ: 3.0, posZ: 3.0 },
    marble: { negX: 2.8, posX: 2.8, negZ: 2.8, posZ: 2.8 },
    uks: { negX: 2.7, posX: 2.7, negZ: 2.2, posZ: 3.0 },
    pmr: { negX: 2.7, posX: 2.7, negZ: 2.2, posZ: 3.0 },
    pramuka: { negX: 3.0, posX: 3.7, negZ: 3.0, posZ: 3.0 },
    lighthouse: { negX: 4.9, posX: 4.9, negZ: 4.9, posZ: 4.9 },
    pier: { negX: 3.6, posX: 3.6, negZ: 3.6, posZ: 3.6 },
  };

  // Place core interior buildings first so tour/quest stations remain inside the town ring
  const safeHabitPos = placeInteriorBuilding(layout.habitPos, EXT.habit, false, 1.4);
  const safeMathPos = placeInteriorBuilding(layout.mathPos, EXT.math, false, 1.4);
  const safeClockPos = placeInteriorBuilding(layout.clockPos, EXT.clock, false, 1.4);
  const safeTrashBinPos = placeInteriorBuilding(layout.trashBinPos, EXT.trashBin, false, 1.2);
  const safeCivic: CivicPlacementConfig = {
    ...layout.civic,
    hospitalPos: placeInteriorBuilding(layout.civic.hospitalPos, EXT.hospital, false, 1.6),
    libraryPos: placeInteriorBuilding(layout.civic.libraryPos, EXT.library, false, 1.6),
    policePos: placeInteriorBuilding(layout.civic.policePos, EXT.police, false, 1.4),
    firePos: placeInteriorBuilding(layout.civic.firePos, EXT.fire, false, 1.5),
    groundCoins: layout.civic.groundCoins.map(([gx, gz]) => pullInsideRoad([gx, gz], 51.5, 20.5)),
  };

  const outerMinSD = islandShape === 'diamond' ? 84.0 : islandShape === 'square' ? 76.0 : 78.0;
  const outerMaxSD = islandShape === 'diamond' ? 100.0 : islandShape === 'square' ? 91.0 : 95.0;
  const safeTallBuildingPos = placeOuterBuilding(layout.tallBuildingPos, EXT.tallBuilding, outerMinSD, outerMaxSD, 2.2);
  const safeMazePos = placeOuterBuilding(layout.mazePos, EXT.maze, outerMinSD + 2, outerMaxSD, 2.2);
  const safeTuanGuruPos = placeOuterBuilding(
    layout.tuanGuruPos,
    EXT.tuanGuru,
    islandShape === 'diamond' ? 78.0 : 73.5,
    outerMaxSD - 2,
    2.0,
  );

  hotspots.push(
    buildHabitBooth(scene, islandSlug, safeHabitPos[0], safeHabitPos[1], shadowGenerator, animatedMeshes, platforms),
  );
  hotspots.push(
    buildMathChallengeBooth(scene, islandSlug, safeMathPos[0], safeMathPos[1], shadowGenerator, animatedMeshes, platforms),
  );
  const clockTower = buildIslandClockTower(scene, safeClockPos[0], safeClockPos[1], shadowGenerator, isEng, platforms);
  hotspots.push(clockTower.hotspot);

  // Place Tower5 & remaining interior/park buildings after core town buildings
  const safeTower5Pos = placeInteriorBuilding(layout.tower5Pos, EXT.tower5, true, 1.6);
  buildFiveStoryJumpTower(
    scene,
    islandSlug,
    safeTower5Pos[0],
    safeTower5Pos[1],
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildCivicBuildings(scene, islandSlug, safeCivic, platforms, hotspots, shadowGenerator, animatedMeshes);

  // Gedung Tinggi Bertingkat (Bisa Dimasuki & Naik Sampai Atap) + Taman Labirin 5x5 + Aktivitas Pinggir Pantai/Laut
  buildEnterableTallBuilding(
    scene,
    islandSlug,
    safeTallBuildingPos[0],
    safeTallBuildingPos[1],
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildMazeGarden(
    scene,
    islandSlug,
    safeMazePos[0],
    safeMazePos[1],
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildCoastalLife(scene, islandSlug, islandRadius, shadowGenerator, movingActors, customAnimators, islandShape);

  // Choose collision-free coastal & town spots strictly away from roads, center fountain & buildings
  const existingAvoidPoints: [number, number][] = [
    safeHabitPos,
    safeMathPos,
    safeClockPos,
    safeTower5Pos,
    safeTrashBinPos,
    safeTuanGuruPos,
    safeTallBuildingPos,
    safeMazePos,
    safeCivic.hospitalPos,
    safeCivic.libraryPos,
    safeCivic.policePos,
    safeCivic.firePos,
    [0, 0],
    stagePos,
    monPos,
    stageNpcPos,
  ];
  if (isEng) {
    existingAvoidPoints.push([0, -21.0], [-8.5, -23.5], [8.5, -23.5], [-9.5, -30.5], [9.5, -30.5]);
  }
  if (safeBackPortal) existingAvoidPoints.push([safeBackPortal.x, safeBackPortal.z]);
  if (safeNextPortal) existingAvoidPoints.push([safeNextPortal.x, safeNextPortal.z]);
  if (islandSlug === 'smile-central') {
    existingAvoidPoints.push(...smileCentralPortals, [-10.5, -24.0]);
  }

  const pickClearSpot = (
    candidates: [number, number][],
    minDist: number,
    maxRadiusFromCenter?: number,
    minRadiusFromCenter = 0,
    ext: FootprintExtent = { negX: 3.0, posX: 3.0, negZ: 3.0, posZ: 3.0 },
    allowCoast = false,
  ): [number, number] => {
    const rotatedCandidates = rotateArrayByIndex(candidates, islandIdx);
    const clearance = Math.max(1.2, minDist * 0.14);
    for (const [cx, cz] of rotatedCandidates) {
      const sd = shapeDist(cx, cz);
      const cr = Math.hypot(cx, cz);
      if (maxRadiusFromCenter !== undefined && !allowCoast) {
        if (minRadiusFromCenter >= 70 ? sd > maxRadiusFromCenter + 8 : sd > innerMaxSD) continue;
      }
      if (cr < minRadiusFromCenter && sd < minRadiusFromCenter) continue;
      if (
        isFootprintFree(cx, cz, ext, clearance, allowCoast) &&
        existingAvoidPoints.every(([ax, az]) => Math.hypot(cx - ax, cz - az) >= minDist * 0.72)
      ) {
        registerFootprint(cx, cz, ext);
        existingAvoidPoints.push([cx, cz]);
        return [cx, cz];
      }
    }
    if (allowCoast) {
      const coastRad = maxRadiusFromCenter ?? islandRadius - 5.0;
      for (let i = 0; i < 48; i++) {
        const ang = ((i + islandIdx * 5) / 48) * Math.PI * 2 + 0.19;
        const [cx, cz] = getCoastalPoint(islandShape, coastRad, ang, 0);
        if (
          isFootprintFree(cx, cz, ext, 1.5, true) &&
          existingAvoidPoints.every(([ax, az]) => Math.hypot(cx - ax, cz - az) >= Math.max(10.0, minDist * 0.65))
        ) {
          registerFootprint(cx, cz, ext);
          existingAvoidPoints.push([cx, cz]);
          return [cx, cz];
        }
      }
    }
    if (minRadiusFromCenter >= 70) {
      return placeOuterBuilding(rotatedCandidates[0], ext, minRadiusFromCenter, maxRadiusFromCenter ?? outerMaxSD, 1.6);
    }
    return placeInteriorBuilding(rotatedCandidates[0], ext, true, clearance);
  };

  const shoreAngles = [0.65, 1.35, 2.05, 2.75, 3.65, 4.35, 5.05, 5.75];
  const shoreCandidates: [number, number][] = shoreAngles.map((a) =>
    getCoastalPoint(islandShape, islandRadius - 4.0, a, 0),
  );
  const fishingPos = pickClearSpot(shoreCandidates, 16, islandRadius - 4.0, islandRadius - 10, EXT.pier, true);
  const boatRacePos = pickClearSpot(
    shoreCandidates.filter(([sx, sz]) => Math.hypot(sx - fishingPos[0], sz - fishingPos[1]) > 38),
    16,
    islandRadius - 4.0,
    islandRadius - 10,
    EXT.pier,
    true,
  );
  const lighthouseAngles = [0.42, 1.12, 1.92, 2.85, 4.12, 5.25];
  const lighthouseCandidates: [number, number][] = lighthouseAngles.map((a) =>
    getCoastalPoint(islandShape, islandRadius - 6.8, a, 0),
  );
  const lighthousePos = pickClearSpot(
    lighthouseCandidates,
    16,
    islandRadius - 6.8,
    islandRadius - 12,
    EXT.lighthouse,
    true,
  );
  const educationOfficePos = placeOuterBuilding(
    [79, 26],
    EXT.educationOffice,
    outerMinSD,
    outerMaxSD,
    2.2,
  );
  existingAvoidPoints.push(educationOfficePos);
  buildEducationOfficeBuilding(
    scene,
    islandSlug,
    educationOfficePos[0],
    educationOfficePos[1],
    platforms,
    hotspots,
    npcRigs,
    shadowGenerator,
    animatedMeshes,
    customAnimators,
    isEng,
  );
  buildLighthouse(
    scene,
    islandSlug,
    lighthousePos[0],
    lighthousePos[1],
    isEvening,
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
    customAnimators,
    isEng,
  );
  buildFlyingBirds(
    scene,
    islandSlug,
    lighthousePos,
    islandRadius,
    shadowGenerator,
    customAnimators,
  );
  buildDragonBoats(
    scene,
    islandSlug,
    islandRadius,
    fishingPos,
    boatRacePos,
    shadowGenerator,
    customAnimators,
    islandShape,
  );
  buildCoastalJetSkis(
    scene,
    islandSlug,
    islandRadius,
    fishingPos,
    boatRacePos,
    shadowGenerator,
    customAnimators,
    islandShape,
  );
  const alunAlunPos = placeInteriorBuilding([24, 24], EXT.alunAlun, true, 1.6);
  existingAvoidPoints.push(alunAlunPos);
  buildAlunAlunPark(
    scene,
    islandSlug,
    alunAlunPos[0],
    alunAlunPos[1],
    platforms,
    shadowGenerator,
    customAnimators,
    isEng,
  );
  buildAllNewIslandLandmarks({
    scene,
    islandSlug,
    isEng,
    platforms,
    hotspots,
    shadowGenerator,
    customAnimators,
    placeSpot: (preferred, ext, minSD = outerMinSD - 6, maxSD = outerMaxSD) => {
      const pos = placeOuterBuilding(preferred, ext, minSD, maxSD, 2.0);
      existingAvoidPoints.push(pos);
      return pos;
    },
  });
  // 3 Dense Shady Tree Groves with NPCs sitting, relaxing & reading books
  const grovePos1 = placeInteriorBuilding([-24, 30], EXT.grove, true, 1.4);
  const grovePos2 = placeInteriorBuilding([25, -31], EXT.grove, true, 1.4);
  const grovePos3 = placeOuterBuilding(
    [-55, 62],
    EXT.grove,
    islandShape === 'diamond' ? 78.0 : 74.0,
    outerMaxSD,
    1.8,
  );
  existingAvoidPoints.push(grovePos1, grovePos2, grovePos3);
  const shadyGroves: [number, number][] = [grovePos1, grovePos2, grovePos3];
  shadyGroves.forEach(([gx, gz], gIdx) => {
    buildShadyReadingGrove(scene, islandSlug, gIdx, gx, gz, platforms, shadowGenerator, customAnimators, isEng);
  });
  // Keep Tuan Guru tour buildings inside town ring when possible; allow outer fallback only on ultra-tight layouts
  const marketPos = placeInteriorBuilding([-22, 22], EXT.market, false, 1.3);
  const englishVillagePos = placeInteriorBuilding([21, 25], EXT.engVillage, false, 1.5);
  const uksPos = placeInteriorBuilding([32, 26], EXT.uks, false, 1.3);
  const pmrPos = placeInteriorBuilding([-32, 19], EXT.pmr, false, 1.3);
  const pramukaPos = placeInteriorBuilding([30, -30], EXT.pramuka, false, 1.3);
  const kitePos = placeInteriorBuilding([27, 19], EXT.kite, true, 1.3);
  const marblePos = placeInteriorBuilding([-28, -19], EXT.marble, true, 1.3);
  existingAvoidPoints.push(marketPos, englishVillagePos, uksPos, pmrPos, pramukaPos, kitePos, marblePos);

  hotspots.push(
    buildFishingPier(
      scene,
      islandSlug,
      fishingPos[0],
      fishingPos[1],
      shadowGenerator,
      npcRigs,
      animatedMeshes,
      movingActors,
      pierZones,
      customAnimators,
      getShoreOutwardAngle(islandShape, fishingPos[0], fishingPos[1]),
    ),
  );
  hotspots.push(
    buildBoatRaceDock(
      scene,
      islandSlug,
      boatRacePos[0],
      boatRacePos[1],
      shadowGenerator,
      animatedMeshes,
      pierZones,
      customAnimators,
      getShoreOutwardAngle(islandShape, boatRacePos[0], boatRacePos[1]),
    ),
  );
  hotspots.push(buildSmartMarketStall(scene, islandSlug, marketPos[0], marketPos[1], shadowGenerator, animatedMeshes, platforms));
  hotspots.push(
    buildEnglishVillageZone(
      scene,
      islandSlug,
      englishVillagePos[0],
      englishVillagePos[1],
      shadowGenerator,
      npcRigs,
      animatedMeshes,
      platforms,
    ),
  );
  hotspots.push(buildKiteFieldZone(scene, islandSlug, kitePos[0], kitePos[1], shadowGenerator, customAnimators));
  hotspots.push(buildMarbleArenaZone(scene, islandSlug, marblePos[0], marblePos[1], shadowGenerator, animatedMeshes));
  hotspots.push(buildUksBuilding(scene, islandSlug, uksPos[0], uksPos[1], platforms, shadowGenerator, animatedMeshes));
  hotspots.push(buildPmrBuilding(scene, islandSlug, pmrPos[0], pmrPos[1], platforms, shadowGenerator, animatedMeshes));
  hotspots.push(
    buildPramukaBuilding(scene, islandSlug, pramukaPos[0], pramukaPos[1], platforms, shadowGenerator, animatedMeshes),
  );

  // 6 Walk-In Enterable Houses across every island (Personal Study House + 5 Neighborhood Private Homes)
  const studyHousePos = placeInteriorBuilding([25, -22], EXT.house, true, 1.5);
  const houseReadPos = placeInteriorBuilding([-35, 16], EXT.house, true, 1.5);
  const houseArtPos = placeInteriorBuilding([20, 35], EXT.house, true, 1.5);
  const houseCoastPos = placeOuterBuilding([76, 20], EXT.house, outerMinSD - 3, outerMaxSD, 1.8);
  const housePriv1Pos = placeInteriorBuilding([-22, -26], EXT.house, true, 1.5);
  const housePriv2Pos = placeOuterBuilding([-76, 24], EXT.house, outerMinSD - 3, outerMaxSD, 1.8);
  existingAvoidPoints.push(studyHousePos, houseReadPos, houseArtPos, houseCoastPos, housePriv1Pos, housePriv2Pos);

  buildEnterableHouse(
    scene,
    islandSlug,
    {
      houseId: 'study_house',
      originX: studyHousePos[0],
      originZ: studyHousePos[1],
      wallHex: '#FEFCE8',
      roofHex: '#F59E0B',
      trimHex: '#0D9488',
      rugHex: '#14B8A6',
      signTitle: isEng ? 'MY STUDY HOUSE · OPEN' : 'RUMAH BELAJAR PRIBADI',
      signBgHex: '#B45309',
      signTextHex: '#FEF08A',
      isStudyHouse: true,
      isEng,
    },
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildEnterableHouse(
    scene,
    islandSlug,
    {
      houseId: 'house_read',
      originX: houseReadPos[0],
      originZ: houseReadPos[1],
      wallHex: '#F8FAFC',
      roofHex: '#2563EB',
      trimHex: '#1E40AF',
      rugHex: '#3B82F6',
      signTitle: isEng ? 'SUNNY COTTAGE · OPEN' : 'RUMAH BACA · BISA MASUK',
      signBgHex: '#1E3A8A',
      isEng,
    },
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildEnterableHouse(
    scene,
    islandSlug,
    {
      houseId: 'house_art',
      originX: houseArtPos[0],
      originZ: houseArtPos[1],
      wallHex: '#FFF1F2',
      roofHex: '#E11D48',
      trimHex: '#BE123C',
      rugHex: '#FB7185',
      signTitle: isEng ? 'CREATIVE VILLA · OPEN' : 'RUMAH KREATIF · BISA MASUK',
      signBgHex: '#9F1239',
      isEng,
    },
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildEnterableHouse(
    scene,
    islandSlug,
    {
      houseId: 'house_coast',
      originX: houseCoastPos[0],
      originZ: houseCoastPos[1],
      wallHex: '#ECFDF5',
      roofHex: '#059669',
      trimHex: '#047857',
      rugHex: '#10B981',
      signTitle: isEng ? 'COASTAL VILLA · OPEN' : 'VILA PESISIR · BISA MASUK',
      signBgHex: '#065F46',
      isEng,
    },
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildEnterableHouse(
    scene,
    islandSlug,
    {
      houseId: 'house_priv1',
      originX: housePriv1Pos[0],
      originZ: housePriv1Pos[1],
      wallHex: '#F5F3FF',
      roofHex: '#7C3AED',
      trimHex: '#5B21B6',
      rugHex: '#A78BFA',
      signTitle: isEng ? 'PRIVATE HOME A · OPEN' : 'RUMAH PRIBADI A · BISA MASUK',
      signBgHex: '#4C1D95',
      isEng,
    },
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );
  buildEnterableHouse(
    scene,
    islandSlug,
    {
      houseId: 'house_priv2',
      originX: housePriv2Pos[0],
      originZ: housePriv2Pos[1],
      wallHex: '#FFF7ED',
      roofHex: '#EA580C',
      trimHex: '#C2410C',
      rugHex: '#FB923C',
      signTitle: isEng ? 'PRIVATE HOME B · OPEN' : 'RUMAH PRIBADI B · BISA MASUK',
      signBgHex: '#9A3412',
      isEng,
    },
    platforms,
    hotspots,
    shadowGenerator,
    animatedMeshes,
  );

  // Eco Cleanup Challenge: 5 scattered trash pickups + 1 sorted trash bin station
  hotspots.push(
    buildTrashBinStation(scene, islandSlug, safeTrashBinPos[0], safeTrashBinPos[1], shadowGenerator, platforms),
  );
  layout.trashItems.forEach(([tx, tz, tLabel, tCat], idx) => {
    const [stx, stz] = pullInsideRoad([tx, tz], 51.5, 19.5, 1.35);
    hotspots.push(
      buildTrashPickup(
        scene,
        `trash_${islandSlug}_${idx + 1}`,
        `trash_${islandSlug}_${idx + 1}`,
        tLabel,
        tCat,
        stx,
        stz,
        animatedMeshes,
        isEng,
      ),
    );
  });

  const carShapeVariants: ('sedan' | 'suv' | 'sport' | 'cyber')[] = ['sedan', 'suv', 'sport', 'cyber'];
  const islandCarShape = carShapeVariants[islandIdx % carShapeVariants.length];
  const resolvedVehicleSpots: { x: number; z: number }[] = [];
  const vehExt: FootprintExtent = { negX: 2.1, posX: 2.1, negZ: 2.4, posZ: 2.4 };
  layout.vehicles.forEach((spot, vIdx) => {
    // Place parked starting vehicles cleanly inside the town ring strictly clear of roads & all building boxes
    let [vx, vz] = pullInsideRoad([spot.x, spot.z], 53.5, 20.5, 2.3);
    const conflict =
      !isFootprintFree(vx, vz, vehExt, 1.0) ||
      existingAvoidPoints.some(([ax, az]) => Math.hypot(vx - ax, vz - az) < 5.0);
    if (conflict) {
      let foundAlt = false;
      const baseAng = Math.atan2(vz, vx);
      for (const rad of [44.0, 36.0, 28.0, 50.0, 23.0]) {
        for (let step = 0; step <= 36; step++) {
          const ang = baseAng + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 18);
          const [cx, cz] = getCoastalPoint(islandShape, rad, ang, 0);
          if (
            shapeDist(cx, cz) <= innerMaxSD &&
            isFootprintFree(cx, cz, vehExt, 1.0) &&
            existingAvoidPoints.every(([ax, az]) => Math.hypot(cx - ax, cz - az) >= 5.0)
          ) {
            vx = cx;
            vz = cz;
            foundAlt = true;
            break;
          }
        }
        if (foundAlt) break;
      }
      if (!foundAlt) {
        const scanLim = innerMaxSD - 2.5;
        for (let gx = -scanLim; gx <= scanLim && !foundAlt; gx += 3) {
          for (let gz = -scanLim; gz <= scanLim && !foundAlt; gz += 3) {
            if (
              shapeDist(gx, gz) <= innerMaxSD &&
              Math.hypot(gx, gz) >= 19.5 &&
              isFootprintFree(gx, gz, vehExt, 0.8) &&
              existingAvoidPoints.every(([ax, az]) => Math.hypot(gx - ax, gz - az) >= 4.5)
            ) {
              vx = gx;
              vz = gz;
              foundAlt = true;
            }
          }
        }
      }
    }
    registerFootprint(vx, vz, vehExt);
    existingAvoidPoints.push([vx, vz]);
    resolvedVehicleSpots.push({ x: vx, z: vz });

    const carShape = spot.type === 'car' ? carShapeVariants[(islandIdx + vIdx) % carShapeVariants.length] : islandCarShape;
    const built = buildDriveableVehicleMesh(
      scene,
      `${islandSlug}_${spot.type}`,
      spot.type,
      shadowGenerator,
      isEng,
      getIslandVisualTheme(islandSlug),
      carShape,
      islandIdx + vIdx,
    );
    const originPos = new Vector3(vx, 0, vz);
    built.node.position = originPos.clone();
    built.node.rotation.y = spot.rotY;
    const vehicleId = `veh_${islandSlug}_${spot.type}`;
    vehicles.push({
      id: vehicleId,
      vehicleType: spot.type,
      label: built.label,
      speed: built.speed,
      seatOffsetY: built.seatOffsetY,
      mesh: built.node,
      wheels: built.wheels,
      originPos,
    });
    hotspots.push({
      id: vehicleId,
      kind: 'vehicle',
      label: isEng ? `Ride ${built.label}` : `Naik ${built.label}`,
      sublabel: isEng
        ? 'Press [E] to drive vehicle · [F] to dismount'
        : 'Tekan [E] untuk mengendarai kendaraan · [F] untuk turun',
      position: originPos.clone(),
      radius: 3.1,
      vehicleId,
      vehicleType: spot.type,
      mesh: built.node,
    });
  });

  const vTheme = getIslandVisualTheme(islandSlug);

  // Build shape-appropriate road loops (Square & Diamond use 4-way crossroad + perimeter highways)
  const sqCarLoop: [number, number][] = [
    [1.7, -62.5],
    [1.7, -14.2],
    [14.2, -1.7],
    [62.5, -1.7],
    [62.5, 62.5],
    [-1.7, 62.5],
    [-1.7, 14.2],
    [-14.2, 1.7],
    [-62.5, 1.7],
    [-62.5, -62.5],
  ];
  const sqOuterLoop: [number, number][] = [
    [64.4, 64.4],
    [64.4, -64.4],
    [-64.4, -64.4],
    [-64.4, 64.4],
  ];
  const sqBikeLoop: [number, number][] = [
    [-59.4, -59.4],
    [59.4, -59.4],
    [59.4, 59.4],
    [-59.4, 59.4],
  ];
  const dmCarLoop: [number, number][] = [
    [1.7, -65.0],
    [1.7, -14.2],
    [14.2, -1.7],
    [65.0, -1.7],
    [0, 65.5],
    [-1.7, 14.2],
    [-14.2, 1.7],
    [-65.0, 1.7],
  ];
  const dmOuterLoop: [number, number][] = [
    [0, 67.5],
    [67.5, 0],
    [0, -67.5],
    [-67.5, 0],
  ];
  const dmBikeLoop: [number, number][] = [
    [0, -62.2],
    [62.2, 0],
    [0, 62.2],
    [-62.2, 0],
  ];

  const makeRoadPath = (
    kind: 'car' | 'outer' | 'bike',
    speed: number,
    phaseFrac: number,
  ): PolylineActorPath | undefined => {
    if (islandShape === 'circle') return undefined;
    const pts =
      islandShape === 'square'
        ? kind === 'car'
          ? sqCarLoop
          : kind === 'outer'
            ? sqOuterLoop
            : sqBikeLoop
        : kind === 'car'
          ? dmCarLoop
          : kind === 'outer'
            ? dmOuterLoop
            : dmBikeLoop;
    const p = makePolylineActorPath(pts, speed, 0);
    p.offsetDist = phaseFrac * p.totalLen;
    return p;
  };

  const mbg = buildServiceBusOrVan(
    scene,
    'mobil_mbg',
    isEng ? 'HEALTHY LUNCH VAN' : 'MOBIL MBG · GIZI GRATIS',
    vTheme.vanBodyHex,
    vTheme.vanStripeHex,
    vTheme.vanSignBgHex,
    vTheme.vanSignTextHex,
    shadowGenerator,
    islandIdx,
  );
  movingActors.push({
    node: mbg.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 63.5,
    radiusZ: 63.5,
    angularSpeed: 0.13,
    phase: 0.5,
    polylinePath: makeRoadPath('car', 8.5, 0.08),
    wheels: mbg.wheels,
  });

  const policeCar = buildPoliceCarVehicle(
    scene,
    `polisi_${islandSlug}`,
    isEng ? 'PATROL POLICE · 110' : 'MOBIL POLISI · 110',
    shadowGenerator,
    islandIdx,
  );
  movingActors.push({
    node: policeCar.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 63.5,
    radiusZ: 63.5,
    angularSpeed: 0.13,
    phase: 3.65,
    polylinePath: makeRoadPath('car', 8.8, 0.58),
    wheels: policeCar.wheels,
  });

  const schoolBus = buildServiceBusOrVan(
    scene,
    'bus_sekolah',
    isEng ? 'ENGLISH SCHOOL BUS' : 'BUS SEKOLAH',
    vTheme.busBodyHex,
    vTheme.busStripeHex,
    vTheme.busSignBgHex,
    vTheme.busSignTextHex,
    shadowGenerator,
    islandIdx + 1,
  );
  movingActors.push({
    node: schoolBus.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 66.1,
    radiusZ: 66.1,
    angularSpeed: -0.11,
    phase: 0.0,
    polylinePath: makeRoadPath('outer', -7.4, 0.0),
    wheels: schoolBus.wheels,
  });

  const fireTruck = buildFireTruckVehicle(
    scene,
    `damkar_${islandSlug}`,
    isEng ? 'FIRE TRUCK · 113' : 'MOBIL DAMKAR · 113',
    shadowGenerator,
    islandIdx,
  );
  movingActors.push({
    node: fireTruck.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 66.1,
    radiusZ: 66.1,
    angularSpeed: -0.11,
    phase: 2.1,
    polylinePath: makeRoadPath('outer', -7.4, 0.33),
    wheels: fireTruck.wheels,
  });

  const ambulanceCar = buildAmbulanceVehicle(
    scene,
    `ambulans_${islandSlug}`,
    isEng ? 'AMBULANCE · 118' : 'MOBIL AMBULANS · 118',
    shadowGenerator,
    islandIdx,
  );
  movingActors.push({
    node: ambulanceCar.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 66.1,
    radiusZ: 66.1,
    angularSpeed: -0.11,
    phase: 4.2,
    polylinePath: makeRoadPath('outer', -7.4, 0.66),
    wheels: ambulanceCar.wheels,
  });

  // 3 Pengendara Aktif (Motor, Sepeda, dan Skuter Listrik) di lajur khusus aspal
  const motoRider = buildNpcVehicleRider(
    scene,
    `moto_${islandSlug}`,
    'motorcycle',
    isEng ? 'Motorbike Rider' : 'Pengendara Motor',
    vTheme.riderShirts[0],
    '#F3C6A5',
    shadowGenerator,
    vTheme.riderPants[0],
    vTheme.riderAccessories[0],
    vTheme,
    islandIdx,
  );
  movingActors.push({
    node: motoRider.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 61.4,
    radiusZ: 61.4,
    angularSpeed: 0.16,
    phase: 0.2,
    polylinePath: makeRoadPath('bike', 9.8, 0.05),
    wheels: motoRider.wheels,
    rig: motoRider.rig,
    vehiclePose: 'motorcycle',
  });

  const bikeRider = buildNpcVehicleRider(
    scene,
    `bike_${islandSlug}`,
    'bicycle',
    isEng ? 'Cyclist' : 'Pesepeda Santai',
    vTheme.riderShirts[1],
    '#E5B28A',
    shadowGenerator,
    vTheme.riderPants[1],
    vTheme.riderAccessories[1],
    vTheme,
    islandIdx + 1,
  );
  movingActors.push({
    node: bikeRider.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 61.4,
    radiusZ: 61.4,
    angularSpeed: 0.16,
    phase: 2.3,
    polylinePath: makeRoadPath('bike', 9.8, 0.38),
    wheels: bikeRider.wheels,
    rig: bikeRider.rig,
    vehiclePose: 'bicycle',
  });

  const scooterRider = buildNpcVehicleRider(
    scene,
    `scoot_${islandSlug}`,
    'scooter',
    isEng ? 'Scooter Rider' : 'Pengendara Skuter',
    vTheme.riderShirts[2],
    '#F7D5BA',
    shadowGenerator,
    vTheme.riderPants[2],
    vTheme.riderAccessories[2],
    vTheme,
    islandIdx,
  );
  movingActors.push({
    node: scooterRider.node,
    centerX: 0,
    centerZ: 0,
    radiusX: 61.4,
    radiusZ: 61.4,
    angularSpeed: 0.16,
    phase: 4.4,
    polylinePath: makeRoadPath('bike', 9.8, 0.71),
    wheels: scooterRider.wheels,
    rig: scooterRider.rig,
    vehiclePose: 'scooter',
  });

  const walker1 = buildAvatarRig(
    scene,
    `npc_walk_1_${islandSlug}`,
    {
      gender: vTheme.walker1.gender,
      hairStyle: vTheme.walker1.gender === 'female' ? 'ponytail' : 'short',
      hairColor: vTheme.walker1.hair,
      shirtColor: vTheme.walker1.shirt,
      pantsColor: vTheme.walker1.pants,
      shoeColor: '#FFFFFF',
      skinColor: '#F3C6A5',
      accessory: vTheme.walker1.accessory,
      characterName: isEng ? 'Student Guide' : 'Siswa Patroli',
    },
    isEng ? 'Student Guide' : 'Siswa Patroli',
    shadowGenerator,
  );

  const walker2 = buildAvatarRig(
    scene,
    `npc_walk_2_${islandSlug}`,
    {
      gender: vTheme.walker2.gender,
      hairStyle: vTheme.walker2.gender === 'female' ? 'bob' : 'short',
      hairColor: vTheme.walker2.hair,
      shirtColor: vTheme.walker2.shirt,
      pantsColor: vTheme.walker2.pants,
      shoeColor: '#0F172A',
      skinColor: '#E5B28A',
      accessory: vTheme.walker2.accessory,
      characterName: isEng ? 'Town Officer' : 'Petugas Kota',
    },
    isEng ? 'Town Officer' : 'Petugas Kota',
    shadowGenerator,
  );

  if (islandSlug === 'smile-central') {
    const plaza = MeshBuilder.CreateCylinder('plaza', { diameter: 22, height: 0.16, tessellation: 20 }, scene);
    plaza.position = new Vector3(0, 0.04, -27.5);
    plaza.material = mat(scene, 'plazaMat', '#F8FAFC');
    plaza.receiveShadows = true;

    const pavFloor = MeshBuilder.CreateBox('pavFloor', { width: 11, height: 0.45, depth: 11 }, scene);
    pavFloor.position = new Vector3(0, 0.22, -30.5);
    pavFloor.material = mat(scene, 'pavFloorMat', '#FFFFFF');
    pavFloor.receiveShadows = true;

    const roof = MeshBuilder.CreateCylinder(
      'pavRoof',
      { diameterTop: 0.4, diameterBottom: 14, height: 3.4, tessellation: 4 },
      scene,
    );
    roof.position = new Vector3(0, 5.8, -30.5);
    roof.rotation.y = Math.PI / 4;
    roof.material = mat(scene, 'pavRoofMat', '#1D4ED8');
    shadowGenerator.addShadowCaster(roof);

    const pavPilMat = mat(scene, 'pavPilMat', '#F1F5F9');
    const pavCapMat = mat(scene, 'pavCapMat', '#FACC15');
    for (const [px, pz] of [
      [-4.35, -34.85],
      [4.35, -34.85],
      [-4.35, -26.15],
      [4.35, -26.15],
    ] as [number, number][]) {
      const pil = MeshBuilder.CreateCylinder(
        `pavPil_${px}_${pz}`,
        { diameter: 0.48, height: 3.74, tessellation: 12 },
        scene,
      );
      pil.position = new Vector3(px, 2.28, pz);
      pil.material = pavPilMat;
      shadowGenerator.addShadowCaster(pil);

      const plinth = MeshBuilder.CreateBox(`pavPlinth_${px}_${pz}`, { width: 0.72, height: 0.26, depth: 0.72 }, scene);
      plinth.position = new Vector3(px, 0.56, pz);
      plinth.material = pavCapMat;

      const cap = MeshBuilder.CreateBox(`pavCap_${px}_${pz}`, { width: 0.72, height: 0.22, depth: 0.72 }, scene);
      cap.position = new Vector3(px, 4.08, pz);
      cap.material = pavCapMat;
    }

    const boardPost = MeshBuilder.CreateBox('boardPost', { width: 4.4, height: 2.8, depth: 0.3 }, scene);
    boardPost.position = new Vector3(-10.5, 1.5, -24.0);
    boardPost.rotation.y = 0.5;
    boardPost.material = mat(scene, 'boardMat', '#1E3A8A');
    shadowGenerator.addShadowCaster(boardPost);

    hotspots.push({
      id: 'central_board',
      kind: 'board',
      label: 'Papan Informasi & Peta 8 Level',
      sublabel: 'Tekan [E] untuk melihat peta pulau, syarat misi & level',
      position: new Vector3(-10.5, 0, -24.0),
      radius: 3.6,
    });

    const arkaRig = buildAvatarRig(
      scene,
      'npc_arka',
      {
        gender: 'male',
        hairStyle: 'spiky',
        hairColor: '#0F172A',
        shirtColor: '#FACC15',
        pantsColor: '#1D4ED8',
        skinColor: '#F3C6A5',
        accessory: 'explorer_hat',
        characterName: 'Pemandu Arka',
      },
      'Pemandu Arka · Level 1',
      shadowGenerator,
    );
    arkaRig.root.position = new Vector3(0, 0, -24.0);
    npcRigs.push(arkaRig);

    hotspots.push({
      id: 'npc_arka',
      kind: 'npc',
      label: 'Pemandu Arka',
      sublabel: 'Tekan [E] untuk Misi Level 1: Orientasi & Anti-Bullying',
      position: new Vector3(0, 0, -24.0),
      radius: 3.5,
      questCode: 'SQ-CENTRAL-01',
    });

    hotspots.push(buildPortal(scene, 'p_lit', smileCentralPortals[0][0], smileCentralPortals[0][1], '#2563EB', 'LITERACY ISLAND', 'literacy-island', animatedMeshes));
    hotspots.push(buildPortal(scene, 'p_num', smileCentralPortals[1][0], smileCentralPortals[1][1], '#EAB308', 'NUMERACY ISLAND', 'numeracy-island', animatedMeshes));
    hotspots.push(buildPortal(scene, 'p_hots', smileCentralPortals[2][0], smileCentralPortals[2][1], '#7C3AED', 'HOTS ISLAND (Lv.3)', 'hots-island', animatedMeshes));
    hotspots.push(buildPortal(scene, 'p_eng', smileCentralPortals[3][0], smileCentralPortals[3][1], '#059669', 'KAMPUNG INGGRIS ISLAND', 'english-island', animatedMeshes));
  } else if (islandSlug === 'harmony-island') {
    const harmonyPlaza = MeshBuilder.CreateCylinder(
      'harmonyPlaza',
      { diameter: 18, height: 0.16, tessellation: 20 },
      scene,
    );
    harmonyPlaza.position = new Vector3(stagePos[0], 0.04, stagePos[1]);
    harmonyPlaza.material = mat(scene, 'harmonyPlazaMat', '#FEF3C7');
    harmonyPlaza.receiveShadows = true;

    const dharmaRig = buildAvatarRig(
      scene,
      'npc_dharma',
      {
        gender: 'male',
        hairStyle: 'short',
        hairColor: '#451A03',
        shirtColor: '#10B981',
        pantsColor: '#1E293B',
        skinColor: '#D99B72',
        accessory: 'glasses',
        characterName: 'Tetua Dharma',
      },
      'Tetua Dharma · Level 5',
      shadowGenerator,
    );
    dharmaRig.root.position = new Vector3(stageNpcPos[0], 0, stageNpcPos[1]);
    npcRigs.push(dharmaRig);

    hotspots.push({
      id: 'npc_dharma',
      kind: 'npc',
      label: 'Tetua Bijak Dharma',
      sublabel: 'Tekan [E] untuk Misi Level 5: Harmoni Iman & Akhlak',
      position: new Vector3(stageNpcPos[0], 0, stageNpcPos[1]),
      radius: 3.6,
      questCode: 'SQ-HARMONY-01',
    });

    const bp = safeBackPortal || { x: -78, z: 12 };
    const np = safeNextPortal || { x: 78, z: 12 };
    hotspots.push(buildPortal(scene, 'p_central', bp.x, bp.z, '#10B981', 'SMILE CENTRAL', 'smile-central', animatedMeshes));
    hotspots.push(buildPortal(scene, 'p_master', np.x, np.z, '#1D4ED8', 'MASTER ISLAND (Lv.6)', 'master-island', animatedMeshes));
  } else {
    const landmarkConfig: Record<
      string,
      {
        color: string;
        npcName: string;
        npcTitle: string;
        questCode: string;
        shirt: string;
        nextIsland: string;
        nextLabel: string;
      }
    > = {
      'literacy-island': {
        color: '#2563EB',
        npcName: 'Kak Maya',
        npcTitle: 'Kak Maya · Level 2',
        questCode: 'SQ-LIT-01',
        shirt: '#2563EB',
        nextIsland: 'numeracy-island',
        nextLabel: 'NUMERACY ISLAND',
      },
      'numeracy-island': {
        color: '#EAB308',
        npcName: 'Pak Dimas',
        npcTitle: 'Pak Dimas · Level 2',
        questCode: 'SQ-NUM-01',
        shirt: '#FACC15',
        nextIsland: 'hots-island',
        nextLabel: 'HOTS ISLAND (Lv.3)',
      },
      'hots-island': {
        color: '#7C3AED',
        npcName: 'Jurnalis Raka',
        npcTitle: 'Jurnalis Raka · Level 3',
        questCode: 'SQ-HOTS-01',
        shirt: '#7C3AED',
        nextIsland: 'life-skill-island',
        nextLabel: 'LIFE SKILL (Lv.4)',
      },
      'life-skill-island': {
        color: '#10B981',
        npcName: 'Konselor Nadia',
        npcTitle: 'Konselor Nadia · Level 4',
        questCode: 'SQ-LIFE-01',
        shirt: '#10B981',
        nextIsland: 'harmony-island',
        nextLabel: 'HARMONY & FAITH (Lv.5)',
      },
      'master-island': {
        color: '#1D4ED8',
        npcName: 'Komandan Tari',
        npcTitle: 'Komandan Tari · Level 6',
        questCode: 'SQ-MASTER-01',
        shirt: '#1D4ED8',
        nextIsland: 'innovation-island',
        nextLabel: 'INNOVATION (Lv.7)',
      },
      'innovation-island': {
        color: '#0EA5E9',
        npcName: 'Peneliti Bima',
        npcTitle: 'Peneliti Bima · Level 7',
        questCode: 'SQ-INNOV-01',
        shirt: '#0EA5E9',
        nextIsland: 'summit-island',
        nextLabel: 'CHAMPION SUMMIT (Lv.8)',
      },
      'summit-island': {
        color: '#FACC15',
        npcName: 'Ketua Dewan Sinta',
        npcTitle: 'Ketua Sinta · Level 8',
        questCode: 'SQ-SUMMIT-01',
        shirt: '#FACC15',
        nextIsland: 'bonus-sky-arena',
        nextLabel: 'BONUS SKY ARENA (Lv.9)',
      },
      'bonus-sky-arena': {
        color: '#F97316',
        npcName: 'Kapten Sirkuit Reno',
        npcTitle: 'Kapten Reno · Bonus Lv.9',
        questCode: 'SQ-BONUS-09',
        shirt: '#F97316',
        nextIsland: 'bonus-galaxy-festival',
        nextLabel: 'STARLIGHT FESTIVAL (Lv.10)',
      },
      'bonus-galaxy-festival': {
        color: '#EC4899',
        npcName: 'Maestro Lintang',
        npcTitle: 'Maestro Lintang · Bonus Lv.10',
        questCode: 'SQ-BONUS-10',
        shirt: '#EC4899',
        nextIsland: 'smile-central',
        nextLabel: 'SMILE CENTRAL',
      },
      'english-island': {
        color: '#059669',
        npcName: 'Miss Clara',
        npcTitle: 'Miss Clara · English Tutor',
        questCode: 'SQ-ENG-01',
        shirt: '#EC4899',
        nextIsland: 'smile-central',
        nextLabel: 'SMILE CENTRAL',
      },
    };

    const cfg = landmarkConfig[islandSlug] || landmarkConfig['literacy-island'];

    const stageDiam = islandShape === 'diamond' ? 12 : 20;
    const stage = MeshBuilder.CreateCylinder('stage', { diameter: stageDiam, height: 0.45, tessellation: 16 }, scene);
    stage.position = new Vector3(stagePos[0], 0.22, stagePos[1]);
    stage.material = mat(scene, 'stageMat', '#FFFFFF');
    stage.receiveShadows = true;

    buildIslandUniqueMonument(
      scene,
      layout.landmarkStyle,
      cfg.color,
      shadowGenerator,
      animatedMeshes,
      monPos[0],
      monPos[1],
      platforms,
    );

    if (isEng) {
      buildEnglishObjectsShowcase(scene, shadowGenerator, animatedMeshes);
    }

    const npcRig = buildAvatarRig(
      scene,
      `npc_${islandSlug}`,
      {
        gender:
          islandSlug === 'life-skill-island' ||
          islandSlug === 'master-island' ||
          islandSlug === 'summit-island' ||
          islandSlug === 'literacy-island' ||
          islandSlug === 'english-island'
            ? 'female'
            : 'male',
        hairStyle: islandSlug === 'english-island' ? 'ponytail' : 'short',
        hairColor: islandSlug === 'english-island' ? '#92400E' : '#1E293B',
        shirtColor: cfg.shirt,
        pantsColor: '#0F172A',
        skinColor: '#F3C6A5',
        accessory: 'glasses',
        characterName: cfg.npcName,
      },
      cfg.npcTitle,
      shadowGenerator,
    );
    npcRig.root.position = new Vector3(stageNpcPos[0], 0.45, stageNpcPos[1]);
    npcRigs.push(npcRig);

    hotspots.push({
      id: `npc_${islandSlug}`,
      kind: 'npc',
      label: cfg.npcName,
      sublabel: isEng
        ? 'Press [E] to start the English Village Quest (Indonesian guide · Grades 7–9)!'
        : 'Tekan [E] untuk memulai tantangan utama pulau ini',
      position: new Vector3(stageNpcPos[0], 0, stageNpcPos[1]),
      radius: 3.8,
      questCode: cfg.questCode,
    });

    const bp = safeBackPortal || { x: -78, z: 15 };
    const np = safeNextPortal || { x: 78, z: -15 };
    hotspots.push(
      buildPortal(scene, 'p_back', bp.x, bp.z, '#10B981', 'SMILE CENTRAL', 'smile-central', animatedMeshes, isEng),
    );
    hotspots.push(
      buildPortal(scene, 'p_next', np.x, np.z, cfg.color, cfg.nextLabel, cfg.nextIsland, animatedMeshes, isEng),
    );
    const starPos = pickClearSpot(
      [
        [24, 30],
        [-24, 30],
        [26, -24],
        [-26, -24],
        [34, 18],
        [-34, -18],
      ],
      6.5,
      49.0,
      20.5,
    );
    hotspots.push(buildKnowledgeStar(scene, `${islandSlug}_star`, starPos[0], starPos[1], animatedMeshes, isEng));
  }

  // Special Search Mission: Tuan Guru with live multi-stop tour (pauses, sea viewing, visiting buildings & climbing tall building!)
  const tuanGuruHandle = buildTuanGuruNpc(
    scene,
    islandSlug,
    safeTuanGuruPos[0],
    safeTuanGuruPos[1],
    shadowGenerator,
    animatedMeshes,
    (tx, tz) => isRoadOrFountainBelt(tx, tz),
  );
  hotspots.push(tuanGuruHandle.hotspot);

  // Build exact footprint obstacle list for all buildings, booths, towers, portals & vehicles
  // so trees never spawn inside them AND walking NPCs never clip or collide with any building!
  interface BuildingObstacle {
    x: number;
    z: number;
    rx: number;
    rz: number;
  }
  const buildingObstacles: BuildingObstacle[] = [
    { x: safeHabitPos[0], z: safeHabitPos[1], rx: 2.3, rz: 1.9 },
    { x: safeMathPos[0], z: safeMathPos[1], rx: 2.4, rz: 2.4 },
    { x: safeClockPos[0], z: safeClockPos[1], rx: 2.5, rz: 2.5 },
    { x: safeTower5Pos[0] - 0.5, z: safeTower5Pos[1] + 0.6, rx: 6.2, rz: 4.5 },
    { x: safeTrashBinPos[0], z: safeTrashBinPos[1], rx: 2.6, rz: 1.6 },
    { x: safeCivic.hospitalPos[0] + 0.9, z: safeCivic.hospitalPos[1], rx: 5.5, rz: 3.6 },
    { x: safeCivic.libraryPos[0] - 0.9, z: safeCivic.libraryPos[1], rx: 5.5, rz: 3.6 },
    { x: studyHousePos[0], z: studyHousePos[1], rx: 3.9, rz: 3.4 },
    { x: houseReadPos[0], z: houseReadPos[1], rx: 3.9, rz: 3.4 },
    { x: houseArtPos[0], z: houseArtPos[1], rx: 3.9, rz: 3.4 },
    { x: houseCoastPos[0], z: houseCoastPos[1], rx: 3.9, rz: 3.4 },
    { x: housePriv1Pos[0], z: housePriv1Pos[1], rx: 3.9, rz: 3.4 },
    { x: housePriv2Pos[0], z: housePriv2Pos[1], rx: 3.9, rz: 3.4 },
    { x: safeCivic.policePos[0], z: safeCivic.policePos[1], rx: 2.8, rz: 2.4 },
    { x: safeCivic.firePos[0] + 0.7, z: safeCivic.firePos[1], rx: 4.3, rz: 2.7 },
    { x: safeTallBuildingPos[0], z: safeTallBuildingPos[1], rx: 6.8, rz: 6.8 },
    { x: educationOfficePos[0], z: educationOfficePos[1], rx: 7.0, rz: 6.4 },
    { x: safeMazePos[0], z: safeMazePos[1], rx: 8.4, rz: 8.4 },
    { x: marketPos[0], z: marketPos[1], rx: 2.6, rz: 2.2 },
    { x: englishVillagePos[0], z: englishVillagePos[1], rx: 5.2, rz: 5.2 },
    { x: kitePos[0], z: kitePos[1], rx: 3.0, rz: 3.0 },
    { x: marblePos[0], z: marblePos[1], rx: 2.8, rz: 2.8 },
    { x: uksPos[0], z: uksPos[1], rx: 2.9, rz: 3.0 },
    { x: pmrPos[0], z: pmrPos[1], rx: 2.9, rz: 3.0 },
    { x: pramukaPos[0], z: pramukaPos[1], rx: 3.6, rz: 3.0 },
    { x: fishingPos[0], z: fishingPos[1], rx: 3.6, rz: 3.6 },
    { x: boatRacePos[0], z: boatRacePos[1], rx: 3.6, rz: 3.6 },
    { x: lighthousePos[0], z: lighthousePos[1], rx: 4.8, rz: 4.8 },
    { x: alunAlunPos[0], z: alunAlunPos[1], rx: 6.1, rz: 6.1 },
    { x: 0, z: 0, rx: 5.6, rz: 5.6 },
    ...shadyGroves.map(([gx, gz]) => ({ x: gx, z: gz, rx: 4.1, rz: 4.1 })),
  ];
  if (islandSlug === 'smile-central') {
    buildingObstacles.push({ x: 0, z: -30.5, rx: 6.2, rz: 6.2 }, { x: -10.5, z: -24.0, rx: 2.6, rz: 1.5 });
  } else if (islandSlug === 'harmony-island') {
    buildingObstacles.push({ x: stageNpcPos[0], z: stageNpcPos[1], rx: 2.2, rz: 2.2 });
  } else {
    buildingObstacles.push(
      { x: monPos[0], z: monPos[1], rx: 3.6, rz: 3.6 },
      { x: stageNpcPos[0], z: stageNpcPos[1], rx: 1.8, rz: 1.8 },
    );
    if (isEng) {
      buildingObstacles.push(
        { x: 0, z: -21.0, rx: 4.2, rz: 1.2 },
        { x: -8.5, z: -23.5, rx: 1.4, rz: 1.4 },
        { x: 8.5, z: -23.5, rx: 1.4, rz: 1.4 },
        { x: -9.5, z: -30.5, rx: 1.5, rz: 1.5 },
        { x: 9.5, z: -30.5, rx: 1.5, rz: 1.5 },
      );
    }
  }
  for (const v of resolvedVehicleSpots) {
    buildingObstacles.push({ x: v.x, z: v.z, rx: 2.2, rz: 2.2 });
  }
  if (safeBackPortal) {
    buildingObstacles.push({ x: safeBackPortal.x, z: safeBackPortal.z, rx: 2.6, rz: 2.6 });
  }
  if (safeNextPortal) {
    buildingObstacles.push({ x: safeNextPortal.x, z: safeNextPortal.z, rx: 2.6, rz: 2.6 });
  }
  if (islandSlug === 'smile-central') {
    for (const [px, pz] of smileCentralPortals) {
      buildingObstacles.push({ x: px, z: pz, rx: 2.6, rz: 2.6 });
    }
  }

  const hitsObstacle = (x: number, z: number, pad: number): BuildingObstacle | null => {
    for (const obs of buildingObstacles) {
      if (Math.abs(x - obs.x) < obs.rx + pad && Math.abs(z - obs.z) < obs.rz + pad) {
        return obs;
      }
    }
    return null;
  };

  // Ensure every ground-level pickup (coins, park map keys, trash) is safely clear of fountain, roads & buildings
  const isPickupClear = (x: number, z: number) => {
    if (Math.hypot(x, z) < 6.6) return false;
    if (isRoadOrFountainBelt(x, z)) return false;
    if (!isInsideShape(islandShape, x, z, islandRadius - 2.6)) return false;
    return !hitsObstacle(x, z, 1.55);
  };
  for (const h of hotspots) {
    if ((h.kind === 'trash' || h.kind === 'key' || h.kind === 'coin') && h.position.y < 1.5 && !h.id.includes('_indoor_')) {
      if (!isPickupClear(h.position.x, h.position.z)) {
        const baseX = h.position.x;
        const baseZ = h.position.z;
        let resolved: [number, number] | null = null;
        for (const rad of [2.2, 3.8, 5.4, 7.2, 9.5]) {
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2;
            const cx = baseX + Math.cos(ang) * rad;
            const cz = baseZ + Math.sin(ang) * rad;
            if (isPickupClear(cx, cz)) {
              resolved = [cx, cz];
              break;
            }
          }
          if (resolved) break;
        }
        if (!resolved) {
          for (const ringR of [22, 30, 38, 46, 80, 8]) {
            for (let i = 0; i < 16; i++) {
              const ang = (i / 16) * Math.PI * 2;
              const [cx, cz] =
                ringR <= 10
                  ? [Math.cos(ang) * ringR, Math.sin(ang) * ringR]
                  : getCoastalPoint(islandShape, ringR, ang, 0);
              if (isPickupClear(cx, cz)) {
                resolved = [cx, cz];
                break;
              }
            }
            if (resolved) break;
          }
        }
        if (resolved) {
          h.position.x = resolved[0];
          h.position.z = resolved[1];
          if (h.mesh) {
            h.mesh.position.x = resolved[0];
            h.mesh.position.z = resolved[1];
          }
        }
      }
    }
  }

  const isClearOfSpecialZones = (x: number, z: number) => {
    if (Math.hypot(x, z) < 9.5) return false;
    if (isRoadOrFountainBelt(x, z)) return false;
    if (!isInsideShape(islandShape, x, z, islandRadius - 2.4)) return false;
    if (hitsObstacle(x, z, 2.2)) return false;
    if (Math.hypot(x - safeTuanGuruPos[0], z - safeTuanGuruPos[1]) < 4.5) return false;
    if (safeBackPortal && Math.hypot(x - safeBackPortal.x, z - safeBackPortal.z) < 4.8) return false;
    if (safeNextPortal && Math.hypot(x - safeNextPortal.x, z - safeNextPortal.z) < 4.8) return false;
    if (islandSlug === 'smile-central') {
      for (const [px, pz] of smileCentralPortals) {
        if (Math.hypot(x - px, z - pz) < 4.8) return false;
      }
    }
    return true;
  };

  // Scale legacy island trees & bushes outward cleanly across the doubled island
  const scaleTree = (tx: number, tz: number): [number, number] => [
    Math.round(tx * 1.42 * 10) / 10,
    Math.round(tz * 1.42 * 10) / 10,
  ];
  for (const [tx, tz, sc] of layout.palms) {
    const [sx, sz] = scaleTree(tx, tz);
    if (isClearOfSpecialZones(sx, sz)) buildPalmTree(scene, sx, sz, sc, shadowGenerator);
  }
  for (const [px, pz, sc] of layout.pines) {
    const [sx, sz] = scaleTree(px, pz);
    if (isClearOfSpecialZones(sx, sz)) buildPineTree(scene, sx, sz, sc, shadowGenerator);
  }
  for (const [lx, lz, sc] of layout.lushTrees) {
    const [sx, sz] = scaleTree(lx, lz);
    if (isClearOfSpecialZones(sx, sz)) buildLushCanopyTree(scene, sx, sz, sc, shadowGenerator);
  }
  for (const [bx, bz, col] of layout.bushes) {
    const [sx, sz] = scaleTree(bx, bz);
    if (isClearOfSpecialZones(sx, sz)) buildFloweringBush(scene, sx, sz, 1.0, col);
  }
  for (const [bmx, bmz] of layout.bamboos) {
    const [sx, sz] = scaleTree(bmx, bmz);
    if (isClearOfSpecialZones(sx, sz)) buildBambooCluster(scene, sx, sz, 1.0, shadowGenerator);
  }

  // Diverse new tree species across inner greenbelts and outer coastal parks
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + 0.18;
    const rad = i % 2 === 0 ? 27.5 : 46.5;
    const [cx, cz] = getCoastalPoint(islandShape, rad, ang, 0);
    const tx = Math.round(cx);
    const tz = Math.round(cz);
    if (isClearOfSpecialZones(tx, tz)) {
      if (i % 4 === 0) buildBanyanTree(scene, tx, tz, 1.05, shadowGenerator);
      else if (i % 4 === 1) buildCypressTree(scene, tx, tz, 1.08, shadowGenerator);
      else if (i % 4 === 2) buildBlossomTree(scene, tx, tz, 1.05, visualTheme.blossomColors[0], shadowGenerator);
      else buildBlossomTree(scene, tx, tz, 1.02, visualTheme.blossomColors[1], shadowGenerator);
    }
  }
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2 + 0.12;
    const rad =
      islandShape === 'diamond'
        ? i % 3 === 0
          ? 79.5
          : i % 3 === 1
            ? 91.5
            : 98.5
        : i % 3 === 0
          ? 75.5
          : i % 3 === 1
            ? 87.5
            : 93.5;
    const [cx, cz] = getCoastalPoint(islandShape, rad, ang, 0);
    const tx = Math.round(cx);
    const tz = Math.round(cz);
    if (isClearOfSpecialZones(tx, tz)) {
      if (i % 5 === 0) buildBanyanTree(scene, tx, tz, 1.15, shadowGenerator);
      else if (i % 5 === 1) buildCypressTree(scene, tx, tz, 1.15, shadowGenerator);
      else if (i % 5 === 2) buildBentCoconutPalm(scene, tx, tz, 1.12, ang + Math.PI, shadowGenerator);
      else if (i % 5 === 3) buildBlossomTree(scene, tx, tz, 1.1, visualTheme.blossomColors[2], shadowGenerator);
      else buildPineTree(scene, tx, tz, 1.12, shadowGenerator);
    }
  }

  // Surround buildings and parks with bright flower planter beds (strictly clear of roads & doors)
  const isFlowerClear = (fx: number, fz: number) => {
    if (Math.hypot(fx, fz) < 6.4) return false;
    if (isRoadOrFountainBelt(fx, fz)) return false;
    if (!isInsideShape(islandShape, fx, fz, islandRadius - 2.2)) return false;
    return !hitsObstacle(fx, fz, 0.7);
  };
  const fPal = visualTheme.flowerPalettes;
  surroundBuildingWithFlowers(scene, safeCivic.hospitalPos[0], safeCivic.hospitalPos[1], 4.0, 3.2, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeCivic.libraryPos[0], safeCivic.libraryPos[1], 4.0, 3.2, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, studyHousePos[0], studyHousePos[1], 3.5, 3.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, houseReadPos[0], houseReadPos[1], 3.5, 3.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, houseArtPos[0], houseArtPos[1], 3.5, 3.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, houseCoastPos[0], houseCoastPos[1], 3.5, 3.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, housePriv1Pos[0], housePriv1Pos[1], 3.5, 3.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, housePriv2Pos[0], housePriv2Pos[1], 3.5, 3.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeCivic.policePos[0], safeCivic.policePos[1], 2.4, 2.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeCivic.firePos[0], safeCivic.firePos[1], 3.1, 2.4, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeHabitPos[0], safeHabitPos[1], 2.0, 1.7, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeMathPos[0], safeMathPos[1], 2.0, 1.7, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeClockPos[0], safeClockPos[1], 1.8, 1.8, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, uksPos[0], uksPos[1], 2.4, 1.9, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, pmrPos[0], pmrPos[1], 2.4, 1.9, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, pramukaPos[0], pramukaPos[1], 2.5, 2.1, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, safeTallBuildingPos[0], safeTallBuildingPos[1], 6.0, 6.0, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, educationOfficePos[0], educationOfficePos[1], 6.2, 5.6, isFlowerClear, fPal);
  surroundBuildingWithFlowers(scene, alunAlunPos[0], alunAlunPos[1], 4.8, 4.8, isFlowerClear, fPal);

  // Obstacle-aware walking helper used by both Town NPCs and Tuan Guru
  interface WalkWaypoint {
    x: number;
    y: number;
    z: number;
    pauseSec?: number;
    lookAt?: [number, number];
    ignoreObstacles?: boolean;
  }

  interface GuidedWalkerController {
    rig: AvatarRig;
    waypoints: WalkWaypoint[];
    idx: number;
    pauseRemaining: number;
    walkSpeed: number;
    keepInsideTown: boolean;
    turnBias: 1 | -1;
    stuckTimer: number;
    lastProgressPos: Vector3;
    roamTimer: number;
    roamDirX: number;
    roamDirZ: number;
    onMove?: (pos: Vector3) => void;
  }

  const pickNearestClearPointAround = (
    cx: number,
    cz: number,
    minD: number,
    allowOuter = false,
  ): [number, number] => {
    const dirLen = Math.max(0.001, Math.hypot(cx, cz));
    const inwardX = cx - (cx / dirLen) * minD;
    const inwardZ = cz - (cz / dirLen) * minD;
    const isSpotClear = (x: number, z: number) => {
      if (!isInsideShape(islandShape, x, z, islandRadius - 2.4)) return false;
      if (Math.hypot(x, z) < 16.8) return false;
      if (!allowOuter && shapeDist(x, z) > innerMaxSD + 1.5) return false;
      if (allowOuter && isRoadOrFountainBelt(x, z)) return false;
      return !hitsObstacle(x, z, 1.25);
    };

    if (isSpotClear(inwardX, inwardZ)) {
      return [inwardX, inwardZ];
    }
    for (const extraR of [0, 1.6, 3.2, 5.0]) {
      const dist = minD + extraR;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const px = cx + Math.cos(a) * dist;
        const pz = cz + Math.sin(a) * dist;
        if (isSpotClear(px, pz)) {
          return [px, pz];
        }
      }
    }
    return [inwardX, inwardZ];
  };

  // Build collision-free open-park patrol paths for Siswa Patroli & Petugas Kota
  const buildRingWaypoints = (rad: number, count: number, reverse = false): WalkWaypoint[] => {
    const pts: WalkWaypoint[] = [];
    for (let i = 0; i < count; i++) {
      const step = reverse ? count - 1 - i : i;
      const ang = (step / count) * Math.PI * 2;
      let [px, pz] = getCoastalPoint(islandShape, rad, ang, 0);
      if (hitsObstacle(px, pz, 1.35)) {
        const alt = pickNearestClearPointAround(px, pz, 2.5, false);
        px = alt[0];
        pz = alt[1];
      }
      if (!hitsObstacle(px, pz, 1.2) && Math.hypot(px, pz) >= 16.8 && shapeDist(px, pz) <= innerMaxSD + 1.5) {
        pts.push({
          x: px,
          y: 0,
          z: pz,
          pauseSec: i % 3 === 0 && !isRoadOrFountainBelt(px, pz) ? 1.8 : 0,
        });
      }
    }
    return pts;
  };

  const walker1Waypoints = buildRingWaypoints(18.2, 12, false);
  const walker2Waypoints = buildRingWaypoints(Math.min(48.5, innerMaxSD - 1.5), 16, true);
  if (walker1Waypoints.length > 0) {
    walker1.root.position.set(walker1Waypoints[0].x, 0, walker1Waypoints[0].z);
  }
  if (walker2Waypoints.length > 0) {
    walker2.root.position.set(walker2Waypoints[0].x, 0, walker2Waypoints[0].z);
  }

  // Build Tuan Guru's rich guided tour across the expanded 2x island
  const tuanGuruWaypoints: WalkWaypoint[] = [];
  tuanGuruWaypoints.push({ x: safeTuanGuruPos[0], y: 0, z: safeTuanGuruPos[1], pauseSec: 2.4 });

  // Pick a clear coastal overlook spot facing the sea (away from piers and sunbathers)
  const seaAngles = [1.0, 1.7, 3.3, 5.4, 0.1];
  let seaSpot: [number, number] = getCoastalPoint(islandShape, islandRadius - 3.2, 1.0, 0);
  for (const ang of seaAngles) {
    const [sx, sz] = getCoastalPoint(islandShape, islandRadius - 2.8, ang, 0);
    if (!hitsObstacle(sx, sz, 2.0) && Math.hypot(sx - fishingPos[0], sz - fishingPos[1]) > 12 && Math.hypot(sx - boatRacePos[0], sz - boatRacePos[1]) > 12) {
      seaSpot = [sx, sz];
      break;
    }
  }
  // Helper to safely cross the outer perimeter highway cleanly or walk along outer boulevard
  const outerWalkThresh = islandShape === 'diamond' ? 75.5 : 70.5;
  const outerWalkSD = islandShape === 'diamond' ? 78.5 : 73.5;
  const innerWalkSD = innerMaxSD - 0.5;
  const addSafeTransition = (fromX: number, fromZ: number, toX: number, toZ: number) => {
    const rFrom = shapeDist(fromX, fromZ);
    const rTo = shapeDist(toX, toZ);
    const angFrom = Math.atan2(fromZ, fromX);
    const angTo = Math.atan2(toZ, toX);
    let dAng = angTo - angFrom;
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;

    if (rFrom > outerWalkThresh && rTo > outerWalkThresh && Math.abs(dAng) > 0.55) {
      const steps = Math.max(2, Math.ceil(Math.abs(dAng) / 0.5));
      for (let s = 1; s < steps; s++) {
        const a = angFrom + (dAng * s) / steps;
        let [mx, mz] = getCoastalPoint(islandShape, outerWalkSD, a, 0);
        if (hitsObstacle(mx, mz, 1.3)) {
          const alt = pickNearestClearPointAround(mx, mz, 2.5, true);
          mx = alt[0];
          mz = alt[1];
        }
        tuanGuruWaypoints.push({ x: mx, y: 0, z: mz, pauseSec: 0 });
      }
      return;
    }

    if ((rFrom > outerWalkThresh && rTo < innerMaxSD + 3) || (rFrom < innerMaxSD + 3 && rTo > outerWalkThresh)) {
      const crossAng = rFrom > outerWalkThresh ? angFrom : angTo;
      if (Math.abs(dAng) > 0.55 && rFrom > outerWalkThresh) {
        const steps = Math.max(2, Math.ceil(Math.abs(dAng) / 0.5));
        for (let s = 1; s <= steps; s++) {
          const a = angFrom + (dAng * s) / steps;
          const [mx, mz] = getCoastalPoint(islandShape, outerWalkSD, a, 0);
          if (!hitsObstacle(mx, mz, 1.2)) {
            tuanGuruWaypoints.push({ x: mx, y: 0, z: mz, pauseSec: 0 });
          }
        }
        const [inX, inZ] = getCoastalPoint(islandShape, innerWalkSD, angTo, 0);
        if (!hitsObstacle(inX, inZ, 1.2)) {
          tuanGuruWaypoints.push({ x: inX, y: 0, z: inZ, pauseSec: 0 });
        }
        return;
      }
      const firstSD = rFrom > outerWalkThresh ? outerWalkSD : innerWalkSD;
      const secondSD = rFrom > outerWalkThresh ? innerWalkSD : outerWalkSD;
      const [p1x, p1z] = getCoastalPoint(islandShape, firstSD, crossAng, 0);
      const [p2x, p2z] = getCoastalPoint(islandShape, secondSD, crossAng, 0);
      if (!hitsObstacle(p1x, p1z, 1.2)) tuanGuruWaypoints.push({ x: p1x, y: 0, z: p1z, pauseSec: 0 });
      if (!hitsObstacle(p2x, p2z, 1.2)) tuanGuruWaypoints.push({ x: p2x, y: 0, z: p2z, pauseSec: 0 });
    }
  };

  addSafeTransition(safeTuanGuruPos[0], safeTuanGuruPos[1], seaSpot[0], seaSpot[1]);
  tuanGuruWaypoints.push({
    x: seaSpot[0],
    y: 0,
    z: seaSpot[1],
    pauseSec: 4.5,
    lookAt: [seaSpot[0] * 1.6, seaSpot[1] * 1.6],
  });

  // Visit Education Office front lobby + buildings around town
  const [eoDoorX, eoDoorZ] = [
    educationOfficePos[0],
    Math.hypot(educationOfficePos[0], educationOfficePos[1] - 7.5) <=
    Math.hypot(educationOfficePos[0], educationOfficePos[1] + 7.5)
      ? educationOfficePos[1] - 7.5
      : educationOfficePos[1] + 7.5,
  ];
  addSafeTransition(seaSpot[0], seaSpot[1], eoDoorX, eoDoorZ);
  tuanGuruWaypoints.push({
    x: eoDoorX,
    y: 0,
    z: eoDoorZ,
    pauseSec: 3.0,
    lookAt: [educationOfficePos[0], educationOfficePos[1]],
  });

  const tourBuildings: { pos: [number, number]; standDist: number }[] = [
    { pos: uksPos, standDist: 4.1 },
    { pos: pmrPos, standDist: 4.1 },
    { pos: pramukaPos, standDist: 4.3 },
    { pos: safeCivic.libraryPos, standDist: 5.7 },
    { pos: safeCivic.hospitalPos, standDist: 5.7 },
    { pos: safeCivic.policePos, standDist: 4.0 },
    { pos: safeCivic.firePos, standDist: 4.6 },
    { pos: marketPos, standDist: 3.9 },
    { pos: englishVillagePos, standDist: 5.0 },
  ];

  let prevX = eoDoorX;
  let prevZ = eoDoorZ;
  for (const tb of tourBuildings) {
    const isOuter = shapeDist(tb.pos[0], tb.pos[1]) > outerWalkThresh;
    const [vx, vz] = pickNearestClearPointAround(tb.pos[0], tb.pos[1], tb.standDist, isOuter);
    addSafeTransition(prevX, prevZ, vx, vz);
    tuanGuruWaypoints.push({
      x: vx,
      y: 0,
      z: vz,
      pauseSec: 2.6,
      lookAt: [tb.pos[0], tb.pos[1]],
    });
    prevX = vx;
    prevZ = vz;
  }

  // Walk out to the 5-Story Tall Building, enter Ground Lobby, climb all 4 staircases to Rooftop Observatory (y = 12.8), pause & come back down!
  const [tbX, tbZ] = safeTallBuildingPos;
  const tbDoorX = tbX;
  const useNorthDoor = Math.hypot(tbX, tbZ - 8.4) <= Math.hypot(tbX, tbZ + 8.4);
  const tbDoorZ = useNorthDoor ? tbZ - 8.4 : tbZ + 8.4;
  const tbLobbyZ = useNorthDoor ? tbZ - 2.2 : tbZ + 2.2;
  addSafeTransition(prevX, prevZ, tbDoorX, tbDoorZ);
  tuanGuruWaypoints.push(
    { x: tbDoorX, y: 0, z: tbDoorZ, pauseSec: 1.5, lookAt: [tbX, tbZ] },
    { x: tbX, y: 0, z: tbLobbyZ, pauseSec: 0.6, ignoreObstacles: true },
    { x: tbX + 4.25, y: 0, z: tbZ - 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 3.2, z: tbZ + 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 3.2, z: tbZ + 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 6.4, z: tbZ - 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 6.4, z: tbZ - 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 9.6, z: tbZ + 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 9.6, z: tbZ + 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 12.8, z: tbZ - 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX, y: 12.8, z: tbZ + 2.0, pauseSec: 5.0, lookAt: [tbX * 1.4, tbZ * 1.4], ignoreObstacles: true },
    // Walk back down safely to ground floor
    { x: tbX - 4.25, y: 12.8, z: tbZ - 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 9.6, z: tbZ + 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 9.6, z: tbZ + 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 6.4, z: tbZ - 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 6.4, z: tbZ - 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX - 4.25, y: 3.2, z: tbZ + 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 3.2, z: tbZ + 4.6, pauseSec: 0, ignoreObstacles: true },
    { x: tbX + 4.25, y: 0, z: tbZ - 3.5, pauseSec: 0, ignoreObstacles: true },
    { x: tbX, y: 0, z: tbLobbyZ, pauseSec: 0, ignoreObstacles: true },
    { x: tbDoorX, y: 0, z: tbDoorZ, pauseSec: 1.5, ignoreObstacles: true },
  );
  addSafeTransition(tbDoorX, tbDoorZ, safeTuanGuruPos[0], safeTuanGuruPos[1]);

  const guidedWalkers: GuidedWalkerController[] = [
    {
      rig: walker1,
      waypoints: walker1Waypoints,
      idx: 1 % Math.max(1, walker1Waypoints.length),
      pauseRemaining: 0,
      walkSpeed: 3.2,
      keepInsideTown: true,
      turnBias: 1,
      stuckTimer: 0,
      lastProgressPos: walker1.root.position.clone(),
      roamTimer: 0,
      roamDirX: 0,
      roamDirZ: 1,
    },
    {
      rig: walker2,
      waypoints: walker2Waypoints,
      idx: 1 % Math.max(1, walker2Waypoints.length),
      pauseRemaining: 0,
      walkSpeed: 3.4,
      keepInsideTown: true,
      turnBias: -1,
      stuckTimer: 0,
      lastProgressPos: walker2.root.position.clone(),
      roamTimer: 0,
      roamDirX: 0,
      roamDirZ: 1,
    },
    {
      rig: tuanGuruHandle.rig,
      waypoints: tuanGuruWaypoints,
      idx: 1 % Math.max(1, tuanGuruWaypoints.length),
      pauseRemaining: 2.0,
      walkSpeed: 4.5,
      keepInsideTown: false,
      turnBias: 1,
      stuckTimer: 0,
      lastProgressPos: tuanGuruHandle.rig.root.position.clone(),
      roamTimer: 0,
      roamDirX: 0,
      roamDirZ: 1,
      onMove: (pos) => {
        tuanGuruHandle.hotspot.position.copyFrom(pos);
        tuanGuruHandle.halo.position.set(pos.x, pos.y + 0.12, pos.z);
        tuanGuruHandle.markerAnim.baseY = pos.y + 4.2;
        tuanGuruHandle.markerAnim.mesh.position.x = pos.x;
        tuanGuruHandle.markerAnim.mesh.position.z = pos.z;
      },
    },
  ];

  const updateWorldActors = (dt: number, timeAcc: number) => {
    for (const fn of customAnimators) {
      fn(dt, timeAcc);
    }
    for (const actor of movingActors) {
      let x: number;
      let z: number;
      let dx: number;
      let dz: number;
      if (actor.polylinePath) {
        const sampled = samplePolylineLoop(actor.polylinePath, timeAcc);
        x = sampled.x;
        z = sampled.z;
        const spd = Math.abs(actor.polylinePath.speed);
        dx = sampled.dx * spd;
        dz = sampled.dz * spd;
      } else {
        const theta = actor.phase + timeAcc * actor.angularSpeed;
        x = actor.centerX + Math.cos(theta) * actor.radiusX;
        z = actor.centerZ + Math.sin(theta) * actor.radiusZ;
        dx = -Math.sin(theta) * actor.radiusX * actor.angularSpeed;
        dz = Math.cos(theta) * actor.radiusZ * actor.angularSpeed;
      }

      actor.node.position.x = x;
      actor.node.position.z = z;
      actor.node.rotation.y = Math.atan2(dx, dz);

      if (actor.syncHotspot) {
        actor.syncHotspot.position.x = x;
        actor.syncHotspot.position.z = z;
      }
      if (actor.syncMarker) {
        actor.syncMarker.position.x = x;
        actor.syncMarker.position.z = z;
      }
      if (actor.syncHalo) {
        actor.syncHalo.position.x = x;
        actor.syncHalo.position.z = z;
      }

      if (actor.baseY !== undefined && actor.bobAmp) {
        actor.node.position.y =
          actor.baseY + Math.sin(timeAcc * (actor.bobSpeed || 2.0) + actor.phase * 2) * actor.bobAmp;
      }
      if (actor.rollAmp) {
        actor.node.rotation.z = Math.sin(timeAcc * 1.45 + actor.phase) * actor.rollAmp;
      }

      if (actor.wheels) {
        const spinAmt = dt * Math.hypot(dx, dz) * 1.4;
        for (const w of actor.wheels) {
          w.rotation.x += spinAmt;
        }
      }
      if (actor.rig) {
        if (actor.vehiclePose) {
          applyVehiclePose(actor.rig, actor.vehiclePose, dt, true);
        } else {
          animateAvatarRig(actor.rig, 'walk', dt);
        }
      }
      if (actor.swimRig) {
        const stroke = timeAcc * 5.2 + actor.phase;
        actor.swimRig.leftArmPivot.rotation.x = -1.6 + Math.sin(stroke) * 0.75;
        actor.swimRig.rightArmPivot.rotation.x = -1.6 + Math.cos(stroke) * 0.75;
        actor.swimRig.leftLegPivot.rotation.x = Math.sin(stroke * 1.6) * 0.45;
        actor.swimRig.rightLegPivot.rotation.x = -Math.sin(stroke * 1.6) * 0.45;
      }
    }

    // Guided obstacle-free walking for Town NPCs & Tuan Guru (with multi-angle steering, U-turn & stair climbing!)
    const pickOpenSteerDir = (
      px: number,
      pz: number,
      baseAng: number,
      turnBias: 1 | -1,
      keepInsideTown: boolean,
      preferWideTurn = false,
    ): [number, number] | null => {
      const b = turnBias;
      const offsets = preferWideTurn
        ? [Math.PI, 2.35 * b, -2.35 * b, 1.75 * b, -1.75 * b, 1.15 * b, -1.15 * b]
        : [0.65 * b, 1.2 * b, -0.65 * b, 1.75 * b, -1.2 * b, -1.75 * b, 2.35 * b, -2.35 * b, Math.PI];

      for (const off of offsets) {
        const a = baseAng + off;
        const ux = Math.cos(a);
        const uz = Math.sin(a);
        const nearX = px + ux * 1.45;
        const nearZ = pz + uz * 1.45;
        const farX = px + ux * 2.9;
        const farZ = pz + uz * 2.9;
        const nearR = Math.hypot(nearX, nearZ);
        const farR = Math.hypot(farX, farZ);
        const inBounds =
          (!keepInsideTown ||
            (nearR > 16.5 &&
              farR > 16.5 &&
              shapeDist(nearX, nearZ) < innerMaxSD + 2.5 &&
              shapeDist(farX, farZ) < innerMaxSD + 2.5)) &&
          isInsideShape(islandShape, farX, farZ, islandRadius - 2.0);
        if (inBounds && !hitsObstacle(nearX, nearZ, 1.05) && !hitsObstacle(farX, farZ, 1.0)) {
          return [ux, uz];
        }
      }
      return null;
    };

    for (const gw of guidedWalkers) {
      const wp = gw.waypoints[gw.idx];
      if (!wp) continue;
      const pos = gw.rig.root.position;

      if (gw.pauseRemaining > 0) {
        gw.pauseRemaining -= dt;
        if (wp.lookAt) {
          const desiredYaw = Math.atan2(wp.lookAt[0] - pos.x, wp.lookAt[1] - pos.z);
          let diff = desiredYaw - gw.rig.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          gw.rig.root.rotation.y += diff * Math.min(1, dt * 4.5);
        }
        animateAvatarRig(gw.rig, 'idle', dt);
        if (gw.pauseRemaining <= 0) {
          gw.idx = (gw.idx + 1) % gw.waypoints.length;
          gw.stuckTimer = 0;
          gw.lastProgressPos.copyFrom(pos);
        }
        gw.onMove?.(pos);
        continue;
      }

      // If target ground waypoint falls inside an obstacle, advance to next clear waypoint
      if (!wp.ignoreObstacles && wp.y < 0.3 && hitsObstacle(wp.x, wp.z, 0.95)) {
        gw.idx = (gw.idx + 1) % gw.waypoints.length;
        gw.stuckTimer = 0;
        gw.lastProgressPos.copyFrom(pos);
        continue;
      }

      const dx = wp.x - pos.x;
      const dy = wp.y - pos.y;
      const dz = wp.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      const dist3D = Math.hypot(distXZ, dy);

      if (dist3D <= 0.45) {
        pos.set(wp.x, wp.y, wp.z);
        gw.pauseRemaining = wp.pauseSec ?? 0;
        gw.roamTimer = 0;
        gw.stuckTimer = 0;
        gw.lastProgressPos.copyFrom(pos);
        if (gw.pauseRemaining <= 0) {
          gw.idx = (gw.idx + 1) % gw.waypoints.length;
        }
        gw.onMove?.(pos);
        continue;
      }

      const step = Math.min(dist3D, gw.walkSpeed * dt);
      let dirX = dx / dist3D;
      let dirZ = dz / dist3D;
      const dirY = dy / dist3D;

      if (!wp.ignoreObstacles && pos.y < 0.3) {
        if (gw.roamTimer > 0) {
          gw.roamTimer -= dt;
          const nextX = pos.x + gw.roamDirX * 1.4;
          const nextZ = pos.z + gw.roamDirZ * 1.4;
          const nextRoamR = Math.hypot(nextX, nextZ);
          if (
            !hitsObstacle(nextX, nextZ, 1.0) &&
            (!gw.keepInsideTown || (nextRoamR > 16.5 && shapeDist(nextX, nextZ) < innerMaxSD + 2.5))
          ) {
            dirX = gw.roamDirX;
            dirZ = gw.roamDirZ;
          } else {
            gw.roamTimer = 0;
          }
        } else {
          const probe1X = pos.x + dirX * 1.45;
          const probe1Z = pos.z + dirZ * 1.45;
          const probe2X = pos.x + dirX * 2.75;
          const probe2Z = pos.z + dirZ * 2.75;
          if (hitsObstacle(probe1X, probe1Z, 1.05) || hitsObstacle(probe2X, probe2Z, 0.95)) {
            const steer = pickOpenSteerDir(
              pos.x,
              pos.z,
              Math.atan2(dirZ, dirX),
              gw.turnBias,
              gw.keepInsideTown,
              false,
            );
            if (steer) {
              dirX = steer[0];
              dirZ = steer[1];
            } else {
              gw.turnBias = gw.turnBias === 1 ? -1 : 1;
            }
          }
        }
      }

      const vx = dirX * step;
      const vz = dirZ * step;
      const vy = dirY * step;

      pos.x += vx;
      pos.y += vy;
      pos.z += vz;

      if (!wp.ignoreObstacles && pos.y < 0.3) {
        const hit = hitsObstacle(pos.x, pos.z, 0.85);
        if (hit) {
          const penX = hit.rx + 0.88 - Math.abs(pos.x - hit.x);
          const penZ = hit.rz + 0.88 - Math.abs(pos.z - hit.z);
          if (penX < penZ) {
            pos.x = hit.x + (pos.x >= hit.x ? 1 : -1) * (hit.rx + 0.92);
          } else {
            pos.z = hit.z + (pos.z >= hit.z ? 1 : -1) * (hit.rz + 0.92);
          }
        }
        if (gw.keepInsideTown) {
          const rNow = Math.hypot(pos.x, pos.z);
          const sdNow = shapeDist(pos.x, pos.z);
          const townCap = innerMaxSD + 2.5;
          if (sdNow > townCap) {
            pos.x *= townCap / sdNow;
            pos.z *= townCap / sdNow;
          } else if (rNow > 0.01 && rNow < 16.5) {
            pos.x *= 16.5 / rNow;
            pos.z *= 16.5 / rNow;
          }
        }

        // Stuck recovery: if NPC hasn't progressed 0.55m within 1.1s, turn around onto an open path and advance target
        gw.stuckTimer += dt;
        const movedSinceRef = Vector3.Distance(pos, gw.lastProgressPos);
        if (movedSinceRef >= 0.55) {
          gw.stuckTimer = 0;
          gw.lastProgressPos.copyFrom(pos);
        } else if (gw.stuckTimer >= 1.1) {
          gw.stuckTimer = 0;
          gw.lastProgressPos.copyFrom(pos);
          gw.turnBias = gw.turnBias === 1 ? -1 : 1;
          const uTurn = pickOpenSteerDir(
            pos.x,
            pos.z,
            Math.atan2(dirZ, dirX),
            gw.turnBias,
            gw.keepInsideTown,
            true,
          );
          if (uTurn) {
            gw.roamDirX = uTurn[0];
            gw.roamDirZ = uTurn[1];
            gw.roamTimer = 1.6;
          }
          gw.idx = (gw.idx + 1) % gw.waypoints.length;
        }
      }

      if (Math.hypot(vx, vz) > 0.001) {
        const moveYaw = Math.atan2(vx, vz);
        let diff = moveYaw - gw.rig.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        gw.rig.root.rotation.y += diff * Math.min(1, dt * 8.0);
      }
      animateAvatarRig(gw.rig, 'walk', dt);
      gw.onMove?.(pos);
    }
  };

  const radarBuildingKinds = new Set([
    'habit',
    'math',
    'clock',
    'hospital',
    'library',
    'police',
    'fire',
    'uks',
    'pmr',
    'pramuka',
    'market',
    'english_village',
    'fishing',
    'boat_race',
    'kite',
    'marble',
    'trash_bin',
    'tall_building',
    'education_office',
    'study_house',
    'playground',
    'reading_corner',
    'observatory',
    'zoo',
    'sports_hall',
    'lighthouse',
    'maze_start',
    'npc',
  ]);
  const radarBuildings: RadarPoint[] = [];
  const seenBuildingIds = new Set<string>();
  for (const h of hotspots) {
    if (radarBuildingKinds.has(h.kind) && !seenBuildingIds.has(h.id)) {
      seenBuildingIds.add(h.id);
      radarBuildings.push({
        id: h.id,
        kind: h.kind,
        label: h.label,
        x: h.position.x,
        z: h.position.z,
      });
    }
  }
  const radarPortals: RadarPoint[] = hotspots
    .filter((h) => h.kind === 'portal')
    .map((h) => ({
      id: h.id,
      kind: h.kind,
      label: h.label,
      x: h.position.x,
      z: h.position.z,
    }));

  const completionHaloMap = new Map<string, Mesh>();
  const completionHaloMat = mat(scene, `completedHaloM_${islandSlug}`, '#10B981', '#059669', 0.88);
  const tgDefaultHaloMat = tuanGuruHandle.halo.material;

  const setCompletedKinds = (completedKinds: Set<string>) => {
    const lhUnlocked = completedKinds.has('lighthouse');
    const lhGateMesh = scene.getMeshByName(`lhGate_${islandSlug}`);
    if (lhGateMesh) lhGateMesh.setEnabled(!lhUnlocked);

    if (completedKinds.has('tuan_guru')) {
      tuanGuruHandle.halo.material = completionHaloMat;
    } else if (tgDefaultHaloMat) {
      tuanGuruHandle.halo.material = tgDefaultHaloMat;
    }

    for (const h of hotspots) {
      if (h.kind === 'tuan_guru') continue;
      if (!radarBuildingKinds.has(h.kind) && h.kind !== 'maze_finish') continue;
      const isDone =
        completedKinds.has(h.kind) ||
        (h.kind === 'maze_start' && completedKinds.has('maze_finish'));
      const existing = completionHaloMap.get(h.id);
      if (isDone) {
        if (!existing) {
          const diam =
            h.kind === 'tall_building'
              ? 14.5
              : h.kind === 'hospital' || h.kind === 'library'
                ? 9.2
                : h.kind === 'fire' || h.kind === 'english_village' || h.kind === 'study_house'
                  ? 8.0
                  : 5.4;
          const halo = MeshBuilder.CreateTorus(
            `doneHalo_${h.id}`,
            { diameter: diam, thickness: 0.16, tessellation: 24 },
            scene,
          );
          halo.position = new Vector3(h.position.x, 0.09, h.position.z);
          halo.material = completionHaloMat;
          halo.isPickable = false;
          completionHaloMap.set(h.id, halo);
        } else {
          existing.setEnabled(true);
        }
      } else if (existing) {
        existing.setEnabled(false);
      }
    }
  };

  const getRadarSnapshot = (playerPos: Vector3, playerRy: number): IslandRadarSnapshot => {
    const tgPos = tuanGuruHandle.rig.root.position;
    return {
      islandRadius,
      islandShape,
      player: { x: playerPos.x, y: playerPos.y, z: playerPos.z, ry: playerRy },
      tuanGuru: { x: tgPos.x, y: tgPos.y, z: tgPos.z },
      buildings: radarBuildings,
      vehicles: vehicles.map((v) => ({
        id: v.id,
        kind: v.vehicleType,
        label: v.label,
        x: v.mesh.position.x,
        z: v.mesh.position.z,
      })),
      portals: radarPortals,
    };
  };

  const enterableInteriors: EnterableInteriorZone[] = [
    { x: safeTallBuildingPos[0], z: safeTallBuildingPos[1], rx: 6.1, rz: 6.1, maxY: 12.6 },
    { x: educationOfficePos[0], z: educationOfficePos[1], rx: 6.3, rz: 5.8, maxY: 9.8 },
    { x: safeCivic.hospitalPos[0], z: safeCivic.hospitalPos[1], rx: 3.9, rz: 3.2, maxY: 3.55 },
    { x: safeCivic.libraryPos[0], z: safeCivic.libraryPos[1], rx: 3.9, rz: 3.2, maxY: 3.45 },
    { x: studyHousePos[0], z: studyHousePos[1], rx: 3.5, rz: 3.0, maxY: 4.1 },
    { x: houseReadPos[0], z: houseReadPos[1], rx: 3.5, rz: 3.0, maxY: 4.1 },
    { x: houseArtPos[0], z: houseArtPos[1], rx: 3.5, rz: 3.0, maxY: 4.1 },
    { x: houseCoastPos[0], z: houseCoastPos[1], rx: 3.5, rz: 3.0, maxY: 4.1 },
    { x: housePriv1Pos[0], z: housePriv1Pos[1], rx: 3.5, rz: 3.0, maxY: 4.1 },
    { x: housePriv2Pos[0], z: housePriv2Pos[1], rx: 3.5, rz: 3.0, maxY: 4.1 },
  ];

  return {
    hotspots,
    platforms,
    enterableInteriors,
    pierZones,
    vehicles,
    npcRigs,
    animatedMeshes,
    shadowGenerator,
    islandRadius,
    islandShape,
    tallBuildingCenter: safeTallBuildingPos,
    mazeCenter: safeMazePos,
    updateClockDisplay: clockTower.updateClock,
    updateWorldActors,
    getRadarSnapshot,
    setCompletedKinds,
  };
}
