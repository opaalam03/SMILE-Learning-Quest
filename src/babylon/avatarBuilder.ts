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
import type { AvatarConfig } from '../types/game';

export interface AvatarRig {
  root: TransformNode;
  bodyGroup: TransformNode;
  leftArmPivot: TransformNode;
  rightArmPivot: TransformNode;
  leftLegPivot: TransformNode;
  rightLegPivot: TransformNode;
  headNode: TransformNode;
  namePlane: Mesh;
  emotePlane: Mesh;
  emoteTimer: number;
  walkPhase: number;
}

function hexToColor3(hex: string, fallback: string): Color3 {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
  return Color3.FromHexString(clean);
}

function makeMat(scene: Scene, name: string, color: Color3, specularPower = 24): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = color;
  mat.specularColor = new Color3(0.18, 0.18, 0.18);
  mat.specularPower = specularPower;
  return mat;
}

export function buildAvatarRig(
  scene: Scene,
  idPrefix: string,
  config: Partial<AvatarConfig> | null | undefined,
  labelText: string,
  shadowGenerator?: ShadowGenerator | null,
): AvatarRig {
  const cfg: AvatarConfig = {
    gender: config?.gender === 'female' ? 'female' : 'male',
    hairStyle:
      config?.hairStyle === 'spiky' ||
      config?.hairStyle === 'bob' ||
      config?.hairStyle === 'ponytail' ||
      config?.hairStyle === 'long' ||
      config?.hairStyle === 'bald'
        ? config.hairStyle
        : 'short',
    hairColor: config?.hairColor || '#1E293B',
    shirtColor: config?.shirtColor || '#2563EB',
    pantsColor: config?.pantsColor || '#1E3A8A',
    shoeColor: config?.shoeColor || '#FFFFFF',
    skinColor: config?.skinColor || '#F3C6A5',
    accessory: config?.accessory || 'backpack',
    characterName: config?.characterName || labelText,
  };

  const root = new TransformNode(`${idPrefix}_root`, scene);
  const bodyGroup = new TransformNode(`${idPrefix}_bodyGroup`, scene);
  bodyGroup.parent = root;

  const skinMat = makeMat(scene, `${idPrefix}_skin`, hexToColor3(cfg.skinColor, '#F3C6A5'));
  const shirtMat = makeMat(scene, `${idPrefix}_shirt`, hexToColor3(cfg.shirtColor, '#2563EB'));
  const pantsMat = makeMat(scene, `${idPrefix}_pants`, hexToColor3(cfg.pantsColor, '#1E3A8A'));
  const hairMat = makeMat(scene, `${idPrefix}_hair`, hexToColor3(cfg.hairColor, '#1E293B'));
  const shoeMat = makeMat(scene, `${idPrefix}_shoe`, hexToColor3(cfg.shoeColor || '#FFFFFF', '#FFFFFF'));
  const darkMat = makeMat(scene, `${idPrefix}_dark`, Color3.FromHexString('#0F172A'));
  const goldMat = makeMat(scene, `${idPrefix}_gold`, Color3.FromHexString('#FACC15'));

  const addShadow = (m: Mesh) => {
    if (shadowGenerator) {
      shadowGenerator.addShadowCaster(m, true);
    }
  };

  // Legs
  const leftLegPivot = new TransformNode(`${idPrefix}_lLegPivot`, scene);
  leftLegPivot.position = new Vector3(-0.14, 0.72, 0);
  leftLegPivot.parent = bodyGroup;

  const leftLeg = MeshBuilder.CreateBox(
    `${idPrefix}_lLeg`,
    { width: 0.22, height: 0.62, depth: 0.22 },
    scene,
  );
  leftLeg.position.y = -0.31;
  leftLeg.material = pantsMat;
  leftLeg.parent = leftLegPivot;
  addShadow(leftLeg);

  const leftShoe = MeshBuilder.CreateBox(
    `${idPrefix}_lShoe`,
    { width: 0.24, height: 0.14, depth: 0.3 },
    scene,
  );
  leftShoe.position = new Vector3(0, -0.64, 0.04);
  leftShoe.material = shoeMat;
  leftShoe.parent = leftLegPivot;

  const rightLegPivot = new TransformNode(`${idPrefix}_rLegPivot`, scene);
  rightLegPivot.position = new Vector3(0.14, 0.72, 0);
  rightLegPivot.parent = bodyGroup;

  const rightLeg = MeshBuilder.CreateBox(
    `${idPrefix}_rLeg`,
    { width: 0.22, height: 0.62, depth: 0.22 },
    scene,
  );
  rightLeg.position.y = -0.31;
  rightLeg.material = pantsMat;
  rightLeg.parent = rightLegPivot;
  addShadow(rightLeg);

  const rightShoe = MeshBuilder.CreateBox(
    `${idPrefix}_rShoe`,
    { width: 0.24, height: 0.14, depth: 0.3 },
    scene,
  );
  rightShoe.position = new Vector3(0, -0.64, 0.04);
  rightShoe.material = shoeMat;
  rightShoe.parent = rightLegPivot;

  // Torso
  const torso = MeshBuilder.CreateBox(
    `${idPrefix}_torso`,
    {
      width: cfg.gender === 'female' ? 0.56 : 0.62,
      height: 0.72,
      depth: 0.34,
    },
    scene,
  );
  torso.position.y = 1.08;
  torso.material = shirtMat;
  torso.parent = bodyGroup;
  addShadow(torso);

  // School emblem stripe on chest
  const stripe = MeshBuilder.CreateBox(
    `${idPrefix}_stripe`,
    { width: 0.16, height: 0.16, depth: 0.02 },
    scene,
  );
  stripe.position = new Vector3(0.14, 1.2, 0.18);
  stripe.material = goldMat;
  stripe.parent = bodyGroup;

  // Skirt option for female avatar
  if (cfg.gender === 'female') {
    const skirt = MeshBuilder.CreateCylinder(
      `${idPrefix}_skirt`,
      { diameterTop: 0.54, diameterBottom: 0.7, height: 0.28, tessellation: 8 },
      scene,
    );
    skirt.position.y = 0.66;
    skirt.material = pantsMat;
    skirt.parent = bodyGroup;
    addShadow(skirt);
  }

  // Arms
  const leftArmPivot = new TransformNode(`${idPrefix}_lArmPivot`, scene);
  leftArmPivot.position = new Vector3(cfg.gender === 'female' ? -0.39 : -0.42, 1.36, 0);
  leftArmPivot.parent = bodyGroup;

  const leftArm = MeshBuilder.CreateBox(
    `${idPrefix}_lArm`,
    { width: 0.18, height: 0.58, depth: 0.18 },
    scene,
  );
  leftArm.position.y = -0.24;
  leftArm.material = shirtMat;
  leftArm.parent = leftArmPivot;
  addShadow(leftArm);

  const leftHand = MeshBuilder.CreateBox(
    `${idPrefix}_lHand`,
    { width: 0.16, height: 0.14, depth: 0.16 },
    scene,
  );
  leftHand.position.y = -0.56;
  leftHand.material = skinMat;
  leftHand.parent = leftArmPivot;

  const rightArmPivot = new TransformNode(`${idPrefix}_rArmPivot`, scene);
  rightArmPivot.position = new Vector3(cfg.gender === 'female' ? 0.39 : 0.42, 1.36, 0);
  rightArmPivot.parent = bodyGroup;

  const rightArm = MeshBuilder.CreateBox(
    `${idPrefix}_rArm`,
    { width: 0.18, height: 0.58, depth: 0.18 },
    scene,
  );
  rightArm.position.y = -0.24;
  rightArm.material = shirtMat;
  rightArm.parent = rightArmPivot;
  addShadow(rightArm);

  const rightHand = MeshBuilder.CreateBox(
    `${idPrefix}_rHand`,
    { width: 0.16, height: 0.14, depth: 0.16 },
    scene,
  );
  rightHand.position.y = -0.56;
  rightHand.material = skinMat;
  rightHand.parent = rightArmPivot;

  // Head
  const headNode = new TransformNode(`${idPrefix}_headNode`, scene);
  headNode.position = new Vector3(0, 1.72, 0);
  headNode.parent = bodyGroup;

  const head = MeshBuilder.CreateBox(
    `${idPrefix}_head`,
    { width: 0.54, height: 0.52, depth: 0.5 },
    scene,
  );
  head.material = skinMat;
  head.parent = headNode;
  addShadow(head);

  // Expressive Eyes & Smile
  const eyeL = MeshBuilder.CreateBox(`${idPrefix}_eyeL`, { width: 0.08, height: 0.1, depth: 0.04 }, scene);
  eyeL.position = new Vector3(-0.12, 0.03, 0.25);
  eyeL.material = darkMat;
  eyeL.parent = headNode;

  const eyeR = MeshBuilder.CreateBox(`${idPrefix}_eyeR`, { width: 0.08, height: 0.1, depth: 0.04 }, scene);
  eyeR.position = new Vector3(0.12, 0.03, 0.25);
  eyeR.material = darkMat;
  eyeR.parent = headNode;

  const smile = MeshBuilder.CreateBox(`${idPrefix}_smile`, { width: 0.16, height: 0.04, depth: 0.04 }, scene);
  smile.position = new Vector3(0, -0.12, 0.25);
  smile.material = darkMat;
  smile.parent = headNode;

  // Hair styles (skip entirely if bald / botak)
  if (cfg.hairStyle !== 'bald') {
    const hairCap = MeshBuilder.CreateBox(
      `${idPrefix}_hairCap`,
      { width: 0.58, height: 0.18, depth: 0.54 },
      scene,
    );
    hairCap.position = new Vector3(0, 0.24, -0.01);
    hairCap.material = hairMat;
    hairCap.parent = headNode;

    const hairBack = MeshBuilder.CreateBox(
      `${idPrefix}_hairBack`,
      {
        width: cfg.hairStyle === 'long' ? 0.58 : 0.56,
        height: cfg.hairStyle === 'long' ? 0.78 : 0.42,
        depth: cfg.hairStyle === 'long' ? 0.16 : 0.14,
      },
      scene,
    );
    hairBack.position = new Vector3(0, cfg.hairStyle === 'long' ? -0.16 : 0.04, -0.23);
    hairBack.material = hairMat;
    hairBack.parent = headNode;

    if (cfg.hairStyle === 'spiky') {
      for (let i = -1; i <= 1; i++) {
        const spike = MeshBuilder.CreateCylinder(
          `${idPrefix}_spike_${i}`,
          { diameterTop: 0, diameterBottom: 0.18, height: 0.24, tessellation: 4 },
          scene,
        );
        spike.position = new Vector3(i * 0.16, 0.4, 0.05);
        spike.material = hairMat;
        spike.parent = headNode;
      }
    } else if (cfg.hairStyle === 'bob') {
      const sideL = MeshBuilder.CreateBox(`${idPrefix}_bobL`, { width: 0.1, height: 0.42, depth: 0.44 }, scene);
      sideL.position = new Vector3(-0.27, -0.02, -0.02);
      sideL.material = hairMat;
      sideL.parent = headNode;

      const sideR = MeshBuilder.CreateBox(`${idPrefix}_bobR`, { width: 0.1, height: 0.42, depth: 0.44 }, scene);
      sideR.position = new Vector3(0.27, -0.02, -0.02);
      sideR.material = hairMat;
      sideR.parent = headNode;
    } else if (cfg.hairStyle === 'ponytail') {
      const tail = MeshBuilder.CreateBox(`${idPrefix}_tail`, { width: 0.22, height: 0.48, depth: 0.2 }, scene);
      tail.position = new Vector3(0, -0.08, -0.34);
      tail.rotation.x = 0.25;
      tail.material = hairMat;
      tail.parent = headNode;
    } else if (cfg.hairStyle === 'long') {
      // Rambut gondrong: helai rambut panjang menjuntai ke bahu kiri & kanan
      const longSideL = MeshBuilder.CreateBox(`${idPrefix}_longL`, { width: 0.11, height: 0.66, depth: 0.26 }, scene);
      longSideL.position = new Vector3(-0.28, -0.14, -0.08);
      longSideL.material = hairMat;
      longSideL.parent = headNode;

      const longSideR = MeshBuilder.CreateBox(`${idPrefix}_longR`, { width: 0.11, height: 0.66, depth: 0.26 }, scene);
      longSideR.position = new Vector3(0.28, -0.14, -0.08);
      longSideR.material = hairMat;
      longSideR.parent = headNode;
    }
  }

  // Accessories
  if (cfg.accessory === 'backpack') {
    const pack = MeshBuilder.CreateBox(
      `${idPrefix}_backpack`,
      { width: 0.44, height: 0.54, depth: 0.22 },
      scene,
    );
    pack.position = new Vector3(0, 1.1, -0.26);
    pack.material = goldMat;
    pack.parent = bodyGroup;
    addShadow(pack);
  } else if (cfg.accessory === 'glasses') {
    const frameL = MeshBuilder.CreateBox(`${idPrefix}_glL`, { width: 0.18, height: 0.14, depth: 0.05 }, scene);
    frameL.position = new Vector3(-0.13, 0.03, 0.26);
    frameL.material = darkMat;
    frameL.parent = headNode;

    const frameR = MeshBuilder.CreateBox(`${idPrefix}_glR`, { width: 0.18, height: 0.14, depth: 0.05 }, scene);
    frameR.position = new Vector3(0.13, 0.03, 0.26);
    frameR.material = darkMat;
    frameR.parent = headNode;

    const bridge = MeshBuilder.CreateBox(`${idPrefix}_glBridge`, { width: 0.1, height: 0.035, depth: 0.04 }, scene);
    bridge.position = new Vector3(0, 0.04, 0.26);
    bridge.material = darkMat;
    bridge.parent = headNode;

    // Penahan kacamata di samping kepala hingga bagian belakang telinga
    const templeL = MeshBuilder.CreateBox(`${idPrefix}_glTempleL`, { width: 0.035, height: 0.035, depth: 0.42 }, scene);
    templeL.position = new Vector3(-0.285, 0.04, 0.06);
    templeL.material = darkMat;
    templeL.parent = headNode;

    const templeR = MeshBuilder.CreateBox(`${idPrefix}_glTempleR`, { width: 0.035, height: 0.035, depth: 0.42 }, scene);
    templeR.position = new Vector3(0.285, 0.04, 0.06);
    templeR.material = darkMat;
    templeR.parent = headNode;

    const earHookL = MeshBuilder.CreateBox(`${idPrefix}_glEarL`, { width: 0.035, height: 0.11, depth: 0.045 }, scene);
    earHookL.position = new Vector3(-0.285, -0.015, -0.14);
    earHookL.material = darkMat;
    earHookL.parent = headNode;

    const earHookR = MeshBuilder.CreateBox(`${idPrefix}_glEarR`, { width: 0.035, height: 0.11, depth: 0.045 }, scene);
    earHookR.position = new Vector3(0.285, -0.015, -0.14);
    earHookR.material = darkMat;
    earHookR.parent = headNode;
  } else if (cfg.accessory === 'explorer_hat') {
    const brim = MeshBuilder.CreateCylinder(
      `${idPrefix}_hatBrim`,
      { diameter: 0.88, height: 0.06, tessellation: 12 },
      scene,
    );
    brim.position = new Vector3(0, 0.34, 0);
    brim.material = goldMat;
    brim.parent = headNode;

    const crown = MeshBuilder.CreateCylinder(
      `${idPrefix}_hatCrown`,
      { diameterTop: 0.42, diameterBottom: 0.54, height: 0.24, tessellation: 10 },
      scene,
    );
    crown.position = new Vector3(0, 0.46, 0);
    crown.material = makeMat(scene, `${idPrefix}_hatBand`, Color3.FromHexString('#1D4ED8'));
    crown.parent = headNode;
  } else if (cfg.accessory === 'headphones') {
    const band = MeshBuilder.CreateTorus(
      `${idPrefix}_hpBand`,
      { diameter: 0.62, thickness: 0.07, tessellation: 16 },
      scene,
    );
    band.position = new Vector3(0, 0.2, 0);
    band.rotation.z = Math.PI / 2;
    band.rotation.y = Math.PI / 2;
    band.material = makeMat(scene, `${idPrefix}_hpMat`, Color3.FromHexString('#2563EB'));
    band.parent = headNode;

    const cupL = MeshBuilder.CreateCylinder(`${idPrefix}_hpL`, { diameter: 0.2, height: 0.08, tessellation: 12 }, scene);
    cupL.rotation.z = Math.PI / 2;
    cupL.position = new Vector3(-0.3, 0.04, 0);
    cupL.material = goldMat;
    cupL.parent = headNode;

    const cupR = MeshBuilder.CreateCylinder(`${idPrefix}_hpR`, { diameter: 0.2, height: 0.08, tessellation: 12 }, scene);
    cupR.rotation.z = Math.PI / 2;
    cupR.position = new Vector3(0.3, 0.04, 0);
    cupR.material = goldMat;
    cupR.parent = headNode;
  }

  // Nameplate above head
  const namePlane = MeshBuilder.CreatePlane(`${idPrefix}_namePlane`, { width: 2.2, height: 0.55 }, scene);
  namePlane.position = new Vector3(0, 2.48, 0);
  namePlane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  namePlane.parent = root;

  const nameTex = new DynamicTexture(`${idPrefix}_nameTex`, { width: 512, height: 128 }, scene, true);
  nameTex.hasAlpha = true;
  const ctx = nameTex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(40, 24, 432, 76, 20);
  ctx.fill();
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText.slice(0, 22), 256, 63);
  nameTex.update();

  const nameMat = new StandardMaterial(`${idPrefix}_nameMat`, scene);
  nameMat.diffuseTexture = nameTex;
  nameMat.emissiveColor = Color3.White();
  nameMat.disableLighting = true;
  nameMat.useAlphaFromDiffuseTexture = true;
  namePlane.material = nameMat;

  // Emote speech bubble above nameplate (hidden until triggered)
  const emotePlane = MeshBuilder.CreatePlane(`${idPrefix}_emotePlane`, { width: 2.4, height: 0.65 }, scene);
  emotePlane.position = new Vector3(0, 3.12, 0);
  emotePlane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  emotePlane.isVisible = false;
  emotePlane.parent = root;

  const emoteTex = new DynamicTexture(`${idPrefix}_emoteTex`, { width: 512, height: 140 }, scene, true);
  emoteTex.hasAlpha = true;
  const emoteMat = new StandardMaterial(`${idPrefix}_emoteMat`, scene);
  emoteMat.diffuseTexture = emoteTex;
  emoteMat.emissiveColor = Color3.White();
  emoteMat.disableLighting = true;
  emoteMat.useAlphaFromDiffuseTexture = true;
  emotePlane.material = emoteMat;

  return {
    root,
    bodyGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    headNode,
    namePlane,
    emotePlane,
    emoteTimer: 0,
    walkPhase: 0,
  };
}

