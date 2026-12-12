import { useCallback, useEffect, useRef, useState } from 'react';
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
import { ArrowLeft, ArrowRight, Award, Coins, RefreshCw, Waves, X, Zap } from 'lucide-react';
import { buildAvatarRig } from '../babylon/avatarBuilder';
import { apiFetch } from '../lib/api';
import type { AvatarConfig, UserProfile } from '../types/game';
import { playCoinSound, playRaceCountdownSound } from '../utils/soundEffects';

interface BoatRaceModalProps {
  islandName: string;
  playerName: string;
  playerAvatar: AvatarConfig | null;
  soundEnabled?: boolean;
  onClose: () => void;
  onRaceFinished: (
    updatedUser: UserProfile,
    rank: number,
    xpAwarded: number,
    coinsAwarded: number,
  ) => void;
}

interface BoatHudState {
  phase: 'countdown' | 'racing' | 'finished';
  countdownText: string;
  rank: number;
  distance: number;
  speedKmh: number;
  coins: number;
  paddleBoosts: number;
  statusBanner: string | null;
}

const CHANNEL_LENGTH = 620;
const LANES = [-4.2, 0, 4.2];
const BOAT_COLORS = ['#2563EB', '#EF4444', '#10B981', '#F59E0B', '#EC4899'];
const AI_BOAT_NAMES = ['Layar Biru', 'Nakhoda Bara', 'Dayung Rinjani', 'Perahu Mentari'];

function mat(scene: Scene, name: string, hex: string, emissive?: string, alpha = 1): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.25, 0.25, 0.25);
  if (emissive) m.emissiveColor = Color3.FromHexString(emissive);
  if (alpha < 1) m.alpha = alpha;
  return m;
}

function makeGateBanner(scene: Scene, name: string, text: string, bg: string, fg: string): Mesh {
  const plane = MeshBuilder.CreatePlane(name, { width: 13.5, height: 2.2 }, scene);
  const tex = new DynamicTexture(`${name}_tex`, { width: 768, height: 128 }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 128);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 752, 112);
  ctx.fillStyle = fg;
  ctx.font = 'bold 42px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 384, 65);
  tex.update();

  const m = new StandardMaterial(`${name}_mat`, scene);
  m.diffuseTexture = tex;
  m.emissiveColor = Color3.White();
  m.disableLighting = true;
  m.backFaceCulling = false;
  plane.material = m;
  return plane;
}

