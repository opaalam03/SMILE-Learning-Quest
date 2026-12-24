import { useEffect, useRef, useState } from 'react';
import {
  ArcRotateCamera,
  Engine,
  Scene,
  Vector3,
} from '@babylonjs/core';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gamepad2,
  Hand,
  X,
  Zap,
} from 'lucide-react';
import {
  animateAvatarRig,
  applyVehiclePose,
  buildAvatarRig,
  resetAvatarPose,
  showAvatarEmote,
  type AvatarRig,
} from '../babylon/avatarBuilder';
import {
  buildIslandWorld,
  type BuiltIslandWorld,
  type InteractiveHotspot,
  type IslandRadarSnapshot,
  type VehicleActor,
  type VehicleType,
} from '../babylon/islandScenes';
import type { AvatarConfig, RoomPlayer } from '../types/game';
import {
  playCoinSound,
  playJumpSound,
  playKeyPickupSound,
  playTrashPickupSound,
  playVehicleHornSound,
} from '../utils/soundEffects';

interface BabylonWorldCanvasProps {
  islandSlug: string;
  myUserId: number;
  myAvatar: AvatarConfig | null;
  myName: string;
  myLevel: number;
  collectedKeys: string[];
  remotePlayers: RoomPlayer[];
  latestEmote: { userId: number; text: string; seq: number } | null;
  onMoveEmit: (x: number, y: number, z: number, ry: number, animState: 'idle' | 'walk' | 'run' | 'jump') => void;
  onHotspotChange: (hotspot: InteractiveHotspot | null) => void;
  onInteract: (hotspot: InteractiveHotspot) => void;
  onFallDamage: (dropHeight: number) => void;
  onPickup: (
    kind: 'coin' | 'key' | 'trash' | 'maze_coin',
    itemId: string,
    label: string,
    trashCategory?: 'Organik' | 'Anorganik' | 'Kertas',
  ) => void;
  onVehicleChange: (vehicle: { id: string; label: string; vehicleType: VehicleType } | null) => void;
  onRadarUpdate?: (snapshot: IslandRadarSnapshot) => void;
  completedKinds?: string[];
  soundEnabled?: boolean;
  lowGraphics?: boolean;
  hornSignal?: number;
  dismountSignal: number;
  respawnSignal: number;
  interactSignal?: number;
  resetTrashSignal?: number;
  resetMazeSignal?: number;
  teleportCommand?: { target: 'tall_building' | 'maze'; seq: number } | null;
  isModalOpen: boolean;
}

