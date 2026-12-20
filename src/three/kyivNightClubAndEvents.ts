import * as THREE from 'three';
import { isLikelyMobileDevice } from '../types/scene';
import { markDynamic } from './sceneOptimizer';

export interface NightClubAndEventsController {
  isNearNightClub: (pos: THREE.Vector3) => boolean;
  isNearClubBar: (pos: THREE.Vector3) => boolean;
  isNearStreetMusician: (pos: THREE.Vector3) => boolean;
  launchFireworkSalvo: (originX?: number, originZ?: number) => void;
  update: (
    dt: number,
    elapsed: number,
    tod: 'morning' | 'day' | 'dusk' | 'night',
    clubBeatActive: boolean,
    nearClubLight?: boolean,
  ) => {
    fireworkActive: boolean;
    auroraBoost: number;
    activeEventLabel: string | null;
    newBurstThisFrame: boolean;
  };
  dispose: () => void;
}

const NIGHT_CLUB_POS = new THREE.Vector3(77.0, 0, 44.0);
// Club is rotated +Math.PI/2 around Y so local (-9.2, 0, 1.0) maps to (+1.0, 0, +9.2)
const CLUB_BAR_WORLD = new THREE.Vector3(77.0 + 1.0, 0, 44.0 + 9.2);

const MUSICIAN_SPOTS = [
  { x: 18.2, y: 0, z: 6.4, yaw: -Math.PI * 0.45, color: 0xb91c1c, hat: 0x1e293b }, // Poshtova Plaza
  { x: -10.5, y: 18, z: -196.0, yaw: Math.PI * 0.15, color: 0x0f766e, hat: 0xf59e0b }, // Maidan / Khreshchatyk
  { x: -24.5, y: 0.05, z: 63.0, yaw: Math.PI * 0.4, color: 0x6d28d9, hat: 0xfef3c7 }, // Andriivskyi entrance
];