function buildRacingOutriggerBoat(
  scene: Scene,
  id: string,
  hullHex: string,
  rowerAvatar: AvatarConfig | null,
  rowerName: string,
): { root: TransformNode; paddleLeft: Mesh; paddleRight: Mesh } {
  const root = new TransformNode(`raceBoat_${id}`, scene);
  const hullMat = mat(scene, `rbHull_${id}`, hullHex);
  const trimMat = mat(scene, `rbTrim_${id}`, '#FEF08A');
  const woodMat = mat(scene, `rbWood_${id}`, '#92400E');

  const hull = MeshBuilder.CreateBox(`rbBody_${id}`, { width: 1.45, height: 0.56, depth: 4.4 }, scene);
  hull.position.y = 0.24;
  hull.material = hullMat;
  hull.parent = root;

  const bow = MeshBuilder.CreateCylinder(`rbBow_${id}`, { diameterTop: 0.18, diameterBottom: 1.45, height: 1.4, tessellation: 4 }, scene);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.position = new Vector3(0, 0.28, 2.75);
  bow.material = hullMat;
  bow.parent = root;

  const rim = MeshBuilder.CreateBox(`rbRim_${id}`, { width: 1.54, height: 0.14, depth: 4.45 }, scene);
  rim.position.y = 0.52;
  rim.material = trimMat;
  rim.parent = root;

  // Cadik kiri-kanan
  [-1.45, 1.45].forEach((cx, ci) => {
    const beam = MeshBuilder.CreateCylinder(`rbCadik_${id}_${ci}`, { diameter: 0.18, height: 3.4, tessellation: 6 }, scene);
    beam.rotation.x = Math.PI / 2;
    beam.position = new Vector3(cx, 0.04, 0);
    beam.material = woodMat;
    beam.parent = root;

    [-0.9, 0.9].forEach((bz, bi) => {
      const arm = MeshBuilder.CreateBox(`rbArm_${id}_${ci}_${bi}`, { width: 1.45, height: 0.08, depth: 0.12 }, scene);
      arm.position = new Vector3(cx * 0.5, 0.35, bz);
      arm.material = woodMat;
      arm.parent = root;
    });
  });

  // Rower sitting & holding paddles
  const rower = buildAvatarRig(
    scene,
    `rower_${id}`,
    rowerAvatar || {
      gender: 'male',
      hairStyle: 'short',
      hairColor: '#1E293B',
      shirtColor: hullHex,
      pantsColor: '#0F172A',
      shoeColor: '#FFFFFF',
      skinColor: '#E5B28A',
      accessory: 'explorer_hat',
      characterName: rowerName,
    },
    rowerName,
  );
  rower.root.parent = root;
  rower.root.position = new Vector3(0, 0.12, -0.2);
  rower.bodyGroup.position.set(0, -0.22, 0);
  rower.leftLegPivot.rotation.x = -1.25;
  rower.rightLegPivot.rotation.x = -1.25;
  rower.leftArmPivot.rotation.x = -0.8;
  rower.rightArmPivot.rotation.x = -0.8;
  rower.namePlane.position.y = 2.4;

  const paddleLeft = MeshBuilder.CreateBox(`rbPadL_${id}`, { width: 0.1, height: 1.5, depth: 0.24 }, scene);
  paddleLeft.position = new Vector3(-0.95, 0.3, 0.2);
  paddleLeft.rotation.z = 0.25;
  paddleLeft.material = trimMat;
  paddleLeft.parent = root;

  const paddleRight = MeshBuilder.CreateBox(`rbPadR_${id}`, { width: 0.1, height: 1.5, depth: 0.24 }, scene);
  paddleRight.position = new Vector3(0.95, 0.3, 0.2);
  paddleRight.rotation.z = -0.25;
  paddleRight.material = trimMat;
  paddleRight.parent = root;

  return { root, paddleLeft, paddleRight };
}