export function showAvatarEmote(rig: AvatarRig, text: string) {
  const mat = rig.emotePlane.material as StandardMaterial | null;
  const tex = mat?.diffuseTexture as DynamicTexture | null;
  if (!tex) return;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 512, 140);
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.roundRect(30, 16, 452, 92, 26);
  ctx.fill();
  ctx.strokeStyle = '#1D4ED8';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 22), 256, 63);
  tex.update();
  rig.emotePlane.isVisible = true;
  rig.emoteTimer = 3.5;
}

export function animateAvatarRig(
  rig: AvatarRig,
  animState: 'idle' | 'walk' | 'run' | 'jump',
  dt: number,
) {
  if (rig.emoteTimer > 0) {
    rig.emoteTimer -= dt;
    if (rig.emoteTimer <= 0) {
      rig.emotePlane.isVisible = false;
    }
  }

  if (animState === 'walk' || animState === 'run') {
    const speed = animState === 'run' ? 14 : 9;
    const amp = animState === 'run' ? 0.78 : 0.52;
    rig.walkPhase += dt * speed;
    const swing = Math.sin(rig.walkPhase) * amp;
    rig.leftLegPivot.rotation.x = swing;
    rig.rightLegPivot.rotation.x = -swing;
    rig.leftArmPivot.rotation.x = -swing * 0.85;
    rig.rightArmPivot.rotation.x = swing * 0.85;
    rig.bodyGroup.position.y = Math.abs(Math.cos(rig.walkPhase)) * 0.06;
  } else if (animState === 'jump') {
    rig.leftLegPivot.rotation.x = -0.35;
    rig.rightLegPivot.rotation.x = 0.35;
    rig.leftArmPivot.rotation.x = -0.95;
    rig.rightArmPivot.rotation.x = -0.95;
    rig.bodyGroup.position.y = 0;
  } else {
    rig.walkPhase += dt * 2.2;
    const breathe = Math.sin(rig.walkPhase) * 0.03;
    rig.leftLegPivot.rotation.x *= 0.82;
    rig.rightLegPivot.rotation.x *= 0.82;
    rig.leftArmPivot.rotation.x = breathe;
    rig.rightArmPivot.rotation.x = -breathe;
    rig.bodyGroup.position.y = breathe * 0.4;
  }
}