function makeNeonSignTexture(title: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#090717';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 24;
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText(title, 256, 86);
  ctx.font = '600 24px sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(subtitle, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildNightClubAndLivingEvents(
  scene: THREE.Scene,
): NightClubAndEventsController {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'NightClubAndLivingEvents';

  // =========================================================================
  // 1. GRAND NIGHT CLUB «ПОДІЛ BEAT» (26 x 24 x 8.4m walk-in megaclub!)
  // =========================================================================
  // 1) Wide Illuminated Approach Boardwalk under the metro viaduct (x: 33.0..58.5, z: 50.0..58.0, top y = 0.0)
  const pierDeckMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e2436, roughness: 0.72, metalness: 0.2 }),
  );
  const pierEdgeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 }),
  );
  const walkBridge = new THREE.Mesh(track(new THREE.BoxGeometry(25.5, 0.48, 8.0)), pierDeckMat);
  walkBridge.position.set(45.75, -0.24, 54.0);
  walkBridge.receiveShadow = true;
  root.add(walkBridge);
  const walkRailN = new THREE.Mesh(track(new THREE.BoxGeometry(25.0, 0.95, 0.18)), pierEdgeMat);
  walkRailN.position.set(45.5, 0.48, 50.12);
  const walkRailS = new THREE.Mesh(track(new THREE.BoxGeometry(25.0, 0.95, 0.18)), pierEdgeMat);
  walkRailS.position.set(45.5, 0.48, 57.88);
  const walkNeonN = new THREE.Mesh(track(new THREE.BoxGeometry(24.8, 0.1, 0.1)), track(new THREE.MeshBasicMaterial({ color: 0x22e8ff })));
  walkNeonN.position.set(45.5, 0.96, 50.12);
  const walkNeonS = new THREE.Mesh(track(new THREE.BoxGeometry(24.8, 0.1, 0.1)), track(new THREE.MeshBasicMaterial({ color: 0xff3ea5 })));
  walkNeonS.position.set(45.5, 0.96, 57.88);
  root.add(walkRailN, walkRailS, walkNeonN, walkNeonS);

  // 2) Main Waterfront Club Pier Island EAST of the metro viaduct (x: 58.0..94.0, z: 26.0..62.0, top y = 0.0)
  const pierSlab = new THREE.Mesh(track(new THREE.BoxGeometry(36.0, 0.52, 36.0)), pierDeckMat);
  pierSlab.position.set(76.0, -0.26, 44.0);
  pierSlab.receiveShadow = true;
  root.add(pierSlab);

  const pilingGeo = track(new THREE.CylinderGeometry(0.45, 0.52, 2.8, 10));
  for (const px of [59.2, 68.0, 76.0, 84.0, 92.8]) {
    for (const pz of [27.2, 60.8]) {
      const piling = new THREE.Mesh(pilingGeo, pierEdgeMat);
      piling.position.set(px, -1.65, pz);
      root.add(piling);
    }
  }
  // Perimeter rails (West edge z:50..58 stays open for the boardwalk!)
  const railN = new THREE.Mesh(track(new THREE.BoxGeometry(35.8, 1.05, 0.2)), pierEdgeMat);
  railN.position.set(76.0, 0.52, 26.15);
  const railS = new THREE.Mesh(track(new THREE.BoxGeometry(35.8, 1.05, 0.2)), pierEdgeMat);
  railS.position.set(76.0, 0.52, 61.85);
  const railE = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 1.05, 35.8)), pierEdgeMat);
  railE.position.set(93.85, 0.52, 44.0);
  const railWN = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 1.05, 24.0)), pierEdgeMat);
  railWN.position.set(58.15, 0.52, 38.0);
  const railWS = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 1.05, 4.0)), pierEdgeMat);
  railWS.position.set(58.15, 0.52, 60.0);
  root.add(railN, railS, railE, railWN, railWS);

  const club = new THREE.Group();
  club.position.copy(NIGHT_CLUB_POS);
  club.rotation.y = Math.PI * 0.5; // Wide entrance (-Z local) faces West (-X world) toward Naberezhna!

  const darkWallMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f1021, roughness: 0.48, metalness: 0.35 }),
  );
  const metalTrimMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2a2f4a, roughness: 0.25, metalness: 0.8 }),
  );
  const snowMat = track(
    new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.9, metalness: 0.0 }),
  );
  const skinMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 }),
  );
  const neonPinkMat = track(new THREE.MeshBasicMaterial({ color: 0xff3ea5 }));
  const neonCyanMat = track(new THREE.MeshBasicMaterial({ color: 0x22e8ff }));
  const neonAmberMat = track(new THREE.MeshBasicMaterial({ color: 0xffb703 }));
  const neonPurpleMat = track(new THREE.MeshBasicMaterial({ color: 0xa855f7 }));

  // Wide marble-dark foundation plinth flush with pier deck (26 x 24m)
  const base = new THREE.Mesh(track(new THREE.BoxGeometry(26.4, 0.16, 24.4)), metalTrimMat);
  base.position.set(0, -0.02, 0);
  base.receiveShadow = true;
  club.add(base);

  // Back wall, side walls, high ceiling roof (wide open entrance facing -Z)
  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(25.8, 8.2, 0.55)), darkWallMat);
  backWall.position.set(0, 4.2, 11.7);
  backWall.castShadow = true;
  const leftWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 8.2, 23.8)), darkWallMat);
  leftWall.position.set(-12.6, 4.2, 0);
  const rightWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 8.2, 23.8)), darkWallMat);
  rightWall.position.set(12.6, 4.2, 0);
  const frontL = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 8.2, 0.55)), darkWallMat);
  frontL.position.set(-9.4, 4.2, -11.7);
  const frontR = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 8.2, 0.55)), darkWallMat);
  frontR.position.set(9.4, 4.2, -11.7);
  const frontTop = new THREE.Mesh(track(new THREE.BoxGeometry(12.8, 2.4, 0.55)), darkWallMat);
  frontTop.position.set(0, 7.1, -11.7);
  const roof = new THREE.Mesh(track(new THREE.BoxGeometry(26.8, 0.72, 24.8)), darkWallMat);
  roof.position.set(0, 8.5, 0);
  roof.castShadow = true;
  const roofSnow = new THREE.Mesh(track(new THREE.BoxGeometry(26.4, 0.24, 24.4)), snowMat);
  roofSnow.position.set(0, 8.96, 0);
  club.add(backWall, leftWall, rightWall, frontL, frontR, frontTop, roof, roofSnow);

  // Neon exterior trim strips
  const rimFront = new THREE.Mesh(track(new THREE.BoxGeometry(26.9, 0.2, 0.22)), neonPinkMat);
  rimFront.position.set(0, 8.2, -12.42);
  const rimLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.2, 24.9)), neonCyanMat);
  rimLeft.position.set(-13.42, 8.2, 0);
  const rimRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.2, 24.9)), neonCyanMat);
  rimRight.position.set(13.42, 8.2, 0);
  const archNeonL = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 5.9, 0.18)), neonCyanMat);
  archNeonL.position.set(-5.95, 3.05, -11.95);
  const archNeonR = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 5.9, 0.18)), neonPinkMat);
  archNeonR.position.set(5.95, 3.05, -11.95);
  club.add(rimFront, rimLeft, rimRight, archNeonL, archNeonR);

  // Giant Illuminated Facade Sign «PODIL BEAT»
  const clubSignTex = track(makeNeonSignTexture('PODIL BEAT', 'MEGACLUB · DJ · BAR · DANCE', '#ff3ea5'));
  const clubSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(13.8, 3.6)),
    track(new THREE.MeshBasicMaterial({ map: clubSignTex })),
  );
  clubSign.position.set(0, 10.6, -12.1);
  clubSign.rotation.y = Math.PI;
  const signBack = new THREE.Mesh(track(new THREE.BoxGeometry(14.1, 3.9, 0.34)), metalTrimMat);
  signBack.position.set(0, 10.6, -11.9);
  club.add(clubSign, signBack);

  // Red carpet & velvet ropes at entrance
  const carpet = new THREE.Mesh(
    track(new THREE.BoxGeometry(5.6, 0.05, 5.2)),
    track(new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.9 })),
  );
  carpet.position.set(0, 0.03, -14.2);
  club.add(carpet);
  const ropeMat = track(new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.6 }));
  for (const sx of [-3.1, 3.1]) {
    for (const sz of [-15.8, -13.2]) {
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.11, 1.1, 10)), neonAmberMat);
      post.position.set(sx, 0.56, sz);
      club.add(post);
    }
    const rope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8)), ropeMat);
    rope.rotation.x = Math.PI * 0.5;
    rope.position.set(sx, 1.0, -14.5);
    club.add(rope);
  }

  // Massive 8 x 8 LED Dance Floor
  const floorTileGeo = track(new THREE.BoxGeometry(1.72, 0.08, 1.72));
  const danceTileMats: THREE.MeshBasicMaterial[] = [];
  const danceTileMeshes: THREE.Mesh[] = [];
  for (let gx = -3.5; gx <= 3.5; gx += 1) {
    for (let gz = -3.5; gz <= 2.5; gz += 1) {
      const mat = track(new THREE.MeshBasicMaterial({ color: 0xff3ea5 }));
      const tile = new THREE.Mesh(floorTileGeo, mat);
      tile.position.set(gx * 1.84, 0.25, gz * 1.84 + 0.2);
      danceTileMats.push(mat);
      danceTileMeshes.push(tile);
      club.add(tile);
    }
  }

  // Raised VIP DJ Stage + Turntables + DJ Avatar
  const stage = new THREE.Mesh(track(new THREE.BoxGeometry(10.5, 0.65, 4.2)), darkWallMat);
  stage.position.set(0, 0.54, 8.6);
  const stageNeon = new THREE.Mesh(track(new THREE.BoxGeometry(10.6, 0.14, 0.18)), neonPurpleMat);
  stageNeon.position.set(0, 0.82, 6.48);
  club.add(stage, stageNeon);

  const booth = new THREE.Group();
  booth.position.set(0, 0.86, 8.2);
  const desk = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, 1.18, 1.55)), metalTrimMat);
  desk.position.y = 0.59;
  const deskNeon = new THREE.Mesh(track(new THREE.BoxGeometry(6.45, 0.16, 1.6)), neonCyanMat);
  deskNeon.position.y = 1.05;
  const deckGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 18));
  const deckL = new THREE.Mesh(deckGeo, neonPinkMat);
  deckL.position.set(-1.4, 1.22, -0.05);
  const deckR = new THREE.Mesh(deckGeo, neonCyanMat);
  deckR.position.set(1.4, 1.22, -0.05);
  booth.add(desk, deskNeon, deckL, deckR);

  const dj = new THREE.Group();
  dj.position.set(0, 1.16, 1.05);
  const djTorso = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.58, 0.76, 0.32)),
    track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })),
  );
  djTorso.position.y = 0.54;
  const djHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 12, 12)), skinMat);
  djHead.position.y = 1.12;
  const phones = new THREE.Mesh(track(new THREE.TorusGeometry(0.25, 0.048, 8, 16, Math.PI)), neonCyanMat);
  phones.position.y = 1.15;
  const djArmL = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.56, 0.14)), neonPinkMat);
  djArmL.position.set(-0.4, 0.76, -0.05);
  const djArmR = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.56, 0.14)), neonCyanMat);
  djArmR.position.set(0.4, 0.76, -0.05);
  dj.add(djTorso, djHead, phones, djArmL, djArmR);
  booth.add(dj);
  club.add(booth);

  // Giant 20-bar Audio Equalizer Wall behind DJ
  const eqBars: THREE.Mesh[] = [];
  const eqGeo = track(new THREE.BoxGeometry(0.62, 1.0, 0.2));
  for (let i = 0; i < 20; i++) {
    const col = new THREE.Color().setHSL(0.5 + (i / 20) * 0.46, 0.95, 0.6);
    const bar = new THREE.Mesh(eqGeo, track(new THREE.MeshBasicMaterial({ color: col })));
    bar.position.set((i - 9.5) * 0.88, 2.2, 11.2);
    eqBars.push(bar);
    club.add(bar);
  }

  // Spinning Mirror Disco Ball
  const discoGroup = new THREE.Group();
  discoGroup.position.set(0, 6.85, 0.0);
  const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6)), metalTrimMat);
  rod.position.y = 0.75;
  const discoBall = new THREE.Mesh(
    track(new THREE.IcosahedronGeometry(0.95, 1)),
    track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.98, roughness: 0.06 })),
  );
  discoGroup.add(rod, discoBall);
  club.add(discoGroup);

  // 6 Sweeping Volumetric Laser Cones
  const laserCones: THREE.Mesh[] = [];
  const laserColors = [0xff3ea5, 0x22e8ff, 0xa855f7, 0x34d399, 0xfbbf24, 0xf43f5e];
  const coneGeo = track(new THREE.ConeGeometry(2.1, 10.2, 16, 1, true));
  coneGeo.translate(0, -5.1, 0);
  for (let i = 0; i < 6; i++) {
    const lMat = track(
      new THREE.MeshBasicMaterial({
        color: laserColors[i],
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const cone = new THREE.Mesh(coneGeo, lMat);
    cone.position.set((i - 2.5) * 3.5, 7.9, 6.2);
    laserCones.push(cone);
    club.add(cone);
  }

  // 8 Animated Dancing NPCs around the dance floor!
  interface DancerEntry {
    group: THREE.Group;
    armL: THREE.Mesh;
    armR: THREE.Mesh;
    baseY: number;
    phase: number;
    spinSpeed: number;
  }
  const dancers: DancerEntry[] = [];
  const dancerDefs = [
    { x: -4.2, z: 2.2, color: 0xf43f5e },
    { x: 4.1, z: 1.8, color: 0x06b6d4 },
    { x: -3.2, z: -2.4, color: 0xa855f7 },
    { x: 3.4, z: -2.6, color: 0xfbbf24 },
    { x: -5.4, z: -0.6, color: 0x10b981 },
    { x: 5.5, z: -0.2, color: 0xec4899 },
    { x: -1.4, z: 3.8, color: 0x3b82f6 },
    { x: 1.8, z: 3.6, color: 0xf97316 },
  ];
  for (let i = 0; i < dancerDefs.length; i++) {
    const d = dancerDefs[i];
    const dg = new THREE.Group();
    dg.position.set(d.x, 0.28, d.z);
    dg.rotation.y = Math.atan2(-d.x, 8.2 - d.z);
    const coat = track(new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.55 }));
    const pant = track(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }));
    const legGeo = track(new THREE.BoxGeometry(0.18, 0.78, 0.18));
    const l1 = new THREE.Mesh(legGeo, pant);
    l1.position.set(-0.14, 0.39, 0);
    const l2 = new THREE.Mesh(legGeo, pant);
    l2.position.set(0.14, 0.39, 0);
    const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.74, 0.28)), coat);
    torso.position.y = 1.12;
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 10, 10)), skinMat);
    head.position.y = 1.72;
    const armGeo = track(new THREE.BoxGeometry(0.13, 0.52, 0.13));
    const armL = new THREE.Mesh(armGeo, coat);
    armL.position.set(-0.36, 1.32, 0);
    const armR = new THREE.Mesh(armGeo, coat);
    armR.position.set(0.36, 1.32, 0);
    dg.add(l1, l2, torso, head, armL, armR);
    club.add(dg);
    dancers.push({
      group: dg,
      armL,
      armR,
      baseY: 0.28,
      phase: i * 0.9,
      spinSpeed: (i % 2 === 0 ? 1 : -1) * 0.35,
    });
  }

  // Illuminated Cocktail Bar + Bartender + Glowing Bottles + Stools (left wing)
  const barSignTex = track(makeNeonSignTexture('BAR · COCKTAILS', 'МОХІТО · ГЛІНТВЕЙН', '#22e8ff'));
  const barSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(5.6, 1.4)),
    track(new THREE.MeshBasicMaterial({ map: barSignTex })),
  );
  barSign.position.set(-12.2, 4.3, 1.0);
  barSign.rotation.y = Math.PI * 0.5;
  club.add(barSign);

  const barCounter = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 1.15, 9.6)), darkWallMat);
  barCounter.position.set(-9.4, 0.78, 1.0);
  const barTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.14, 9.8)), neonCyanMat);
  barTop.position.set(-9.4, 1.42, 1.0);
  club.add(barCounter, barTop);

  // Bartender & glowing bottle shelf
  const bartender = new THREE.Group();
  bartender.position.set(-11.0, 0.22, 1.0);
  bartender.rotation.y = Math.PI * 0.5;
  const btBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.75, 0.28)), track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })));
  btBody.position.y = 1.08;
  const btHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 10, 10)), skinMat);
  btHead.position.y = 1.66;
  bartender.add(btBody, btHead);
  club.add(bartender);

  const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.12, 7.6)), metalTrimMat);
  shelf.position.set(-12.1, 2.25, 1.0);
  club.add(shelf);
  const bottleGeo = track(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 8));
  for (let i = 0; i < 10; i++) {
    const bMat = track(
      new THREE.MeshBasicMaterial({
        color: laserColors[i % laserColors.length],
      }),
    );
    const bottle = new THREE.Mesh(bottleGeo, bMat);
    bottle.position.set(-12.05, 2.52, -2.4 + i * 0.76);
    club.add(bottle);
  }

  // Bar Stools
  const stoolGeo = track(new THREE.CylinderGeometry(0.28, 0.24, 0.76, 10));
  for (let i = 0; i < 5; i++) {
    const stool = new THREE.Mesh(stoolGeo, metalTrimMat);
    stool.position.set(-8.1, 0.58, -2.4 + i * 1.7);
    club.add(stool);
  }

  // VIP Lounge Sofas (right wing)
  const sofaMat = track(new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.65 }));
  for (const sz of [-2.4, 3.2]) {
    const sofa = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.82, 4.4)), sofaMat);
    sofa.position.set(10.2, 0.62, sz);
    const table = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.56, 2.6)), neonPinkMat);
    table.position.set(8.2, 0.5, sz);
    club.add(sofa, table);
  }

  // Single centered pulsing club PointLight on desktop only (removes a full PointLight loop from every Kyiv pixel on mobile)
  const isMobileDev = isLikelyMobileDevice();
  const clubLight1 = isMobileDev ? null : new THREE.PointLight(0xff3ea5, 6.4, 34, 1.25);
  if (clubLight1) {
    clubLight1.position.set(0, 6.0, 1.0);
    club.add(clubLight1);
  }

  root.add(club);

  // =========================================================================
  // 2. SNOWPLOW TRUCKS (Снегоуборочные машины с мигалками и отвалом)
  // =========================================================================
  interface PlowEntry {
    group: THREE.Group;
    beaconL: THREE.MeshBasicMaterial;
    beaconR: THREE.MeshBasicMaterial;
    spray: THREE.Points;
    sprayVel: Float32Array;
    pathZMin: number;
    pathZMax: number;
    laneX: number;
    speed: number;
    z: number;
    dir: number;
  }

  const plowEntries: PlowEntry[] = [];
  const createSnowplow = (laneX: number, pathZMin: number, pathZMax: number, startZ: number, speed: number): PlowEntry => {
    const g = new THREE.Group();
    const cabMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.2 }));
    const bodyMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55, metalness: 0.15 }));
    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.75 }));
    const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }));
    const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.15, metalness: 0.7 }));

    const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(2.25, 0.65, 5.4)), steelMat);
    chassis.position.y = 0.78;
    const cab = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 1.55, 1.9)), cabMat);
    cab.position.set(0, 1.85, 1.4);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(track(new THREE.BoxGeometry(1.96, 0.78, 0.12)), glassMat);
    windshield.position.set(0, 2.02, 2.34);
    const hopper = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.28, 3.1)), bodyMat);
    hopper.position.set(0, 1.72, -1.0);
    hopper.castShadow = true;
    const saltSnow = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.24, 2.75)), snowMat);
    saltSnow.position.set(0, 2.42, -1.0);

    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(3.05, 0.92, 0.24)), steelMat);
    blade.position.set(0, 0.55, 3.12);
    blade.rotation.y = 0.26;
    const bladeStripe = new THREE.Mesh(track(new THREE.BoxGeometry(3.08, 0.16, 0.28)), neonAmberMat);
    bladeStripe.position.set(0, 0.88, 3.13);
    bladeStripe.rotation.y = 0.26;

    const hlGeo = track(new THREE.BoxGeometry(0.42, 0.22, 0.1));
    const hlMat = track(new THREE.MeshBasicMaterial({ color: 0xfff8dc }));
    const hlL = new THREE.Mesh(hlGeo, hlMat);
    hlL.position.set(-0.78, 1.2, 2.36);
    const hlR = new THREE.Mesh(hlGeo, hlMat);
    hlR.position.set(0.78, 1.2, 2.36);

    const beaconL = track(new THREE.MeshBasicMaterial({ color: 0xffa500 }));
    const beaconR = track(new THREE.MeshBasicMaterial({ color: 0xffa500 }));
    const bGeo = track(new THREE.CylinderGeometry(0.14, 0.18, 0.24, 10));
    const b1 = new THREE.Mesh(bGeo, beaconL);
    b1.position.set(-0.65, 2.74, 1.55);
    const b2 = new THREE.Mesh(bGeo, beaconR);
    b2.position.set(0.65, 2.74, 1.55);

    const wGeo = track(new THREE.CylinderGeometry(0.52, 0.52, 0.42, 14));
    wGeo.rotateZ(Math.PI * 0.5);
    for (const wx of [-1.18, 1.18]) {
      for (const wz of [-1.65, 1.55]) {
        const w = new THREE.Mesh(wGeo, tireMat);
        w.position.set(wx, 0.52, wz);
        g.add(w);
      }
    }

    const count = 42;
    const posArr = new Float32Array(count * 3);
    const sprayVel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      posArr[i * 3] = 1.2 + Math.random() * 1.1;
      posArr[i * 3 + 1] = Math.random() * 1.2;
      posArr[i * 3 + 2] = 2.8 - Math.random() * 1.8;
      sprayVel[i * 3] = 1.4 + Math.random() * 1.6;
      sprayVel[i * 3 + 1] = 1.2 + Math.random() * 1.5;
      sprayVel[i * 3 + 2] = -0.8 - Math.random() * 1.2;
    }
    const sprayGeo = track(new THREE.BufferGeometry());
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const spray = new THREE.Points(
      sprayGeo,
      track(new THREE.PointsMaterial({ color: 0xf1f5f9, size: 0.34, transparent: true, opacity: 0.78 })),
    );

    g.add(chassis, cab, windshield, hopper, saltSnow, blade, bladeStripe, hlL, hlR, b1, b2, spray);
    g.position.set(laneX, 0, startZ);
    root.add(g);

    return { group: g, beaconL, beaconR, spray, sprayVel, pathZMin, pathZMax, laneX, speed, z: startZ, dir: 1 };
  };

  plowEntries.push(createSnowplow(29.0, -90, 145, 18, 6.2));
  plowEntries.push(createSnowplow(-2.2, -10, 130, 92, 5.2));

  // =========================================================================
  // 3. STREET MUSICIANS
  // =========================================================================
  const musicianGroups: THREE.Group[] = [];
  for (const spot of MUSICIAN_SPOTS) {
    const mg = new THREE.Group();
    mg.position.set(spot.x, spot.y, spot.z);
    mg.rotation.y = spot.yaw;

    const coatMat = track(new THREE.MeshStandardMaterial({ color: spot.color, roughness: 0.78 }));
    const hatMat = track(new THREE.MeshStandardMaterial({ color: spot.hat, roughness: 0.7 }));
    const woodMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.5 }));

    const legs = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.18, 0.22, 0.85, 8)),
      track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })),
    );
    legs.position.y = 0.42;
    const coat = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.3, 0.85, 10)), coatMat);
    coat.position.y = 1.15;
    coat.castShadow = true;
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 12, 12)), skinMat);
    head.position.y = 1.72;
    const hat = new THREE.Mesh(track(new THREE.ConeGeometry(0.24, 0.28, 12)), hatMat);
    hat.position.y = 1.94;

    const guitarBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.26, 0.1, 14)), woodMat);
    guitarBody.rotation.x = Math.PI * 0.5;
    guitarBody.position.set(0.06, 1.18, 0.28);
    const neck = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.52, 0.05)), woodMat);
    neck.rotation.z = 0.65;
    neck.position.set(-0.22, 1.38, 0.29);

    const tipCase = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.85, 0.14, 0.46)),
      track(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.8 })),
    );
    tipCase.position.set(0, 0.07, 0.78);
    const lampBulb = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.11, 10, 10)),
      track(new THREE.MeshBasicMaterial({ color: 0xffd166 })),
    );
    lampBulb.position.set(0.55, 1.65, 0.4);
    const lampPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.035, 1.65, 6)), metalTrimMat);
    lampPole.position.set(0.55, 0.82, 0.4);

    const noteRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.26, 0.035, 6, 18)),
      track(new THREE.MeshBasicMaterial({ color: 0xfde047 })),
    );
    noteRing.position.set(0, 2.38, 0);
    noteRing.rotation.x = Math.PI * 0.5;

    mg.add(legs, coat, head, hat, guitarBody, neck, tipCase, lampBulb, lampPole, noteRing);
    musicianGroups.push(mg);
    root.add(mg);
  }

  // Winter Fair Mulled Wine & Gifts Sign Upgrade at Poshtova Fair (x: 4.5, z: -14)
  const fairSignTex = track(makeNeonSignTexture('ГЛИНТВЕЙН & ПОДАРКИ', 'ЗИМНЯЯ ЯРМАРКА · ПОДОЛ', '#fbbf24'));
  const fairSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(4.4, 1.35)),
    track(new THREE.MeshBasicMaterial({ map: fairSignTex, side: THREE.DoubleSide })),
  );
  fairSign.position.set(4.5, 4.15, -14.0);
  fairSign.rotation.y = Math.PI * 0.5;
  root.add(fairSign);

  // =========================================================================
  // 4. FIREWORKS OVER DNIPRO
  // =========================================================================
  interface Burst {
    points: THREE.Points;
    velocities: Float32Array;
    age: number;
    maxAge: number;
  }
  const bursts: Burst[] = [];
  const fireworkPalette = [0xff4d6d, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xc77dff, 0xff9f1c];
  let fireworkSalvoLeft = 0;
  let fireworkSalvoTimer = 0;
  let randomFireworkTimer = 75;
  let randomAuroraTimer = 65;
  let auroraEventRemaining = 0;
  let sprayTick = 0;

  const spawnBurst = (cx: number, cy: number, cz: number) => {
    const count = isMobileDev ? 48 : 80;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const color = fireworkPalette[Math.floor(Math.random() * fireworkPalette.length)];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = cx;
      positions[i * 3 + 1] = cy;
      positions[i * 3 + 2] = cz;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 10 + Math.random() * 14;
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      velocities[i * 3 + 1] = Math.cos(phi) * speed * 0.9 + 2;
      velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), 42);
    const mat = new THREE.PointsMaterial({
      color,
      size: isMobileDev ? 1.85 : 1.55,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = true;
    root.add(pts);
    bursts.push({ points: pts, velocities, age: 0, maxAge: 2.1 + Math.random() * 0.5 });
  };

  const launchFireworkSalvo = (originX = 88, originZ = 0) => {
    fireworkSalvoLeft = 6;
    fireworkSalvoTimer = 0.01;
    spawnBurst(
      originX + (Math.random() - 0.5) * 28,
      36 + Math.random() * 18,
      originZ + (Math.random() - 0.5) * 44,
    );
  };

  markDynamic(
    discoGroup,
    dj,
    bartender,
    deckL,
    deckR,
    ...danceTileMeshes,
    ...eqBars,
    ...laserCones,
    ...dancers.map((d) => d.group),
    ...plowEntries.map((p) => p.group),
    ...musicianGroups,
  );
  scene.add(root);

  return {
    isNearNightClub: (pos: THREE.Vector3) =>
      Math.hypot(pos.x - NIGHT_CLUB_POS.x, pos.z - NIGHT_CLUB_POS.z) < 20.5 &&
      Math.abs(pos.y - NIGHT_CLUB_POS.y) < 10.5,
    isNearClubBar: (pos: THREE.Vector3) =>
      Math.hypot(pos.x - CLUB_BAR_WORLD.x, pos.z - CLUB_BAR_WORLD.z) < 5.6 &&
      Math.abs(pos.y - CLUB_BAR_WORLD.y) < 4.0,
    isNearStreetMusician: (pos: THREE.Vector3) =>
      MUSICIAN_SPOTS.some(
        (m) => Math.hypot(pos.x - m.x, pos.z - m.z) < 9.5 && Math.abs(pos.y - m.y) < 4.5,
      ),
    launchFireworkSalvo,
    update: (dt, elapsed, tod, clubBeatActive, nearClubLight = true) => {
      const pulse = Math.pow(Math.abs(Math.sin(elapsed * 4.18)), 3.0);

      for (let i = 0; i < danceTileMeshes.length; i++) {
        danceTileMeshes[i].visible = nearClubLight;
      }
      for (let i = 0; i < eqBars.length; i++) {
        eqBars[i].visible = nearClubLight;
      }
      for (let i = 0; i < laserCones.length; i++) {
        laserCones[i].visible = nearClubLight;
      }
      for (const d of dancers) {
        d.group.visible = nearClubLight;
      }
      discoGroup.visible = nearClubLight;

      if (nearClubLight) {
        discoBall.rotation.y += dt * 1.15;
        deckL.rotation.y += dt * 3.5;
        deckR.rotation.y -= dt * 3.1;
        dj.position.y = 1.16 + Math.sin(elapsed * 8.3) * 0.07;
        djArmL.rotation.x = -0.8 + Math.sin(elapsed * 6.2) * 0.65;
        djArmR.rotation.x = -0.8 + Math.cos(elapsed * 6.2) * 0.65;
        bartender.position.y = 0.22 + Math.abs(Math.sin(elapsed * 3.0)) * 0.04;

        for (let i = 0; i < danceTileMats.length; i++) {
          const hue = (elapsed * 0.24 + (i % 8) * 0.07 + Math.floor(i / 8) * 0.05) % 1;
          const light = 0.34 + 0.34 * pulse * (0.5 + 0.5 * Math.sin(elapsed * 5 + i * 0.7));
          danceTileMats[i].color.setHSL(hue, 0.96, light);
        }

        for (let i = 0; i < eqBars.length; i++) {
          const s = 0.7 + (1.3 + 2.9 * Math.abs(Math.sin(elapsed * 6.4 + i * 0.58))) * (clubBeatActive ? 1.2 : 0.72);
          eqBars[i].scale.y = s;
          eqBars[i].position.y = 1.3 + s * 0.5;
        }

        for (let i = 0; i < laserCones.length; i++) {
          const cone = laserCones[i];
          cone.rotation.z = Math.sin(elapsed * 1.65 + i * 1.1) * 0.64;
          cone.rotation.x = -0.35 + Math.cos(elapsed * 1.3 + i * 1.5) * 0.38;
        }

        // Animate 8 dancing NPCs
        for (const d of dancers) {
          const t = elapsed * 6.5 + d.phase;
          d.group.position.y = d.baseY + Math.abs(Math.sin(t)) * 0.22;
          d.group.rotation.y += d.spinSpeed * dt;
          d.armL.rotation.z = 0.4 + Math.sin(t) * 0.9;
          d.armR.rotation.z = -0.4 - Math.cos(t) * 0.9;
        }

        if (clubLight1) {
          clubLight1.intensity = 4.2 + pulse * 6.2;
          clubLight1.color.setHSL((elapsed * 0.16) % 1, 0.95, 0.58);
        }
      } else if (clubLight1) {
        clubLight1.intensity = 0;
      }

      sprayTick = (sprayTick + 1) % 2;
      const updateSprayNow = !isMobileDev || sprayTick === 0;
      const blink = Math.floor(elapsed * 6) % 2 === 0;
      for (const p of plowEntries) {
        p.z += p.dir * p.speed * dt;
        if (p.z > p.pathZMax) {
          p.z = p.pathZMax;
          p.dir = -1;
        } else if (p.z < p.pathZMin) {
          p.z = p.pathZMin;
          p.dir = 1;
        }
        p.group.position.set(p.laneX, 0, p.z);
        p.group.rotation.y = p.dir > 0 ? 0 : Math.PI;
        p.beaconL.color.setHex(blink ? 0xffb703 : 0x451a03);
        p.beaconR.color.setHex(blink ? 0x451a03 : 0xffb703);

        if (updateSprayNow) {
          const sDt = isMobileDev ? dt * 2 : dt;
          const attr = p.spray.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < attr.count; i++) {
            let sx = attr.getX(i) + p.sprayVel[i * 3] * sDt;
            let sy = attr.getY(i) + p.sprayVel[i * 3 + 1] * sDt;
            let sz = attr.getZ(i) + p.sprayVel[i * 3 + 2] * sDt;
            if (sy > 1.75 || sx > 3.6) {
              sx = 1.0 + Math.random() * 0.8;
              sy = 0.2 + Math.random() * 0.3;
              sz = 2.9 - Math.random() * 0.6;
            }
            attr.setXYZ(i, sx, sy, sz);
          }
          attr.needsUpdate = true;
        }
      }

      for (let i = 0; i < musicianGroups.length; i++) {
        const mg = musicianGroups[i];
        mg.rotation.z = Math.sin(elapsed * 2.4 + i) * 0.045;
        const ring = mg.children[mg.children.length - 1];
        if (ring) {
          ring.position.y = 2.38 + Math.sin(elapsed * 3.1 + i) * 0.14;
          ring.rotation.z = elapsed * 1.4;
        }
      }

      let newBurstThisFrame = false;
      randomFireworkTimer -= dt;
      if (randomFireworkTimer <= 0 && (tod === 'dusk' || tod === 'night')) {
        randomFireworkTimer = 78 + Math.random() * 35;
        fireworkSalvoLeft = 5;
        fireworkSalvoTimer = 0.05;
      }
      randomAuroraTimer -= dt;
      if (randomAuroraTimer <= 0 && (tod === 'night' || tod === 'dusk')) {
        randomAuroraTimer = 110 + Math.random() * 45;
        auroraEventRemaining = 36;
      }
      if (auroraEventRemaining > 0) {
        auroraEventRemaining = Math.max(0, auroraEventRemaining - dt);
      }

      if (fireworkSalvoLeft > 0) {
        fireworkSalvoTimer -= dt;
        if (fireworkSalvoTimer <= 0) {
          fireworkSalvoLeft -= 1;
          fireworkSalvoTimer = 0.65 + Math.random() * 0.45;
          spawnBurst(
            82 + (Math.random() - 0.5) * 42,
            34 + Math.random() * 20,
            (Math.random() - 0.5) * 68,
          );
          newBurstThisFrame = true;
        }
      }

      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.age += dt;
        if (b.age >= b.maxAge) {
          root.remove(b.points);
          b.points.geometry.dispose();
          (b.points.material as THREE.Material).dispose();
          bursts.splice(i, 1);
          continue;
        }
        const attr = b.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let j = 0; j < attr.count; j++) {
          b.velocities[j * 3] *= 1 - 0.85 * dt;
          b.velocities[j * 3 + 1] = b.velocities[j * 3 + 1] * (1 - 0.7 * dt) - 6.8 * dt;
          b.velocities[j * 3 + 2] *= 1 - 0.85 * dt;
          attr.setXYZ(
            j,
            attr.getX(j) + b.velocities[j * 3] * dt,
            attr.getY(j) + b.velocities[j * 3 + 1] * dt,
            attr.getZ(j) + b.velocities[j * 3 + 2] * dt,
          );
        }
        attr.needsUpdate = true;
        (b.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - b.age / b.maxAge);
      }
      const fireworkActive = bursts.length > 0 || fireworkSalvoLeft > 0;
      const auroraBoost = auroraEventRemaining > 0 ? Math.min(1, auroraEventRemaining / 4) : 0;
      const activeEventLabel = fireworkActive
        ? 'Салют над Днепром!'
        : auroraEventRemaining > 0
          ? 'Северное сияние над Киевом'
          : null;

      return { fireworkActive, auroraBoost, activeEventLabel, newBurstThisFrame };
    },
    dispose: () => {
      for (const b of bursts) {
        root.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
      }
      bursts.length = 0;
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