export function BoatRaceModal({
  islandName,
  playerName,
  playerAvatar,
  soundEnabled = true,
  onClose,
  onRaceFinished,
}: BoatRaceModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const [raceRunId, setRaceRunId] = useState(1);
  const [hud, setHud] = useState<BoatHudState>({
    phase: 'countdown',
    countdownText: '3',
    rank: 1,
    distance: 0,
    speedKmh: 0,
    coins: 0,
    paddleBoosts: 2,
    statusBanner: null,
  });
  const [savingResult, setSavingResult] = useState(false);
  const [finishSummary, setFinishSummary] = useState<{
    rank: number;
    coinsCollected: number;
    xpAwarded: number;
    coinsAwarded: number;
    heartBonus: number;
  } | null>(null);

  const steerActionRef = useRef<((dir: -1 | 1) => void) | null>(null);
  const paddleBoostRef = useRef<(() => void) | null>(null);
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const playerAvatarRef = useRef(playerAvatar);
  playerAvatarRef.current = playerAvatar;
  const onRaceFinishedRef = useRef(onRaceFinished);
  onRaceFinishedRef.current = onRaceFinished;

  const submitResult = useCallback(async (finalRank: number, coinsCollected: number) => {
    setSavingResult(true);
    try {
      const res = await apiFetch<{
        xpAwarded: number;
        coinsAwarded: number;
        heartBonus: number;
        user: UserProfile;
      }>('/api/minigame/complete', {
        method: 'POST',
        body: JSON.stringify({
          gameType: 'boat_race',
          rank: finalRank,
          score: finalRank,
          coinsCollected,
        }),
      });
      setFinishSummary({
        rank: finalRank,
        coinsCollected,
        xpAwarded: res.xpAwarded,
        coinsAwarded: res.coinsAwarded,
        heartBonus: res.heartBonus,
      });
      onRaceFinishedRef.current(res.user, finalRank, res.xpAwarded, res.coinsAwarded);
    } catch {
      setFinishSummary({
        rank: finalRank,
        coinsCollected,
        xpAwarded: 45,
        coinsAwarded: 20 + coinsCollected * 2,
        heartBonus: 0,
      });
    } finally {
      setSavingResult(false);
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    setHud({
      phase: 'countdown',
      countdownText: '3',
      rank: 1,
      distance: 0,
      speedKmh: 0,
      coins: 0,
      paddleBoosts: 2,
      statusBanner: null,
    });

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.45, 0.82, 0.99, 1);

    const hemi = new HemisphericLight('bHemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.95;
    const sun = new DirectionalLight('bSun', new Vector3(-0.4, -1, 0.4), scene);
    sun.intensity = 0.95;

    const camera = new FreeCamera('boatCam', new Vector3(0, 5.4, -11.5), scene);
    camera.fov = 0.88;
    camera.setTarget(new Vector3(0, 1.35, 12));

    // Vast Ocean Floor
    const water = MeshBuilder.CreateBox('oceanChannel', { width: 140, height: 0.4, depth: CHANNEL_LENGTH + 180 }, scene);
    water.position = new Vector3(0, -0.2, CHANNEL_LENGTH / 2);
    water.material = mat(scene, 'waterMat', '#0284C7', '#0369A1');

    // Floating Lane Buoys & Coastal Palms along both channel banks
    const buoyRed = mat(scene, 'buoyRed', '#EF4444', '#DC2626');
    const buoyYel = mat(scene, 'buoyYel', '#FACC15', '#EAB308');
    const sandBankMat = mat(scene, 'sandBank', '#FDE68A');
    const grassBankMat = mat(scene, 'grassBank', '#10B981');

    for (let z = 0; z <= CHANNEL_LENGTH + 40; z += 18) {
      [-9.0, 9.0].forEach((bx, bi) => {
        const buoy = MeshBuilder.CreateSphere(`buoy_${z}_${bi}`, { diameter: 0.72, segments: 8 }, scene);
        buoy.position = new Vector3(bx, 0.25, z);
        buoy.material = (z / 18) % 2 === 0 ? buoyRed : buoyYel;
      });
      if (z % 54 === 0) {
        [-18, 18].forEach((ix, ii) => {
          const islet = MeshBuilder.CreateCylinder(`islet_${z}_${ii}`, { diameter: 11, height: 0.8, tessellation: 12 }, scene);
          islet.position = new Vector3(ix, 0.1, z);
          islet.material = sandBankMat;
          const cap = MeshBuilder.CreateCylinder(`isletG_${z}_${ii}`, { diameter: 8, height: 0.5, tessellation: 10 }, scene);
          cap.position = new Vector3(ix, 0.55, z);
          cap.material = grassBankMat;
        });
      }
    }

    // Start & Finish Gate Banners
    const startGate = makeGateBanner(scene, 'boatStartGate', 'START LOMBA DAYUNG PERAHU', '#065F46', '#FEF08A');
    startGate.position = new Vector3(0, 4.6, 4);
    const finishGate = makeGateBanner(scene, 'boatFinishGate', 'GARIS FINISH ANTAR PULAU!', '#9A3412', '#FEF08A');
    finishGate.position = new Vector3(0, 4.8, CHANNEL_LENGTH);

    // Build 5 Boats
    const playerBoat = buildRacingOutriggerBoat(
      scene,
      'player',
      BOAT_COLORS[0],
      playerAvatarRef.current,
      playerNameRef.current,
    );
    playerBoat.root.position = new Vector3(LANES[1], 0, 0);

    const aiBoats = AI_BOAT_NAMES.map((aiName, idx) => {
      const startLane = idx < 2 ? 0 : 2;
      const built = buildRacingOutriggerBoat(scene, `ai_${idx}`, BOAT_COLORS[idx + 1], null, aiName);
      built.root.position = new Vector3(LANES[startLane], 0, -2.5 - idx * 2.1);
      return {
        ...built,
        name: aiName,
        laneIdx: startLane,
        x: LANES[startLane],
        z: -2.5 - idx * 2.1,
        speed: 0,
        baseMax: 24.5 + idx * 0.75,
        dodgeSkill: 0.64 + (idx % 3) * 0.05,
        stagger: 0,
        surgeTimer: 0,
      };
    });

    // Collectibles & Obstacles along the ocean course: Sea Coins, Emerald Speed Currents, and Sea Rocks
    interface SeaObject {
      type: 'coin' | 'rock' | 'current';
      mesh: Mesh;
      laneIdx: number;
      z: number;
      hit: boolean;
    }
    const seaObjects: SeaObject[] = [];
    const coinMat = mat(scene, 'seaCoinM', '#FACC15', '#EAB308');
    const rockMat = mat(scene, 'seaRockM', '#475569');
    const curMat = mat(scene, 'seaCurM', '#10B981', '#059669', 0.85);

    for (let z = 34, wave = 0; z < CHANNEL_LENGTH - 24; z += 25, wave++) {
      const rockLane = (wave * 2 + 1) % 3;
      const coinLane = (rockLane + 1) % 3;
      const curLane = (rockLane + 2) % 3;

      const rock = MeshBuilder.CreatePolyhedron(`seaRock_${wave}`, { type: 1, size: 1.05 }, scene);
      rock.position = new Vector3(LANES[rockLane], 0.42, z);
      rock.scaling = new Vector3(1.25, 0.85, 1.25);
      rock.material = rockMat;
      seaObjects.push({ type: 'rock', mesh: rock, laneIdx: rockLane, z, hit: false });

      const coin = MeshBuilder.CreateCylinder(`seaCoin_${wave}`, { diameter: 1.15, height: 0.22, tessellation: 14 }, scene);
      coin.rotation.x = Math.PI / 2;
      coin.position = new Vector3(LANES[coinLane], 0.95, z + 5);
      coin.material = coinMat;
      seaObjects.push({ type: 'coin', mesh: coin, laneIdx: coinLane, z: z + 5, hit: false });

      if (wave % 2 === 0) {
        const currentPad = MeshBuilder.CreateBox(`seaCur_${wave}`, { width: 2.6, height: 0.12, depth: 6.5 }, scene);
        currentPad.position = new Vector3(LANES[curLane], 0.08, z + 10);
        currentPad.material = curMat;
        seaObjects.push({ type: 'current', mesh: currentPad, laneIdx: curLane, z: z + 10, hit: false });
      }
    }

    // Race simulation state
    let pLane = 1;
    let pX = LANES[1];
    let pZ = 0;
    let pSpeed = 0;
    let pStagger = 0;
    let pBoostTimer = 0;
    let pCharges = 2;
    let pCoins = 0;
    let prevRank = 1;
    let bannerTimer = 0;
    let bannerText: string | null = null;
    let phase: BoatHudState['phase'] = 'countdown';
    let countdownTimer = 3.2;
    let lastCountdownShown = '';
    let simTime = 0;
    let hudSync = 0;
    let finishedSent = false;

    const setBanner = (msg: string, dur = 1.7) => {
      bannerText = msg;
      bannerTimer = dur;
    };

    steerActionRef.current = (dir: -1 | 1) => {
      if (phase !== 'racing') return;
      pLane = Math.max(0, Math.min(2, pLane + dir));
    };

    paddleBoostRef.current = () => {
      if (phase !== 'racing' || pCharges <= 0 || pBoostTimer > 0.25) return;
      pCharges -= 1;
      pBoostTimer = 2.0;
      setBanner('KAYUHAN PENUH! Kecepatan Meningkat!', 1.5);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') steerActionRef.current?.(-1);
      if (e.code === 'ArrowRight' || e.code === 'KeyD') steerActionRef.current?.(1);
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        paddleBoostRef.current?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    let lastFrameMs = performance.now();
    scene.onBeforeRenderObservable.add(() => {
      const nowMs = performance.now();
      const rawDt = (nowMs - lastFrameMs) / 1000;
      lastFrameMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.004, rawDt > 0 ? rawDt : engine.getDeltaTime() / 1000));
      simTime += dt;

      if (bannerTimer > 0) {
        bannerTimer = Math.max(0, bannerTimer - dt);
        if (bannerTimer === 0) bannerText = null;
      }

      if (phase === 'countdown') {
        countdownTimer -= dt;
        const label =
          countdownTimer > 2.2 ? '3' : countdownTimer > 1.2 ? '2' : countdownTimer > 0.35 ? '1' : 'DAYUNG!';
        if (label !== lastCountdownShown) {
          lastCountdownShown = label;
          if (label === '3' || label === '2' || label === '1') {
            playRaceCountdownSound(soundEnabledRef.current, 'tick');
          }
          setHud((prev) => ({ ...prev, phase: 'countdown', countdownText: label }));
        }
        if (countdownTimer <= 0.35) {
          phase = 'racing';
          playRaceCountdownSound(soundEnabledRef.current, 'go');
          setBanner('DAYUNG! Lomba Dimulai!', 1.4);
          setHud((prev) => ({ ...prev, phase: 'racing', countdownText: 'DAYUNG!' }));
        }
      } else if (phase === 'racing') {
        if (pStagger > 0) pStagger = Math.max(0, pStagger - dt);
        if (pBoostTimer > 0) pBoostTimer = Math.max(0, pBoostTimer - dt);

        const targetMax = pBoostTimer > 0 ? 35.5 : pStagger > 0 ? 14.5 : 26.8;
        pSpeed += (targetMax - pSpeed) * Math.min(1, dt * 2.5);
        pZ += pSpeed * dt;

        const targetX = LANES[pLane];
        pX += (targetX - pX) * Math.min(1, dt * 8.5);
        playerBoat.root.position.set(pX, Math.sin(simTime * 4) * 0.08, pZ);
        playerBoat.root.rotation.z = (pX - targetX) * 0.06;

        // Animate paddles
        const stroke = Math.sin(simTime * (pBoostTimer > 0 ? 15 : 8)) * 0.65;
        playerBoat.paddleLeft.rotation.x = stroke;
        playerBoat.paddleRight.rotation.x = stroke;

        // Check sea objects for player
        for (const obj of seaObjects) {
          if (obj.hit) continue;
          if (Math.abs(obj.z - pZ) < 2.2 && Math.abs(LANES[obj.laneIdx] - pX) < 1.5) {
            obj.hit = true;
            if (obj.type === 'coin') {
              obj.mesh.isVisible = false;
              pCoins += 1;
              playCoinSound(soundEnabledRef.current);
              if (pCoins % 4 === 0) {
                pCharges = Math.min(4, pCharges + 1);
                setBanner('+1 Kayuhan Penuh (Spasi)!', 1.4);
              }
            } else if (obj.type === 'current') {
              pBoostTimer = Math.max(pBoostTimer, 1.8);
              pSpeed = Math.max(pSpeed, 34);
              setBanner('Arus Dorong! Melaju kencang!', 1.3);
            } else {
              obj.mesh.isVisible = false;
              pStagger = 1.25;
              pSpeed *= 0.48;
              setBanner('Menabrak Karang! Hindari karang!', 1.3);
            }
          }
        }

        // Update AI boats with obstacle collision & current boosts for real overtaking
        aiBoats.forEach((ai, idx) => {
          if (ai.stagger > 0) ai.stagger = Math.max(0, ai.stagger - dt);
          if (ai.surgeTimer > 0) ai.surgeTimer = Math.max(0, ai.surgeTimer - dt);

          const upcomingRock = seaObjects.find(
            (o) => !o.hit && o.type === 'rock' && o.laneIdx === ai.laneIdx && o.z > ai.z && o.z - ai.z < 12,
          );
          if (upcomingRock && Math.random() < ai.dodgeSkill * dt * 10) {
            const safe = [0, 1, 2].filter(
              (l) => l !== ai.laneIdx && !seaObjects.some((o) => !o.hit && o.type === 'rock' && o.laneIdx === l && Math.abs(o.z - upcomingRock.z) < 8),
            );
            if (safe.length > 0) ai.laneIdx = safe[Math.floor(Math.random() * safe.length)];
          }

          const hitRock = seaObjects.find(
            (o) => !o.hit && o.type === 'rock' && o.laneIdx === ai.laneIdx && Math.abs(o.z - ai.z) < 2.0,
          );
          if (hitRock) {
            hitRock.hit = true;
            hitRock.mesh.isVisible = false;
            ai.stagger = 1.2;
            ai.speed *= 0.45;
          }

          const hitCurrent = seaObjects.find(
            (o) => o.type === 'current' && o.laneIdx === ai.laneIdx && Math.abs(o.z - ai.z) < 3.0,
          );
          if (hitCurrent && ai.surgeTimer <= 0.2) {
            ai.surgeTimer = 1.4;
          }

          const gapBehind = Math.max(0, pZ - ai.z);
          const slipstream = gapBehind > 8 ? Math.min(2.4, gapBehind * 0.08) : 0;
          const wave = Math.sin(simTime * 1.4 + idx * 1.9) * 1.8;
          const targetAiSpeed =
            ai.stagger > 0 ? 13.5 : ai.surgeTimer > 0 ? 33.0 : ai.baseMax + wave + slipstream;
          ai.speed += (targetAiSpeed - ai.speed) * Math.min(1, dt * 2.2);
          ai.z += ai.speed * dt;
          ai.x += (LANES[ai.laneIdx] - ai.x) * Math.min(1, dt * 5.0);

          ai.root.position.set(ai.x, Math.sin(simTime * 4 + idx) * 0.08, ai.z);
          const aiStroke = Math.sin(simTime * 9 + idx) * 0.65;
          ai.paddleLeft.rotation.x = aiStroke;
          ai.paddleRight.rotation.x = aiStroke;
        });

        // Compute rank dynamically
        const rank = 1 + aiBoats.filter((ai) => ai.z > pZ).length;
        if (rank < prevRank) {
          setBanner(`Berhasil menyalip ke Posisi #${rank}!`, 1.4);
        } else if (rank > prevRank) {
          setBanner(`Lawan menyalip! Posisi #${rank}`, 1.2);
        }
        prevRank = rank;

        // Spin coins
        for (const obj of seaObjects) {
          if (obj.type === 'coin' && !obj.hit) {
            obj.mesh.rotation.y += dt * 3.0;
          }
        }

        if (pZ >= CHANNEL_LENGTH && !finishedSent) {
          finishedSent = true;
          phase = 'finished';
          setHud({
            phase: 'finished',
            countdownText: 'FINISH!',
            rank,
            distance: CHANNEL_LENGTH,
            speedKmh: Math.round(pSpeed * 2.2),
            coins: pCoins,
            paddleBoosts: pCharges,
            statusBanner: null,
          });
          submitResult(rank, pCoins);
        } else {
          hudSync += dt;
          if (hudSync >= 0.08) {
            hudSync = 0;
            setHud({
              phase: 'racing',
              countdownText: '',
              rank,
              distance: Math.min(CHANNEL_LENGTH, Math.round(pZ)),
              speedKmh: Math.round(pSpeed * 2.2),
              coins: pCoins,
              paddleBoosts: pCharges,
              statusBanner: bannerText,
            });
          }
        }
      }

      camera.position.set(pX * 0.45, 5.4, pZ - 11.5);
      camera.setTarget(new Vector3(pX * 0.45, 1.35, pZ + 12));
    });

    engine.runRenderLoop(() => {
      scene.render();
    });

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      engine.stopRenderLoop();
      engine.dispose();
    };
  }, [raceRunId, submitResult]);

  const progressPct = Math.min(100, Math.round((hud.distance / CHANNEL_LENGTH) * 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-5 backdrop-blur-sm">
      <div className="relative flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <Waves className="h-5 w-5 text-cyan-400 shrink-0" />
            <div>
              <div className="text-xs font-medium text-cyan-300">
                Lomba Dayung 5 Perahu · {islandName}
              </div>
              <h2 className="text-base font-extrabold">Balap Perahu Antar Pulau</h2>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold tabular-nums">
            <span>Posisi: #{hud.rank}/5</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>Jarak: {hud.distance}/{CHANNEL_LENGTH}m</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-cyan-300">{hud.speedKmh} km/j</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" />
              {hud.coins}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 3D Ocean Race Canvas */}
        <div className="relative flex-1 bg-sky-900">
          <canvas ref={canvasRef} className="h-full w-full outline-none" />

          {/* Progress Bar */}
          <div className="pointer-events-none absolute top-3 left-1/2 w-[85%] max-w-md -translate-x-1/2">
            <div className="flex justify-between text-[11px] font-bold text-white drop-shadow mb-1">
              <span>Start Pulau</span>
              <span>Finish ({progressPct}%)</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/60 border border-white/20">
              <div className="h-full bg-amber-400 transition-transform" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {/* Countdown Overlay */}
          {hud.phase === 'countdown' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/35">
              <div className="rounded-2xl bg-slate-900/90 px-8 py-5 text-center text-white border border-amber-400">
                <div className="text-xs font-bold text-cyan-300 mb-1">Bersiap di Garis Start</div>
                <div className="text-5xl font-black text-amber-400">{hud.countdownText}</div>
              </div>
            </div>
          )}

          {/* Live Overtake / Current Banner */}
          {hud.phase === 'racing' && hud.statusBanner && (
            <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 rounded-xl bg-slate-950/85 px-4 py-1.5 text-xs font-extrabold text-amber-300 border border-amber-400/50">
              {hud.statusBanner}
            </div>
          )}

          {/* Finish Modal Overlay */}
          {hud.phase === 'finished' && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
              <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl space-y-4">
                <div className="flex items-center gap-3">
                  <Award className="h-9 w-9 text-amber-500 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-sky-700">Balap Perahu Selesai</div>
                    <h3 className="text-xl font-extrabold">
                      {hud.rank === 1 ? 'Juara #1 Antar Pulau!' : `Finish Posisi #${hud.rank} dari 5`}
                    </h3>
                  </div>
                </div>

                {savingResult ? (
                  <div className="text-center text-xs text-slate-500 py-3">
                    Menyimpan hadiah lomba dayung...
                  </div>
                ) : finishSummary ? (
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                      <div className="text-[11px] font-bold text-blue-700">Hadiah XP</div>
                      <div className="mt-1 text-lg font-extrabold text-blue-900 tabular-nums">
                        +{finishSummary.xpAwarded}
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <div className="text-[11px] font-bold text-amber-700">Total Koin</div>
                      <div className="mt-1 text-lg font-extrabold text-amber-900 tabular-nums">
                        +{finishSummary.coinsAwarded}
                      </div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                      <div className="text-[11px] font-bold text-rose-700">Bonus Hati</div>
                      <div className="mt-1 text-lg font-extrabold text-rose-900 tabular-nums">
                        +{finishSummary.heartBonus}
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFinishSummary(null);
                      setRaceRunId((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Lomba Lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl bg-sky-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-sky-800 cursor-pointer"
                  >
                    Kembali ke Pulau
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Controls Bar (Desktop & Touch) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950 px-4 py-3 text-white">
          <div className="text-xs text-slate-300">
            Hindari karang · Masuk arus hijau · Ambil koin laut
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => steerActionRef.current?.(-1)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kiri</span>
            </button>
            <button
              type="button"
              onClick={() => paddleBoostRef.current?.()}
              disabled={hud.paddleBoosts <= 0}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-45 cursor-pointer"
            >
              <Zap className="h-4 w-4" />
              <span>Kayuh Penuh ({hud.paddleBoosts})</span>
            </button>
            <button
              type="button"
              onClick={() => steerActionRef.current?.(1)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold hover:bg-slate-700 cursor-pointer"
            >
              <span>Kanan</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