export function resetAvatarPose(rig: AvatarRig) {
  rig.bodyGroup.position.set(0, 0, 0);
  rig.bodyGroup.rotation.set(0, 0, 0);
  rig.headNode.rotation.set(0, 0, 0);
  rig.leftLegPivot.position.set(-0.14, 0.72, 0);
  rig.rightLegPivot.position.set(0.14, 0.72, 0);
  rig.leftLegPivot.rotation.set(0, 0, 0);
  rig.rightLegPivot.rotation.set(0, 0, 0);
  rig.leftArmPivot.rotation.set(0, 0, 0);
  rig.rightArmPivot.rotation.set(0, 0, 0);
}

export function applyVehiclePose(
  rig: AvatarRig,
  vehicleType: 'bicycle' | 'scooter' | 'motorcycle' | 'car',
  dt: number,
  isMoving: boolean,
) {
  if (rig.emoteTimer > 0) {
    rig.emoteTimer -= dt;
    if (rig.emoteTimer <= 0) {
      rig.emotePlane.isVisible = false;
    }
  }

  if (vehicleType === 'motorcycle') {
    // Duduk di atas jok motor, badan agak condong ke depan, kaki mengapit tangki, tangan memegang stang
    rig.bodyGroup.position.set(0, 0.08, -0.24);
    rig.bodyGroup.rotation.set(0.24, 0, 0);
    rig.headNode.rotation.set(-0.2, 0, 0);
    rig.leftLegPivot.position.set(-0.23, 0.72, 0.02);
    rig.rightLegPivot.position.set(0.23, 0.72, 0.02);
    rig.leftLegPivot.rotation.set(-1.14, 0, -0.14);
    rig.rightLegPivot.rotation.set(-1.14, 0, 0.14);
    rig.leftArmPivot.rotation.set(-1.28, 0, 0.08);
    rig.rightArmPivot.rotation.set(-1.28, 0, -0.08);
    return;
  }

  if (vehicleType === 'scooter') {
    // Berdiri mantap di dek skuter dengan kaki sedikit menekuk dan tangan memegang stang
    const bob = isMoving ? Math.sin(rig.walkPhase * 1.4) * 0.015 : 0;
    rig.walkPhase += dt * 5;
    rig.bodyGroup.position.set(0, 0.35 + bob, -0.08);
    rig.bodyGroup.rotation.set(0.1, 0, 0);
    rig.headNode.rotation.set(-0.08, 0, 0);
    rig.leftLegPivot.position.set(-0.13, 0.72, 0.06);
    rig.rightLegPivot.position.set(0.13, 0.72, -0.08);
    rig.leftLegPivot.rotation.set(-0.2, 0, 0);
    rig.rightLegPivot.rotation.set(0.18, 0, 0);
    rig.leftArmPivot.rotation.set(-1.08, 0, 0.05);
    rig.rightArmPivot.rotation.set(-1.08, 0, -0.05);
    return;
  }

  if (vehicleType === 'bicycle') {
    // Duduk di sadel sepeda sambil mengayuh pedal dan memegang stang
    if (isMoving) {
      rig.walkPhase += dt * 10;
    }
    const pedal = isMoving ? Math.sin(rig.walkPhase) * 0.32 : 0.15;
    rig.bodyGroup.position.set(0, 0.18, -0.2);
    rig.bodyGroup.rotation.set(0.24, 0, 0);
    rig.headNode.rotation.set(-0.18, 0, 0);
    rig.leftLegPivot.position.set(-0.2, 0.72, 0);
    rig.rightLegPivot.position.set(0.2, 0.72, 0);
    rig.leftLegPivot.rotation.set(-0.92 + pedal, 0, 0);
    rig.rightLegPivot.rotation.set(-0.92 - pedal, 0, 0);
    rig.leftArmPivot.rotation.set(-1.18, 0, 0.06);
    rig.rightArmPivot.rotation.set(-1.18, 0, -0.06);
    return;
  }

  // Duduk di dalam kabin mobil memegang setir
  rig.bodyGroup.position.set(0, -0.5, -0.14);
  rig.bodyGroup.rotation.set(0.06, 0, 0);
  rig.headNode.rotation.set(-0.04, 0, 0);
  rig.leftLegPivot.position.set(-0.15, 0.72, 0);
  rig.rightLegPivot.position.set(0.15, 0.72, 0);
  rig.leftLegPivot.rotation.set(-1.38, 0, 0);
  rig.rightLegPivot.rotation.set(-1.38, 0, 0);
  rig.leftArmPivot.rotation.set(-1.18, 0, 0.12);
  rig.rightArmPivot.rotation.set(-1.18, 0, -0.12);
}