export function BabylonWorldCanvas({
  islandSlug,
  myUserId,
  myAvatar,
  myName,
  myLevel,
  collectedKeys,
  remotePlayers,
  latestEmote,
  onMoveEmit,
  onHotspotChange,
  onInteract,
  onFallDamage,
  onPickup,
  onVehicleChange,
  onRadarUpdate,
  completedKinds = [],
  soundEnabled = true,
  lowGraphics = false,
  hornSignal = 0,
  dismountSignal,
  respawnSignal,
  interactSignal = 0,
  resetTrashSignal = 0,
  resetMazeSignal = 0,
  teleportCommand = null,
  isModalOpen,
}: BabylonWorldCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const lowGraphicsRef = useRef<boolean>(lowGraphics);
  lowGraphicsRef.current = lowGraphics;
  const [webglError, setWebglError] = useState<string | null>(null);
  const [showActionButtons, setShowActionButtons] = useState(false);
  const [isCompactLandscape, setIsCompactLandscape] = useState(false);
  const [touchSprint, setTouchSprint] = useState(false);
  const [joystickKnob, setJoystickKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joystickActive, setJoystickActive] = useState(false);
  const [showCameraHint, setShowCameraHint] = useState(true);

  useEffect(() => {
    setShowCameraHint(true);
    const timer = window.setTimeout(() => setShowCameraHint(false), 5500);
    return () => window.clearTimeout(timer);
  }, [islandSlug]);

  // Keep dynamic player props in refs so picking up coins/keys or gaining XP NEVER rebuilds the 3D scene
  const myAvatarRef = useRef<AvatarConfig | null>(myAvatar);
  myAvatarRef.current = myAvatar;

  const myNameRef = useRef<string>(myName);
  myNameRef.current = myName;

  const myLevelRef = useRef<number>(myLevel);
  myLevelRef.current = myLevel;

  const myUserIdRef = useRef<number>(myUserId);
  myUserIdRef.current = myUserId;

  const remotePlayersRef = useRef<RoomPlayer[]>(remotePlayers);
  remotePlayersRef.current = remotePlayers;

  const isModalOpenRef = useRef(isModalOpen);
  isModalOpenRef.current = isModalOpen;

  const collectedKeysRef = useRef<string[]>(collectedKeys);
  collectedKeysRef.current = collectedKeys;

  const touchSprintRef = useRef(touchSprint);
  touchSprintRef.current = touchSprint;

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const completedKindsRef = useRef<string[]>(completedKinds);
  completedKindsRef.current = completedKinds;

  const onMoveEmitRef = useRef(onMoveEmit);
  onMoveEmitRef.current = onMoveEmit;

  const onHotspotChangeRef = useRef(onHotspotChange);
  onHotspotChangeRef.current = onHotspotChange;

  const onInteractRef = useRef(onInteract);
  onInteractRef.current = onInteract;

  const onFallDamageRef = useRef(onFallDamage);
  onFallDamageRef.current = onFallDamage;

  const onPickupRef = useRef(onPickup);
  onPickupRef.current = onPickup;

  const onVehicleChangeRef = useRef(onVehicleChange);
  onVehicleChangeRef.current = onVehicleChange;

  const onRadarUpdateRef = useRef(onRadarUpdate);
  onRadarUpdateRef.current = onRadarUpdate;

  const myRigRef = useRef<AvatarRig | null>(null);
  const worldRef = useRef<BuiltIslandWorld | null>(null);
  const dismountFnRef = useRef<(() => void) | null>(null);
  const respawnFnRef = useRef<(() => void) | null>(null);
  const resetTrashFnRef = useRef<(() => void) | null>(null);
  const resetMazeFnRef = useRef<(() => void) | null>(null);
  const teleportFnRef = useRef<((target: 'tall_building' | 'maze') => void) | null>(null);
  const hornFnRef = useRef<(() => void) | null>(null);
  const remoteRigsRef = useRef<
    Map<
      number,
      { rig: AvatarRig; targetPos: Vector3; targetRy: number; animState: 'idle' | 'walk' | 'run' | 'jump' }
    >
  >(new Map());

  // Touch / Analog joystick state
  const dpadVecRef = useRef({ x: 0, y: 0 });
  const dpadOriginRef = useRef<{ x: number; y: number } | null>(null);
  const dpadPointerIdRef = useRef<number | null>(null);
  const dpadRadiusRef = useRef<number>(36);
  const touchJumpRef = useRef(false);
  const touchInteractRef = useRef(false);

  const [viewportInset, setViewportInset] = useState({ bottom: 0, left: 0, right: 0 });

  useEffect(() => {
    let timerId: number | null = null;
    const updateViewport = () => {
      const vv = window.visualViewport;
      const vw = vv ? vv.width : window.innerWidth;
      const vh = vv ? vv.height : window.innerHeight;
      setIsCompactLandscape(vh <= 560 && vw > vh);

      if (vv) {
        const bottom = Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height)));
        const left = Math.max(0, Math.round(vv.offsetLeft));
        const right = Math.max(0, Math.round(window.innerWidth - (vv.offsetLeft + vv.width)));
        setViewportInset({ bottom, left, right });
      } else {
        setViewportInset({ bottom: 0, left: 0, right: 0 });
      }
    };
    const scheduleUpdate = () => {
      updateViewport();
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(updateViewport, 220);
    };

    updateViewport();
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('orientationchange', scheduleUpdate);
    document.addEventListener('fullscreenchange', scheduleUpdate);
    document.addEventListener('webkitfullscreenchange', scheduleUpdate);
    window.visualViewport?.addEventListener('resize', scheduleUpdate);
    window.visualViewport?.addEventListener('scroll', scheduleUpdate);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      document.removeEventListener('fullscreenchange', scheduleUpdate);
      document.removeEventListener('webkitfullscreenchange', scheduleUpdate);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
    };
  }, []);

  useEffect(() => {
    if (dismountSignal > 0) {
      dismountFnRef.current?.();
    }
  }, [dismountSignal]);

  useEffect(() => {
    if (respawnSignal > 0) {
      respawnFnRef.current?.();
    }
  }, [respawnSignal]);

  useEffect(() => {
    if (interactSignal > 0) {
      touchInteractRef.current = true;
    }
  }, [interactSignal]);

  useEffect(() => {
    if (resetTrashSignal > 0) {
      resetTrashFnRef.current?.();
    }
  }, [resetTrashSignal]);

  useEffect(() => {
    if (resetMazeSignal > 0) {
      resetMazeFnRef.current?.();
    }
  }, [resetMazeSignal]);

  useEffect(() => {
    if (teleportCommand && teleportCommand.seq > 0) {
      teleportFnRef.current?.(teleportCommand.target);
    }
  }, [teleportCommand]);

  useEffect(() => {
    if (hornSignal > 0) {
      hornFnRef.current?.();
    }
  }, [hornSignal]);

  useEffect(() => {
    worldRef.current?.setCompletedKinds(new Set(completedKinds));
  }, [completedKinds]);

  // Reset analog stick if modal opens so player never keeps walking
  useEffect(() => {
    if (isModalOpen) {
      dpadPointerIdRef.current = null;
      dpadOriginRef.current = null;
      dpadVecRef.current = { x: 0, y: 0 };
      setJoystickKnob({ x: 0, y: 0 });
      setJoystickActive(false);
    }
  }, [isModalOpen]);

  // Show incoming emotes on avatars
  useEffect(() => {
    if (!latestEmote) return;
    if (latestEmote.userId === myUserId && myRigRef.current) {
      showAvatarEmote(myRigRef.current, latestEmote.text);
      return;
    }
    const remote = remoteRigsRef.current.get(latestEmote.userId);
    if (remote) {
      showAvatarEmote(remote.rig, latestEmote.text);
    }
  }, [latestEmote, myUserId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Konteks 3D WebGL terputus. Memulihkan tampilan dunia...');
    };
    const handleRestored = () => {
      setWebglError(null);
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);

    let engine: Engine;
    try {
      engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
      engine.setHardwareScalingLevel(lowGraphicsRef.current ? 1.5 : 1.0);
      engineRef.current = engine;
    } catch {
      setWebglError('Perangkat ini belum mendukung akselerasi WebGL 3D.');
      return;
    }

    const scene = new Scene(engine);
    // Close eye-level 3rd-person walking camera (2x closer, identical distance forward & backward)
    const WALK_RADIUS = 2.85;
    const WALK_BETA = 1.44;
    const camera = new ArcRotateCamera(
      'thirdPersonCam',
      Math.PI / 2,
      WALK_BETA,
      WALK_RADIUS,
      new Vector3(0, 1.28, 10),
      scene,
    );
    camera.fov = 0.9;
    camera.minZ = 0.2;
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 2.1;
    camera.upperRadiusLimit = 22.0;
    camera.lowerBetaLimit = 1.24;
    camera.upperBetaLimit = 1.51;
    camera.wheelPrecision = 28;
    camera.panningSensibility = 0;

    let isOrbiting = false;
    const onCanvasPointerDown = () => {
      isOrbiting = true;
    };
    const onCanvasPointerUp = () => {
      isOrbiting = false;
    };
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);

    const world = buildIslandWorld(scene, islandSlug);
    worldRef.current = world;
    world.setCompletedKinds(new Set(completedKindsRef.current));
    const collectedStars = new Set<string>();
    const collectedPickups = new Set<string>(collectedKeysRef.current);

    for (const h of world.hotspots) {
      if (h.kind === 'key' && h.itemId && collectedPickups.has(h.itemId) && h.mesh) {
        h.mesh.setEnabled(false);
      }
    }

    const myRig = buildAvatarRig(
      scene,
      `me_${myUserId}`,
      myAvatarRef.current,
      `${myNameRef.current} · Lv.${myLevelRef.current}`,
      world.shadowGenerator,
    );
    const spawnSlot = Math.abs(myUserIdRef.current || 1) % 8;
    const spawnAngle = (spawnSlot / 8) * Math.PI * 2;
    const spawnRadius = myUserIdRef.current ? 1.65 : 0;
    const spawnX = Math.round(Math.cos(spawnAngle) * spawnRadius * 100) / 100;
    const spawnZ = Math.round((7.8 + Math.sin(spawnAngle) * spawnRadius) * 100) / 100;
    myRig.root.position = new Vector3(spawnX, 0, spawnZ);
    myRig.root.rotation.y = Math.PI;
    myRigRef.current = myRig;

    let activeVehicle: VehicleActor | null = null;
    let vy = 0;
    let isGrounded = true;
    let peakY = 0;
    let lastEmitAt = 0;
    let lastRadarAt = 0;
    let lastNearestId: string | null = null;
    let dismissedAutoId: string | null = null;
    let timeAcc = 0;

    const dismountVehicle = () => {
      if (!activeVehicle) return;
      const vh = world.hotspots.find((h) => h.kind === 'vehicle' && h.vehicleId === activeVehicle?.id);
      if (vh) {
        vh.position.set(myRig.root.position.x, 0, myRig.root.position.z);
      }
      resetAvatarPose(myRig);
      activeVehicle = null;
      onVehicleChangeRef.current(null);
    };
    dismountFnRef.current = dismountVehicle;

    respawnFnRef.current = () => {
      dismountVehicle();
      myRig.root.position.set(0, 0, 7.8);
      myRig.root.rotation.y = Math.PI;
      camera.alpha = Math.PI / 2;
      camera.beta = WALK_BETA;
      camera.radius = WALK_RADIUS;
      vy = 0;
      isGrounded = true;
      peakY = 0;
    };

    resetTrashFnRef.current = () => {
      for (const h of world.hotspots) {
        if (h.kind === 'trash' && h.itemId) {
          collectedPickups.delete(h.itemId);
          if (h.mesh) h.mesh.setEnabled(true);
        }
      }
    };

    resetMazeFnRef.current = () => {
      for (const h of world.hotspots) {
        if (h.kind === 'maze_coin' && h.itemId) {
          collectedPickups.delete(h.itemId);
          if (h.mesh) h.mesh.setEnabled(true);
        }
      }
      const [mx, mz] = world.mazeCenter;
      dismountVehicle();
      myRig.root.position.set(mx - 5.6, 0, mz + 9.2);
      myRig.root.rotation.y = Math.PI;
      vy = 0;
      isGrounded = true;
      peakY = 0;
    };

    teleportFnRef.current = (target) => {
      dismountVehicle();
      if (target === 'tall_building') {
        const [bx, bz] = world.tallBuildingCenter;
        // Always place player at the entrance facing the town road/center rather than behind near the beach
        const useNorthDoor = Math.hypot(bx, bz - 8.6) <= Math.hypot(bx, bz + 8.6);
        myRig.root.position.set(bx, 0, useNorthDoor ? bz - 8.6 : bz + 8.6);
        myRig.root.rotation.y = useNorthDoor ? 0 : Math.PI;
        camera.alpha = useNorthDoor ? -Math.PI / 2 : Math.PI / 2;
      } else {
        const [mx, mz] = world.mazeCenter;
        myRig.root.position.set(mx - 5.6, 0, mz + 9.2);
        myRig.root.rotation.y = Math.PI;
        camera.alpha = Math.PI / 2;
      }
      camera.beta = WALK_BETA;
      camera.radius = WALK_RADIUS;
      vy = 0;
      isGrounded = true;
      peakY = 0;
    };

    hornFnRef.current = () => {
      if (activeVehicle) {
        playVehicleHornSound(soundEnabledRef.current, activeVehicle.vehicleType);
      }
    };

    const getGroundHeightAt = (px: number, pz: number, maxFootY: number): number => {
      let highest = 0;
      for (const p of world.platforms) {
        if (p.requiresStation && !completedKindsRef.current.includes(p.requiresStation)) {
          continue;
        }
        if (
          px >= p.minX - 0.34 &&
          px <= p.maxX + 0.34 &&
          pz >= p.minZ - 0.34 &&
          pz <= p.maxZ + 0.34 &&
          p.topY <= maxFootY &&
          p.topY > highest
        ) {
          highest = p.topY;
        }
      }
      for (const pzZone of world.pierZones) {
        const dx = px - pzZone.originX;
        const dz = pz - pzZone.originZ;
        const along = dx * pzZone.dirX + dz * pzZone.dirZ;
        const perp = dx * -pzZone.dirZ + dz * pzZone.dirX;
        if (
          along >= pzZone.minAlong - 0.3 &&
          along <= pzZone.maxAlong + 0.3 &&
          Math.abs(perp) <= pzZone.halfWidth + 0.25 &&
          pzZone.topY <= maxFootY &&
          pzZone.topY > highest
        ) {
          highest = pzZone.topY;
        }
      }
      return highest;
    };

    const resolveHorizontalObstacles = () => {
      const margin = activeVehicle ? (activeVehicle.vehicleType === 'car' ? 1.15 : 0.72) : 0.32;
      const footY = myRig.root.position.y;
      for (const p of world.platforms) {
        if (p.walkableOnly) continue;
        if (p.lockUntilStation && completedKindsRef.current.includes(p.lockUntilStation)) {
          continue;
        }
        const minY = p.minY ?? 0;
        if (footY >= p.topY - 0.38 || footY + 1.72 <= minY) continue;
        const minX = p.minX - margin;
        const maxX = p.maxX + margin;
        const minZ = p.minZ - margin;
        const maxZ = p.maxZ + margin;
        const px = myRig.root.position.x;
        const pz = myRig.root.position.z;
        if (px > minX && px < maxX && pz > minZ && pz < maxZ) {
          const dLeft = px - minX;
          const dRight = maxX - px;
          const dFront = pz - minZ;
          const dBack = maxZ - pz;
          const smallest = Math.min(dLeft, dRight, dFront, dBack);
          if (smallest === dLeft) myRig.root.position.x = minX;
          else if (smallest === dRight) myRig.root.position.x = maxX;
          else if (smallest === dFront) myRig.root.position.z = minZ;
          else myRig.root.position.z = maxZ;
        }
      }
    };

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (isModalOpenRef.current) return;
      const code = e.code;
      keys.add(code);
      if (code === 'KeyE') {
        touchInteractRef.current = true;
      }
      if (code === 'KeyF') {
        dismountVehicle();
      }
      if (code === 'KeyH' && !e.repeat && activeVehicle) {
        playVehicleHornSound(soundEnabledRef.current, activeVehicle.vehicleType);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const remoteMap = remoteRigsRef.current;
    remoteMap.clear();

    scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
      timeAcc += dt;

      world.updateClockDisplay(new Date());
      world.updateWorldActors(dt, timeAcc);

      for (const npc of world.npcRigs) {
        animateAvatarRig(npc, 'idle', dt);
      }
      for (const item of world.animatedMeshes) {
        item.mesh.position.y = item.baseY + Math.sin(timeAcc * item.speed) * 0.16;
        if (item.spin) {
          if (item.spinAxis === 'z') {
            item.mesh.rotation.z += dt * 1.35;
          } else if (item.spinAxis === 'x') {
            item.mesh.rotation.x += dt * 0.9;
          } else {
            item.mesh.rotation.y += dt * 0.9;
          }
        }
      }

      // Sync remote players
      const activeRemoteIds = new Set<number>();
      for (const rp of remotePlayersRef.current) {
        if (rp.userId === myUserIdRef.current) continue;
        activeRemoteIds.add(rp.userId);
        let entry = remoteMap.get(rp.userId);
        if (!entry) {
          const rig = buildAvatarRig(
            scene,
            `remote_${rp.userId}`,
            rp.avatarConfig,
            `${rp.characterName} · Lv.${rp.level}`,
            world.shadowGenerator,
          );
          rig.root.position = new Vector3(rp.x, rp.y, rp.z);
          rig.root.rotation.y = rp.ry;
          entry = {
            rig,
            targetPos: new Vector3(rp.x, rp.y, rp.z),
            targetRy: rp.ry,
            animState: rp.animState,
          };
          remoteMap.set(rp.userId, entry);
        } else {
          entry.targetPos.set(rp.x, rp.y, rp.z);
          entry.targetRy = rp.ry;
          entry.animState = rp.animState;
        }
        const lerpPosAlpha = Math.min(1, dt * 8);
        const lerpRotAlpha = Math.min(1, dt * 10);
        entry.rig.root.position = Vector3.Lerp(
          entry.rig.root.position,
          entry.targetPos,
          lerpPosAlpha,
        );
        let diffRy = entry.targetRy - entry.rig.root.rotation.y;
        while (diffRy > Math.PI) diffRy -= Math.PI * 2;
        while (diffRy < -Math.PI) diffRy += Math.PI * 2;
        entry.rig.root.rotation.y += diffRy * lerpRotAlpha;
        animateAvatarRig(entry.rig, entry.animState, dt);
      }
      for (const [uid, entry] of remoteMap.entries()) {
        if (!activeRemoteIds.has(uid)) {
          entry.rig.root.dispose();
          remoteMap.delete(uid);
        }
      }

      // Local movement (Keyboard + 4-way Mobile D-Pad)
      let moveX = dpadVecRef.current.x;
      let moveZ = dpadVecRef.current.y;
      if (!isModalOpenRef.current) {
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ -= 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
      }

      const len = Math.hypot(moveX, moveZ);
      const isRunning = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprintRef.current;
      const baseSpeed = activeVehicle ? activeVehicle.speed : isRunning ? 12.8 : 7.8;

      let animState: 'idle' | 'walk' | 'run' | 'jump' = 'idle';

      if (len > 0.08 && !isModalOpenRef.current) {
        const nx = moveX / Math.max(1, len);
        const nz = moveZ / Math.max(1, len);

        const forward = camera.getTarget().subtract(camera.position);
        forward.y = 0;
        forward.normalize();
        const right = Vector3.Cross(Vector3.Up(), forward).normalize();

        const worldDir = forward.scale(nz).add(right.scale(nx));
        if (worldDir.lengthSquared() > 0.001) {
          worldDir.normalize();
          const speedScale = Math.min(1, len);
          myRig.root.position.addInPlace(worldDir.scale(baseSpeed * speedScale * dt));
          myRig.root.rotation.y = Math.atan2(worldDir.x, worldDir.z);
          if (activeVehicle) {
            animState = 'idle';
            for (const w of activeVehicle.wheels) {
              w.rotation.x += dt * activeVehicle.speed * 0.6;
            }
          } else {
            animState = isRunning ? 'run' : 'walk';
          }

          // Smoothly trail camera behind avatar when walking forward/turning,
          // while keeping camera steady when walking backward toward the screen
          const shouldFollowBehind =
            !isOrbiting &&
            (nz > 0.18 || (Math.abs(nx) > 0.25 && nz >= -0.15));
          if (shouldFollowBehind) {
            const behindAlpha = Math.atan2(
              -Math.cos(myRig.root.rotation.y),
              -Math.sin(myRig.root.rotation.y),
            );
            let diff = behindAlpha - camera.alpha;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const followRate = nz > 0.25 ? 2.1 : 1.25;
            camera.alpha += diff * Math.min(1, followRate * dt);
          }
        }
      }

      // Boundary clamp + walkable pier zone + solid platform wall push-out
      const shapeDistNow =
        world.islandShape === 'square'
          ? Math.max(Math.abs(myRig.root.position.x), Math.abs(myRig.root.position.z))
          : world.islandShape === 'diamond'
            ? Math.abs(myRig.root.position.x) + Math.abs(myRig.root.position.z)
            : Math.hypot(myRig.root.position.x, myRig.root.position.z);
      const maxR = world.islandRadius - 1.2;
      let onPier = false;
      if (!activeVehicle) {
        for (const pzZone of world.pierZones) {
          const dx = myRig.root.position.x - pzZone.originX;
          const dz = myRig.root.position.z - pzZone.originZ;
          const along = dx * pzZone.dirX + dz * pzZone.dirZ;
          const perp = dx * -pzZone.dirZ + dz * pzZone.dirX;
          if (along >= pzZone.minAlong && along <= pzZone.maxAlong + 1.4 && Math.abs(perp) <= pzZone.halfWidth + 1.1) {
            onPier = true;
            const clampedAlong = Math.min(pzZone.maxAlong, along);
            const clampedPerp =
              shapeDistNow > maxR - 0.6
                ? Math.max(-pzZone.halfWidth, Math.min(pzZone.halfWidth, perp))
                : perp;
            myRig.root.position.x = pzZone.originX + clampedAlong * pzZone.dirX + clampedPerp * -pzZone.dirZ;
            myRig.root.position.z = pzZone.originZ + clampedAlong * pzZone.dirZ + clampedPerp * pzZone.dirX;
            break;
          }
        }
      }
      const effectiveMaxR = !activeVehicle && myRig.root.position.y > 0.35 ? world.islandRadius + 1.5 : maxR;
      if (!onPier && shapeDistNow > effectiveMaxR) {
        if (world.islandShape === 'square') {
          myRig.root.position.x = Math.max(-effectiveMaxR, Math.min(effectiveMaxR, myRig.root.position.x));
          myRig.root.position.z = Math.max(-effectiveMaxR, Math.min(effectiveMaxR, myRig.root.position.z));
        } else {
          const scale = effectiveMaxR / shapeDistNow;
          myRig.root.position.x *= scale;
          myRig.root.position.z *= scale;
        }
      }
      resolveHorizontalObstacles();

      if (activeVehicle) {
        myRig.root.position.y = 0;
        activeVehicle.mesh.position.set(myRig.root.position.x, 0, myRig.root.position.z);
        activeVehicle.mesh.rotation.y = myRig.root.rotation.y;
      } else {
        const jumpPressed =
          !isModalOpenRef.current && (keys.has('Space') || touchJumpRef.current);
        touchJumpRef.current = false;

        if (jumpPressed && isGrounded) {
          vy = 8.6;
          isGrounded = false;
          peakY = myRig.root.position.y;
          playJumpSound(soundEnabledRef.current);
        }

        const currentSupportY = getGroundHeightAt(
          myRig.root.position.x,
          myRig.root.position.z,
          myRig.root.position.y + 0.58,
        );

        if (isGrounded) {
          if (currentSupportY > myRig.root.position.y + 0.01) {
            // Smoothly step up interior staircases
            myRig.root.position.y = currentSupportY;
            peakY = currentSupportY;
          } else if (myRig.root.position.y > currentSupportY + 0.08) {
            isGrounded = false;
            vy = 0;
            peakY = myRig.root.position.y;
          }
        }

        if (!isGrounded) {
          const prevY = myRig.root.position.y;
          vy -= 21 * dt;
          myRig.root.position.y += vy * dt;
          if (myRig.root.position.y > peakY) {
            peakY = myRig.root.position.y;
          }

          if (vy <= 0) {
            const landingY = getGroundHeightAt(
              myRig.root.position.x,
              myRig.root.position.z,
              prevY + 0.58,
            );
            if (myRig.root.position.y <= landingY) {
              const dropHeight = peakY - landingY;
              myRig.root.position.y = landingY;
              vy = 0;
              isGrounded = true;
              peakY = landingY;
              if (dropHeight >= 4.0) {
                onFallDamageRef.current(dropHeight);
              }
            } else {
              animState = 'jump';
            }
          } else {
            animState = 'jump';
          }
        }
      }

      if (activeVehicle) {
        applyVehiclePose(myRig, activeVehicle.vehicleType, dt, len > 0.08);
      } else {
        animateAvatarRig(myRig, animState, dt);
      }

      // Keep normal walking camera low at eye-level; tighten smoothly inside enterable buildings / houses / maze
      const [mzX, mzZ] = world.mazeCenter;
      const insideEnterableBuilding = world.enterableInteriors.some(
        (z) =>
          Math.abs(myRig.root.position.x - z.x) <= z.rx &&
          Math.abs(myRig.root.position.z - z.z) <= z.rz &&
          myRig.root.position.y < z.maxY,
      );
      const insideMaze =
        Math.abs(myRig.root.position.x - mzX) <= 7.4 &&
        Math.abs(myRig.root.position.z - mzZ) <= 7.4;

      camera.lowerRadiusLimit = activeVehicle ? 4.2 : 1.9;
      if (activeVehicle && camera.radius < 4.8) {
        camera.radius = 4.8;
      } else if (!activeVehicle && (insideEnterableBuilding || insideMaze) && camera.radius > 2.45) {
        camera.radius += (2.35 - camera.radius) * Math.min(1, 5.8 * dt);
      }
      const zoomOutFactor = Math.max(0, Math.min(1, (camera.radius - 5.5) / 10));
      camera.lowerBetaLimit = 1.24 - zoomOutFactor * 0.52;
      if (!isOrbiting && camera.radius <= 5.5 && camera.beta < 1.36) {
        camera.beta += (WALK_BETA - camera.beta) * Math.min(1, 2.5 * dt);
      }

      // Lock XZ target directly to player so forward & backward walking have the exact same zoom distance;
      // smooth only Y for comfortable jump/landing motion.
      const desiredY = myRig.root.position.y + (activeVehicle ? 1.55 : 1.28);
      const nextY = camera.target.y + (desiredY - camera.target.y) * Math.min(1, 12 * dt);
      camera.target.x = myRig.root.position.x;
      camera.target.y = nextY;
      camera.target.z = myRig.root.position.z;

      // Auto-collect Coins, Keys, Trash, and Maze Coins when player touches them
      for (const h of world.hotspots) {
        if (
          (h.kind === 'coin' || h.kind === 'key' || h.kind === 'trash' || h.kind === 'maze_coin') &&
          h.itemId &&
          !collectedPickups.has(h.itemId)
        ) {
          const horiz = Math.hypot(myRig.root.position.x - h.position.x, myRig.root.position.z - h.position.z);
          const vert = Math.abs(myRig.root.position.y + 0.9 - h.position.y);
          if (horiz <= h.radius && vert <= 1.85) {
            collectedPickups.add(h.itemId);
            if (h.mesh) h.mesh.setEnabled(false);
            if (h.kind === 'trash') {
              playTrashPickupSound(soundEnabledRef.current);
            } else if (h.kind === 'key') {
              playKeyPickupSound(soundEnabledRef.current);
            } else {
              playCoinSound(soundEnabledRef.current);
            }
            onPickupRef.current(h.kind, h.itemId, h.label, h.trashCategory);
          }
        }
      }

      // Clear auto-trigger dismissal once player walks outside the hotspot
      if (dismissedAutoId) {
        const prev = world.hotspots.find((h) => h.id === dismissedAutoId);
        if (prev) {
          const dist = Math.hypot(myRig.root.position.x - prev.position.x, myRig.root.position.z - prev.position.z);
          if (dist > prev.radius + 1.8) {
            dismissedAutoId = null;
          }
        } else {
          dismissedAutoId = null;
        }
      }

      let nearest: InteractiveHotspot | null = null;
      let nearestDist = Infinity;
      for (const h of world.hotspots) {
        if (h.kind === 'star' && collectedStars.has(h.id)) continue;
        if (h.kind === 'coin' || h.kind === 'key' || h.kind === 'trash' || h.kind === 'maze_coin') continue;
        if (h.kind === 'vehicle' && activeVehicle?.id === h.vehicleId) continue;

        const d = Math.hypot(
          myRig.root.position.x - h.position.x,
          myRig.root.position.z - h.position.z,
        );
        const vertDiff = Math.abs(myRig.root.position.y - h.position.y);
        if ((h.kind === 'tuan_guru' || h.position.y > 0.6) && vertDiff > 2.4) continue;
        if (d <= h.radius && d < nearestDist) {
          nearest = h;
          nearestDist = d;
        }
      }

      if ((nearest?.id ?? null) !== lastNearestId) {
        lastNearestId = nearest?.id ?? null;
        onHotspotChangeRef.current(nearest);
      }

      const skipSolvedAuto =
        nearest?.kind === 'lighthouse' && completedKindsRef.current.includes('lighthouse');
      if (nearest?.autoOpenOnEnter && !skipSolvedAuto && !isModalOpenRef.current && dismissedAutoId !== nearest.id) {
        dismissedAutoId = nearest.id;
        onInteractRef.current(nearest);
      }

      if (touchInteractRef.current) {
        touchInteractRef.current = false;
        if (nearest) {
          if (nearest.kind === 'vehicle' && nearest.vehicleId) {
            const foundVeh = world.vehicles.find((v) => v.id === nearest.vehicleId) || null;
            if (foundVeh) {
              activeVehicle = foundVeh;
              myRig.root.position.set(foundVeh.mesh.position.x, 0, foundVeh.mesh.position.z);
              myRig.root.rotation.y = foundVeh.mesh.rotation.y;
              applyVehiclePose(myRig, foundVeh.vehicleType, 0, false);
              vy = 0;
              isGrounded = true;
              onVehicleChangeRef.current({
                id: foundVeh.id,
                label: foundVeh.label,
                vehicleType: foundVeh.vehicleType,
              });
            }
          } else {
            if (nearest.kind === 'star' && nearest.mesh) {
              collectedStars.add(nearest.id);
              nearest.mesh.setEnabled(false);
            }
            onInteractRef.current(nearest);
          }
        }
      }

      const now = performance.now();
      if (now - lastEmitAt > 65) {
        lastEmitAt = now;
        onMoveEmitRef.current(
          myRig.root.position.x,
          myRig.root.position.y,
          myRig.root.position.z,
          myRig.root.rotation.y,
          animState,
        );
      }
      if (now - lastRadarAt > 140) {
        lastRadarAt = now;
        onRadarUpdateRef.current?.(world.getRadarSnapshot(myRig.root.position, myRig.root.rotation.y));
      }
    });

    onRadarUpdateRef.current?.(world.getRadarSnapshot(myRig.root.position, myRig.root.rotation.y));

    engine.runRenderLoop(() => {
      scene.render();
    });

    const handleResize = () => {
      engine.resize();
      window.setTimeout(() => engine.resize(), 180);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    document.addEventListener('fullscreenchange', handleResize);
    document.addEventListener('webkitfullscreenchange', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('fullscreenchange', handleResize);
      document.removeEventListener('webkitfullscreenchange', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      remoteMap.clear();
      worldRef.current = null;
      myRigRef.current = null;
      dismountFnRef.current = null;
      respawnFnRef.current = null;
      resetTrashFnRef.current = null;
      resetMazeFnRef.current = null;
      teleportFnRef.current = null;
      hornFnRef.current = null;
      onVehicleChangeRef.current(null);
      engineRef.current = null;
      scene.dispose();
      engine.dispose();
    };
  }, [islandSlug]);

  useEffect(() => {
    const engine = engineRef.current;
    if (engine) {
      engine.setHardwareScalingLevel(lowGraphics ? 1.5 : 1.0);
    }
  }, [lowGraphics]);

  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    if (!dpadOriginRef.current) return;
    const maxR = dpadRadiusRef.current;
    const rawDx = clientX - dpadOriginRef.current.x;
    const rawDy = clientY - dpadOriginRef.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, maxR);
    const angle = Math.atan2(rawDy, rawDx);

    const knobX = dist > 0 ? Math.cos(angle) * clampedDist : 0;
    const knobY = dist > 0 ? Math.sin(angle) * clampedDist : 0;
    setJoystickKnob({ x: knobX, y: knobY });

    const norm = clampedDist / maxR;
    const deadzone = 0.12;
    if (norm < deadzone || dist === 0) {
      dpadVecRef.current = { x: 0, y: 0 };
      return;
    }

    const scaled = (norm - deadzone) / (1 - deadzone);
    dpadVecRef.current = {
      x: (rawDx / dist) * scaled,
      y: (-rawDy / dist) * scaled,
    };
  };

  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on unsupported devices
    }
    dpadPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    dpadRadiusRef.current = Math.max(24, rect.width * 0.31);
    dpadOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setJoystickActive(true);
    updateJoystickFromPointer(e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== e.pointerId || !dpadOriginRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystickFromPointer(e.clientX, e.clientY);
  };

  const handleJoystickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== null && e.pointerId !== dpadPointerIdRef.current) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    dpadPointerIdRef.current = null;
    dpadOriginRef.current = null;
    dpadVecRef.current = { x: 0, y: 0 };
    setJoystickKnob({ x: 0, y: 0 });
    setJoystickActive(false);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-sky-200 select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={() => {
          if (showCameraHint) setShowCameraHint(false);
        }}
        className="w-full h-full block outline-none touch-none"
      />

      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/90 p-6 text-center text-white">
          <div className="max-w-md space-y-3 rounded-2xl border border-white/15 bg-slate-800 p-6">
            <h3 className="text-lg font-bold">Tampilan 3D Sedang Memulihkan</h3>
            <p className="text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {!isModalOpen && (
        <>
          {showCameraHint && (
            <div
              className="pointer-events-none fixed left-1/2 z-[34] -translate-x-1/2 whitespace-nowrap rounded-full border border-white/20 bg-slate-900/65 px-3 py-1 text-[11px] font-semibold text-white/95 shadow-lg backdrop-blur-md"
              style={
                isCompactLandscape
                  ? { top: 'max(3.5rem, calc(env(safe-area-inset-top, 0px) + 3.1rem))' }
                  : {
                      bottom: `max(${Math.round(viewportInset.bottom + 88)}px, calc(env(safe-area-inset-bottom, 0px) + 5rem))`,
                    }
              }
            >
              {islandSlug === 'english-island'
                ? 'Drag empty space to orbit camera'
                : 'Geser area kosong untuk putar kamera'}
            </div>
          )}

          {/* Single Circular Virtual Analog Joystick (Always Visible & Pinned Inside Visible Viewport) */}
          <div
            onPointerDown={handleJoystickDown}
            onPointerMove={handleJoystickMove}
            onPointerUp={handleJoystickEnd}
            onPointerCancel={handleJoystickEnd}
            onLostPointerCapture={handleJoystickEnd}
            className={`fixed z-[35] flex items-center justify-center rounded-full touch-none select-none border border-white/35 bg-slate-900/45 shadow-2xl backdrop-blur-md cursor-grab active:cursor-grabbing ${
              isCompactLandscape ? 'h-24 w-24' : 'h-28 w-28 sm:h-32 sm:w-32'
            }`}
            style={{
              bottom: isCompactLandscape
                ? `max(${viewportInset.bottom + 14}px, calc(env(safe-area-inset-bottom, 0px) + 0.85rem))`
                : `max(${viewportInset.bottom + 24}px, calc(env(safe-area-inset-bottom, 0px) + 1.4rem))`,
              left: isCompactLandscape
                ? `max(${viewportInset.left + 16}px, calc(env(safe-area-inset-left, 0px) + 1rem))`
                : `max(${viewportInset.left + 14}px, calc(env(safe-area-inset-left, 0px) + 0.85rem))`,
            }}
            aria-label={islandSlug === 'english-island' ? 'Analog Joystick' : 'Analog Arah Gerak'}
          >
            {/* Subtle inner guide ring */}
            <div className="pointer-events-none absolute inset-2.5 rounded-full border border-white/15 bg-slate-950/25" />

            {/* Subtle 4-way directional ticks */}
            <ArrowUp
              className={`pointer-events-none absolute top-1.5 h-3 w-3 transition-colors ${
                joystickKnob.y < -8 ? 'text-yellow-300' : 'text-white/50'
              }`}
            />
            <ArrowDown
              className={`pointer-events-none absolute bottom-1.5 h-3 w-3 transition-colors ${
                joystickKnob.y > 8 ? 'text-yellow-300' : 'text-white/50'
              }`}
            />
            <ArrowLeft
              className={`pointer-events-none absolute left-1.5 h-3 w-3 transition-colors ${
                joystickKnob.x < -8 ? 'text-yellow-300' : 'text-white/50'
              }`}
            />
            <ArrowRight
              className={`pointer-events-none absolute right-1.5 h-3 w-3 transition-colors ${
                joystickKnob.x > 8 ? 'text-yellow-300' : 'text-white/50'
              }`}
            />

            {/* Movable analog thumb knob */}
            <div
              className={`pointer-events-none flex items-center justify-center rounded-full border-2 ${
                isCompactLandscape ? 'h-10 w-10' : 'h-12 w-12 sm:h-13 sm:w-13'
              } ${
                joystickActive
                  ? 'transition-none border-yellow-100 bg-gradient-to-br from-yellow-300 to-amber-500 shadow-[0_0_18px_rgba(250,204,21,0.65)]'
                  : 'transition-transform duration-150 ease-out border-white/75 bg-gradient-to-br from-white/90 to-slate-200/80 shadow-lg'
              }`}
              style={{
                transform: `translate(${joystickKnob.x}px, ${joystickKnob.y}px) ${joystickActive ? 'scale(1.06)' : 'scale(1)'}`,
              }}
            >
              <div
                className={`h-3 w-3 rounded-full ${
                  joystickActive ? 'bg-slate-900/45' : 'bg-slate-700/35'
                }`}
              />
            </div>
          </div>

          {/* Right-side Collapsible Action Buttons: Aksi, Lari, Lompat (Always Pinned Inside Visible Viewport) */}
          <div
            className="fixed z-[35] flex flex-col items-end gap-2 touch-none select-none"
            style={{
              bottom: isCompactLandscape
                ? `max(${viewportInset.bottom + 14}px, calc(env(safe-area-inset-bottom, 0px) + 0.85rem))`
                : `max(${viewportInset.bottom + 24}px, calc(env(safe-area-inset-bottom, 0px) + 1.4rem))`,
              right: isCompactLandscape
                ? `max(${viewportInset.right + 16}px, calc(env(safe-area-inset-right, 0px) + 1rem))`
                : `max(${viewportInset.right + 14}px, calc(env(safe-area-inset-right, 0px) + 0.85rem))`,
            }}
          >
            {showActionButtons && (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    touchInteractRef.current = true;
                  }}
                  className={`flex flex-col items-center justify-center rounded-2xl bg-blue-600 font-extrabold text-white shadow-lg ring-2 ring-white/50 backdrop-blur-md active:scale-95 cursor-pointer ${
                    isCompactLandscape ? 'h-11 w-11 text-[9px]' : 'h-13 w-13 sm:h-14 sm:w-14 text-[10px] sm:text-[11px]'
                  }`}
                >
                  <Hand className="h-4 w-4" />
                  <span>{islandSlug === 'english-island' ? 'Use' : 'Aksi'}</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setTouchSprint((v) => !v)}
                  className={`flex flex-col items-center justify-center rounded-2xl font-extrabold shadow-lg ring-2 backdrop-blur-md active:scale-95 cursor-pointer ${
                    isCompactLandscape ? 'h-11 w-11 text-[9px]' : 'h-13 w-13 sm:h-14 sm:w-14 text-[10px] sm:text-[11px]'
                  } ${
                    touchSprint
                      ? 'bg-emerald-500 text-slate-950 ring-emerald-200'
                      : 'bg-slate-900/75 text-white ring-white/35'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                  <span>{islandSlug === 'english-island' ? 'Run' : 'Lari'}</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    touchJumpRef.current = true;
                  }}
                  className={`flex flex-col items-center justify-center rounded-2xl bg-yellow-400 font-extrabold text-slate-950 shadow-lg ring-2 ring-white/60 backdrop-blur-md active:scale-95 cursor-pointer ${
                    isCompactLandscape ? 'h-11 w-11 text-[9px]' : 'h-13 w-13 sm:h-14 sm:w-14 text-[10px] sm:text-[11px]'
                  }`}
                >
                  <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5" />
                  <span>{islandSlug === 'english-island' ? 'Jump' : 'Lompat'}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setShowActionButtons((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-slate-900/75 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg backdrop-blur-md hover:bg-slate-800 active:scale-95 cursor-pointer"
            >
              {showActionButtons ? (
                <>
                  <X className="h-3.5 w-3.5 text-yellow-300" />
                  <span>{islandSlug === 'english-island' ? 'Hide' : 'Tutup'}</span>
                </>
              ) : (
                <>
                  <Gamepad2 className="h-3.5 w-3.5 text-yellow-300" />
                  <span>{islandSlug === 'english-island' ? 'Actions' : 'Tombol Aksi'}</span>
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
