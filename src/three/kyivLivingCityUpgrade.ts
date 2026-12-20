import * as THREE from 'three';
import type { KyivTextureLibrary } from './textures';
import { groundHeightAt } from './worldTerrain';
import { markDynamic, markMutableMaterial } from './sceneOptimizer';

export type SignalPhase = 'green' | 'yellow' | 'red' | 'red_yellow';

/** Shared 12-second Kyiv traffic light cycle synced across traffic lights, pedestrian totems, and NPC cars. */
export function getSyncedTrafficLight(elapsedSec: number, phaseOffset = 0): SignalPhase {
  const cycle = 12.0;
  const t = (((elapsedSec + phaseOffset * cycle) % cycle) + cycle) % cycle;
  if (t < 5.0) return 'green';
  if (t < 6.5) return 'yellow';
  if (t < 11.0) return 'red';
  return 'red_yellow';
}

export interface LivingCityUpgradeHandle {
  update: (
    dt: number,
    elapsedSec: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    walkSpeed: number,
    carPos: THREE.Vector3,
    carHeading: number,
    carSpeed: number,
    isDrivingCar: boolean,
    isNightOrDusk: boolean,
    onNearMusician?: () => void,
    scareBirdsTrigger?: boolean,
  ) => void;
  dispose: () => void;
}

interface PedSignalEntry {
  redMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  phaseOffset: number;
}

interface DepartureBoardEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  title: string;
  routes: { code: string; dest: string; baseMin: number; period: number }[];
  lastMinuteKey: string;
}

interface ReactiveBird {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  homeX: number;
  homeY: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scared: boolean;
  scareTimer: number;
  flapPhase: number;
  flockCenter: THREE.Vector3;
  isCrow: boolean;
}

interface PetEntry {
  group: THREE.Group;
  tail: THREE.Mesh;
  head: THREE.Group;
  homeX: number;
  homeZ: number;
  baseY: number;
  yaw: number;
  phase: number;
  isCat: boolean;
}

interface SmokeParticle {
  sprite: THREE.Sprite;
  ox: number;
  oy: number;
  oz: number;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  riseSpeed: number;
  startScale: number;
  endScale: number;
}

interface SkyPlaneEntry {
  group: THREE.Group;
  strobeMat: THREE.MeshBasicMaterial;
  cx: number;
  cz: number;
  alt: number;
  rx: number;
  rz: number;
  speed: number;
  angle: number;
}

interface MusicianSceneEntry {
  group: THREE.Group;
  body: THREE.Group;
  noteSprites: THREE.Sprite[];
  x: number;
  z: number;
  phase: number;
}

interface VendorSteamEntry {
  sprites: THREE.Sprite[];
  x: number;
  y: number;
  z: number;
  phase: number;
}

interface BrazierEntry {
  flame: THREE.Mesh;
  lightGlow: THREE.Sprite;
  sparks: THREE.Sprite[];
  x: number;
  y: number;
  z: number;
  phase: number;
}

interface SnowballKidPair {
  kidA: THREE.Group;
  kidB: THREE.Group;
  armA: THREE.Group;
  armB: THREE.Group;
  ball: THREE.Mesh;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
  phase: number;
}

interface SnowMark {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

function makeBoardCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function redrawDepartureBoard(entry: DepartureBoardEntry, elapsedSec: number): void {
  const { ctx, canvas, title, routes } = entry;
  const minuteTick = Math.floor(elapsedSec / 6); // ticks fast enough to feel visibly alive
  const key = `${minuteTick}`;
  if (entry.lastMinuteKey === key) return;
  entry.lastMinuteKey = key;

  ctx.fillStyle = '#070e1c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer LED bezel
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  // Header bar
  ctx.fillStyle = '#0f2544';
  ctx.fillRect(14, 14, canvas.width - 28, 48);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 26, 47);

  // Live clock on right
  const mins = Math.floor(elapsedSec / 60) % 60;
  const hh = (17 + Math.floor(elapsedSec / 3600)) % 24;
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(`${String(hh).padStart(2, '0')}:${String(mins).padStart(2, '0')}`, 410, 47);

  routes.forEach((r, i) => {
    const ry = 98 + i * 50;
    const eta = ((r.baseMin - (minuteTick % r.period)) + r.period) % r.period;
    const etaTxt = eta === 0 ? 'ЗАРАЗ' : `${eta} хв`;
    ctx.fillStyle = i % 2 === 0 ? '#0c1930' : '#091428';
    ctx.fillRect(18, ry - 30, canvas.width - 36, 42);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(r.code, 28, ry);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(r.dest, 138, ry);

    ctx.fillStyle = eta === 0 ? '#4ade80' : '#fde047';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(etaTxt, 392, ry);
  });

  entry.tex.needsUpdate = true;
}

function makeNoteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 48px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♪', 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSoftPuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(241, 245, 249, 0.85)');
  g.addColorStop(0.55, 'rgba(203, 213, 225, 0.4)');
  g.addColorStop(1, 'rgba(203, 213, 225, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createKyivLivingCityUpgrade(
  scene: THREE.Scene,
  textures: KyivTextureLibrary,
): LivingCityUpgradeHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const makeMat = (p: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(p));

  const root = new THREE.Group();
  root.name = 'KyivLivingCityUpgrade';

  const darkMetalMat = makeMat({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 });
  const skinMat = makeMat({ color: 0xf1c2a0, roughness: 0.72 });
  const pantsMat = makeMat({ color: 0x1f2937, roughness: 0.88 });
  const woodMat = makeMat({ color: 0x7c2d12, roughness: 0.65 });
  const snowWhiteMat = makeMat({ color: 0xf8fafc, roughness: 0.85 });
  const zebraMat = makeMat({
    color: 0xf1f5f9,
    roughness: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // =========================================================================
  // 1. INTERACTIVE PEDESTRIAN CROSSWALKS & SYNCED TRAFFIC SIGNALS
  // =========================================================================
  const pedSignals: PedSignalEntry[] = [];
  const pedPoleGeo = track(new THREE.CylinderGeometry(0.06, 0.08, 3.1, 8));
  const pedBoxGeo = track(new THREE.BoxGeometry(0.32, 0.62, 0.24));
  const pedLensGeo = track(new THREE.CircleGeometry(0.11, 12));
  const zebraStripeGeo = track(new THREE.PlaneGeometry(0.58, 3.4));

  const addCrosswalkWithSignals = (
    x: number,
    y: number,
    z: number,
    acrossX: boolean,
    roadWidth: number,
    phaseOffset: number,
  ) => {
    // Painted zebra stripes across road
    const stripes = Math.max(4, Math.floor(roadWidth / 1.15));
    for (let i = 0; i < stripes; i++) {
      const offset = -roadWidth * 0.5 + 0.6 + i * (roadWidth - 1.2) / Math.max(1, stripes - 1);
      const st = new THREE.Mesh(zebraStripeGeo, zebraMat);
      st.rotation.x = -Math.PI * 0.5;
      if (!acrossX) st.rotation.z = Math.PI * 0.5;
      st.position.set(
        x + (acrossX ? offset : 0),
        y + 0.048,
        z + (acrossX ? 0 : offset),
      );
      root.add(st);
    }

    // Two pedestrian signal totems on opposite sidewalks
    const redMat = makeMat({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 0.15, roughness: 0.25 });
    const greenMat = makeMat({ color: 0x14532d, emissive: 0x22c55e, emissiveIntensity: 0.15, roughness: 0.25 });
    markMutableMaterial(redMat, greenMat);
    pedSignals.push({ redMat, greenMat, phaseOffset });

    [-1, 1].forEach((side) => {
      const px = x + (acrossX ? side * (roadWidth * 0.5 + 1.0) : 0);
      const pz = z + (acrossX ? 0 : side * (roadWidth * 0.5 + 1.0));
      const sg = new THREE.Group();
      sg.position.set(px, y, pz);
      sg.rotation.y = acrossX ? (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (side < 0 ? 0 : Math.PI);
      const pole = new THREE.Mesh(pedPoleGeo, darkMetalMat);
      pole.position.y = 1.55;
      const box = new THREE.Mesh(pedBoxGeo, darkMetalMat);
      box.position.y = 2.65;
      const rLens = new THREE.Mesh(pedLensGeo, redMat);
      rLens.position.set(0, 2.8, 0.125);
      const gLens = new THREE.Mesh(pedLensGeo, greenMat);
      gLens.position.set(0, 2.5, 0.125);
      sg.add(pole, box, rLens, gLens);
      root.add(sg);
    });
  };

  addCrosswalkWithSignals(27.5, 0.032, 18, true, 9.5, 0.0);    // Poshtova / Naberezhna
  addCrosswalkWithSignals(-2.0, 0.03, 208, true, 10.5, 0.25);  // Kontraktova Square
  addCrosswalkWithSignals(27.5, 0.032, 198, true, 9.5, 0.5);   // Naberezhna / Verkhnii Val
  addCrosswalkWithSignals(27.5, 0.032, -196, true, 9.5, 0.75); // Khreshchatyk / Maidan
  addCrosswalkWithSignals(-60.0, 0.14, -638, true, 11.0, 0.15);// Ocean Plaza Blvd
  addCrosswalkWithSignals(58.0, 0.12, 486, true, 12.0, 0.6);   // Obolon / Park Natalka
  addCrosswalkWithSignals(-194, 0.1, -809, true, 12.0, 0.35);  // Respublika Park

  // =========================================================================
  // 2. LIVE LED DEPARTURE BOARDS («ТАБЛО ОТПРАВЛЕНИЯ»)
  // =========================================================================
  const departureBoards: DepartureBoardEntry[] = [];
  const boardFrameGeo = track(new THREE.BoxGeometry(3.5, 1.82, 0.2));
  const boardScreenGeo = track(new THREE.PlaneGeometry(3.32, 1.66));
  const boardLegGeo = track(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 8));

  const addDepartureBoard = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    title: string,
    routes: { code: string; dest: string; baseMin: number; period: number }[],
  ) => {
    const { canvas, ctx } = makeBoardCanvas();
    const tex = track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    const entry: DepartureBoardEntry = { canvas, ctx, tex, title, routes, lastMinuteKey: '' };
    redrawDepartureBoard(entry, 0);
    departureBoards.push(entry);

    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    [-1.25, 1.25].forEach((lx) => {
      const leg = new THREE.Mesh(boardLegGeo, darkMetalMat);
      leg.position.set(lx, 1.25, 0);
      g.add(leg);
    });
    const frame = new THREE.Mesh(boardFrameGeo, darkMetalMat);
    frame.position.set(0, 2.9, 0);
    const scrMat = track(
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    const scrF = new THREE.Mesh(boardScreenGeo, scrMat);
    scrF.position.set(0, 2.9, 0.11);
    const scrB = new THREE.Mesh(boardScreenGeo, scrMat);
    scrB.position.set(0, 2.9, -0.11);
    scrB.rotation.y = Math.PI;
    g.add(frame, scrF, scrB);
    root.add(g);
  };

  addDepartureBoard(-204, 0, -162, 0, 'КИЇВ-ПАСАЖИРСЬКИЙ', [
    { code: 'ІНТЕРС', dest: 'Львів · 705К', baseMin: 3, period: 12 },
    { code: 'ЕЛ-КА', dest: 'Дарниця · Кільце', baseMin: 6, period: 10 },
    { code: '№ 712', dest: 'Харків · Експрес', baseMin: 9, period: 15 },
  ]);
  addDepartureBoard(-10.2, 0, 190, Math.PI * 0.5, 'КОНТРАКТОВА ПЛОЩА', [
    { code: 'ТР №12', dest: 'Пуща-Водиця', baseMin: 2, period: 8 },
    { code: 'АВТ 62', dest: 'Ботсад · Печерськ', baseMin: 5, period: 10 },
    { code: 'АВТ 114', dest: 'Троєщина', baseMin: 7, period: 12 },
  ]);
  addDepartureBoard(4.8, 0, 10.5, -Math.PI * 0.5, 'ПОШТОВА ПЛОЩА', [
    { code: 'ФУНІК', dest: 'Верхній майдан', baseMin: 1, period: 5 },
    { code: 'АВТ 62', dest: 'Контрактова', baseMin: 4, period: 9 },
    { code: 'РІЧК', dest: 'Труханів острів', baseMin: 8, period: 14 },
  ]);
  addDepartureBoard(-51.5, 0.14, -640, Math.PI * 0.5, 'OCEAN PLAZA', [
    { code: 'ТРОЛ 12', dest: 'Либідська · ВДНГ', baseMin: 2, period: 9 },
    { code: 'АВТ 20', dest: 'Хрещатик', baseMin: 6, period: 11 },
    { code: 'М №42', dest: 'Голосіївський', baseMin: 4, period: 7 },
  ]);
  addDepartureBoard(48.5, 0, 488, Math.PI * 0.5, 'ОБОЛОНЬ · НАТАЛКА', [
    { code: 'АВТ 73', dest: 'Героїв Дніпра', baseMin: 3, period: 9 },
    { code: 'АВТ 100', dest: 'Воскресенка', baseMin: 6, period: 12 },
    { code: 'М №476', dest: 'Поділ · Поштова', baseMin: 2, period: 6 },
  ]);
  addDepartureBoard(-278, 0.1, -804, -Math.PI * 0.5, 'RESPUBLIKA PARK', [
    { code: 'АВТ 56', dest: 'Теремки · ВДНГ', baseMin: 2, period: 8 },
    { code: 'ТРОЛ 45', dest: 'Васильківська', baseMin: 5, period: 10 },
    { code: 'KYIV LOOP', dest: 'Американські гірки', baseMin: 0, period: 4 },
  ]);

  // =========================================================================
  // 3. REACTIVE BIRDS (CROWS & PIGEONS) SCATTERING ON APPROACH / HORN
  // =========================================================================
  const birds: ReactiveBird[] = [];
  const birdBodyGeo = track(new THREE.BoxGeometry(0.15, 0.12, 0.28));
  const birdWingGeo = track(new THREE.BoxGeometry(0.28, 0.03, 0.15));
  const crowMat = makeMat({ color: 0x0f172a, roughness: 0.72 });
  const crowWingMat = makeMat({ color: 0x1e293b, roughness: 0.72 });
  const pigeonMat = makeMat({ color: 0x64748b, roughness: 0.68 });
  const pigeonWingMat = makeMat({ color: 0x94a3b8, roughness: 0.68 });

  const flockCenters: [number, number, number][] = [
    [13.0, 0.08, -14.0],   // Poshtova Square
    [-14.5, 0.08, 221.0],  // Kontraktova Square (between Samson & Ferris)
    [-10.0, 0.08, -198.0], // Maidan Nezalezhnosti
    [45.0, 0.08, 495.0],   // Obolon Park Natalka
    [-282.0, 0.14, -812.0],// Respublika Park / Coaster plaza
    [332.0, 0.14, -222.0], // Comfort Town
  ];
  flockCenters.forEach(([fx, fy, fz], fi) => {
    const fc = new THREE.Vector3(fx, fy, fz);
    for (let b = 0; b < 7; b++) {
      const isCrow = (fi + b) % 3 === 0;
      const g = new THREE.Group();
      const body = new THREE.Mesh(birdBodyGeo, isCrow ? crowMat : pigeonMat);
      const wingL = new THREE.Mesh(birdWingGeo, isCrow ? crowWingMat : pigeonWingMat);
      wingL.position.set(-0.18, 0.04, 0);
      const wingR = new THREE.Mesh(birdWingGeo, isCrow ? crowWingMat : pigeonWingMat);
      wingR.position.set(0.18, 0.04, 0);
      g.add(body, wingL, wingR);
      const a = (b / 7) * Math.PI * 2 + fi;
      const r = 1.2 + (b % 3) * 1.1;
      const bx = fx + Math.cos(a) * r;
      const bz = fz + Math.sin(a) * r;
      g.position.set(bx, fy + 0.08, bz);
      g.rotation.y = a + Math.PI * 0.5;
      root.add(g);
      birds.push({
        group: g,
        wingL,
        wingR,
        homeX: bx,
        homeY: fy + 0.08,
        homeZ: bz,
        x: bx,
        y: fy + 0.08,
        z: bz,
        vx: 0,
        vy: 0,
        vz: 0,
        scared: false,
        scareTimer: 0,
        flapPhase: b * 0.9 + fi,
        flockCenter: fc,
        isCrow,
      });
    }
  });

  // =========================================================================
  // 4. COURTYARD DOGS & CATS
  // =========================================================================
  const pets: PetEntry[] = [];
  const petDefs: { x: number; z: number; y: number; isCat: boolean; color: number }[] = [
    { x: 16.2, z: 3.5, y: 0, isCat: false, color: 0xc27a3a },     // Poshtova friendly dog
    { x: -12.0, z: 215.5, y: 0, isCat: true, color: 0xf59e0b },   // Kontraktova ginger cat
    { x: 7.4, z: 214.0, y: 0, isCat: false, color: 0x334155 },    // Kontraktova husky-style dog
    { x: 336, z: -214, y: 0.12, isCat: true, color: 0x94a3b8 },   // Comfort Town gray cat
    { x: -279, z: -802, y: 0.1, isCat: false, color: 0xd97706 },   // Respublika Park dog
    { x: 46, z: 505, y: 0, isCat: false, color: 0x78350f },       // Obolon dog
    { x: -206, z: -168, y: 0, isCat: true, color: 0x111827 },     // Vokzalna black cat
    { x: -86, z: -650, y: 0.14, isCat: true, color: 0xfef3c7 },   // Ocean Plaza cream cat
  ];
  petDefs.forEach((pd, i) => {
    const g = new THREE.Group();
    const fur = makeMat({ color: pd.color, roughness: 0.8 });
    const legH = pd.isCat ? 0.18 : 0.28;
    const bodyL = pd.isCat ? 0.42 : 0.62;
    const bodyH = pd.isCat ? 0.2 : 0.28;
    const bodyW = pd.isCat ? 0.18 : 0.26;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(bodyW, bodyH, bodyL)), fur);
    body.position.y = legH + bodyH * 0.5;
    g.add(body);
    const legGeo = track(new THREE.BoxGeometry(0.07, legH, 0.07));
    [[-0.07, -bodyL * 0.34], [0.07, -bodyL * 0.34], [-0.07, bodyL * 0.34], [0.07, bodyL * 0.34]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, fur);
      leg.position.set(lx, legH * 0.5, lz);
      g.add(leg);
    });
    const head = new THREE.Group();
    head.position.set(0, legH + bodyH + 0.08, -bodyL * 0.46);
    const hMesh = new THREE.Mesh(track(new THREE.BoxGeometry(bodyW * 0.9, bodyH * 0.85, bodyH * 0.95)), fur);
    head.add(hMesh);
    const earGeo = track(new THREE.ConeGeometry(0.04, pd.isCat ? 0.09 : 0.07, 4));
    [-0.06, 0.06].forEach((ex) => {
      const ear = new THREE.Mesh(earGeo, fur);
      ear.position.set(ex, bodyH * 0.55, 0);
      head.add(ear);
    });
    g.add(head);
    const tail = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, pd.isCat ? 0.26 : 0.2, 0.05)), fur);
    tail.position.set(0, legH + bodyH + 0.04, bodyL * 0.48);
    tail.rotation.x = 0.5;
    g.add(tail);
    g.position.set(pd.x, pd.y, pd.z);
    g.rotation.y = i * 1.1;
    root.add(g);
    pets.push({
      group: g,
      tail,
      head,
      homeX: pd.x,
      homeZ: pd.z,
      baseY: pd.y,
      yaw: i * 1.1,
      phase: i * 1.7,
      isCat: pd.isCat,
    });
  });

  // =========================================================================
  // 5. CHIMNEY SMOKE PLUMES (TEC-5 + HISTORIC PODIL / CENTER ROOFTOPS)
  // =========================================================================
  const puffTex = track(makeSoftPuffTexture());
  const smokeParticles: SmokeParticle[] = [];
  const addSmokePlume = (
    ox: number,
    oy: number,
    oz: number,
    count: number,
    startScale: number,
    endScale: number,
    riseSpeed: number,
    opacity: number,
  ) => {
    for (let i = 0; i < count; i++) {
      const sMat = track(
        new THREE.SpriteMaterial({
          map: puffTex,
          color: 0xe2e8f0,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
      const sp = new THREE.Sprite(sMat);
      sp.position.set(ox, oy, oz);
      root.add(sp);
      smokeParticles.push({
        sprite: sp,
        ox,
        oy,
        oz,
        age: (i / count) * 4.5,
        life: 4.5 + Math.random() * 1.5,
        driftX: 1.8 + Math.random() * 0.9,
        driftZ: -0.9 + Math.random() * 0.6,
        riseSpeed,
        startScale,
        endScale,
      });
    }
  };
  // Giant TEC-5 industrial plumes (exact chimney tops: 363, 75.5, -602 and 365, 47.5, -584)
  addSmokePlume(363, 75.6, -602, 10, 4.5, 22.0, 5.2, 0.45);
  addSmokePlume(365, 47.6, -584, 8, 3.2, 15.0, 4.2, 0.38);
  // Cozy winter chimney smoke across Podil, Center & Kontraktova
  [
    [-13.5, 13.5, 36.0],
    [13.5, 14.0, 77.5],
    [-15.5, 15.2, 148.0],
    [13.5, 13.8, 170.5],
    [-30.5, 14.5, -125.0],
    [13.5, 14.0, 221.0],
  ].forEach(([cx, cy, cz]) => addSmokePlume(cx, cy, cz, 4, 0.9, 4.2, 2.0, 0.28));

  // =========================================================================
  // 6. HIGH-ALTITUDE PASSING AIRPLANES WITH BLINKING NAV & STROBE LIGHTS
  // =========================================================================
  const skyPlanes: SkyPlaneEntry[] = [];
  const planeFuseGeo = track(new THREE.BoxGeometry(1.1, 0.9, 7.6));
  const planeWingGeo = track(new THREE.BoxGeometry(9.2, 0.22, 1.8));
  const planeTailGeo = track(new THREE.BoxGeometry(0.24, 1.8, 1.2));
  const trailGeo = track(new THREE.PlaneGeometry(0.55, 26));
  const trailMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const navRedMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const navGreenMat = track(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  const planeBodyMat = makeMat({ color: 0xf8fafc, roughness: 0.3, metalness: 0.5 });

  [
    { cx: 40, cz: -120, alt: 135, rx: 320, rz: 460, speed: 0.045, angle: 0.4 },
    { cx: -60, cz: -320, alt: 158, rx: 380, rz: 520, speed: -0.038, angle: 2.1 },
    { cx: 90, cz: 180, alt: 145, rx: 280, rz: 360, speed: 0.052, angle: 4.0 },
    { cx: -120, cz: -600, alt: 168, rx: 340, rz: 300, speed: -0.048, angle: 1.2 },
  ].forEach((cfg) => {
    const g = new THREE.Group();
    const fuse = new THREE.Mesh(planeFuseGeo, planeBodyMat);
    const wing = new THREE.Mesh(planeWingGeo, planeBodyMat);
    wing.position.set(0, -0.1, -0.3);
    const tail = new THREE.Mesh(planeTailGeo, planeBodyMat);
    tail.position.set(0, 1.0, 3.2);
    const navL = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 6, 6)), navRedMat);
    navL.position.set(-4.6, 0, -0.3);
    const navR = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 6, 6)), navGreenMat);
    navR.position.set(4.6, 0, -0.3);
    const strobeMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const strobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 6, 6)), strobeMat);
    strobe.position.set(0, 0.7, 0);
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.rotation.x = Math.PI * 0.5;
    trail.position.set(0, 0, 17);
    g.add(fuse, wing, tail, navL, navR, strobe, trail);
    root.add(g);
    skyPlanes.push({ group: g, strobeMat, ...cfg });
  });

  // =========================================================================
  // 7. LIVING STREET SCENES: MUSICIANS, COFFEE STEAM, BRAZIERS, SNOWBALL KIDS
  // =========================================================================
  const noteTex = track(makeNoteTexture());
  const musicians: MusicianSceneEntry[] = [];
  const makeSimpleNpc = (coatHex: number, hatHex: number, scale = 1.0) => {
    const g = new THREE.Group();
    const coatM = makeMat({ color: coatHex, roughness: 0.85 });
    const hatM = makeMat({ color: hatHex, roughness: 0.85 });
    const legL = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.65, 0.15)), pantsMat);
    legL.position.set(-0.11, 0.34, 0);
    const legR = legL.clone();
    legR.position.x = 0.11;
    const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.62, 0.27)), coatM);
    torso.position.y = 1.02;
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 8)), skinMat);
    head.position.y = 1.54;
    const hat = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6)), hatM);
    hat.position.y = 1.58;
    const armL = new THREE.Group();
    armL.position.set(-0.29, 1.3, 0);
    const aL = new THREE.Mesh(track(new THREE.BoxGeometry(0.13, 0.5, 0.13)), coatM);
    aL.position.y = -0.22;
    armL.add(aL);
    const armR = new THREE.Group();
    armR.position.set(0.29, 1.3, 0);
    const aR = new THREE.Mesh(track(new THREE.BoxGeometry(0.13, 0.5, 0.13)), coatM);
    aR.position.y = -0.22;
    armR.add(aR);
    g.add(legL, legR, torso, head, hat, armL, armR);
    g.scale.setScalar(scale);
    return { g, armL, armR };
  };

  [
    { x: -13.5, z: 224.5, y: 0, yaw: Math.PI * 0.5, coat: 0x7c2d12, hat: 0xfacc15 },   // Kontraktova
    { x: 14.5, z: -2.5, y: 0, yaw: Math.PI, coat: 0x1e3a8a, hat: 0xf43f5e },           // Poshtova
    { x: -12.0, z: -206.0, y: 0, yaw: Math.PI * 0.5, coat: 0x14532d, hat: 0xfde047 },  // Maidan
    { x: 43.0, z: 492.0, y: 0, yaw: -Math.PI * 0.5, coat: 0x581c87, hat: 0x38bdf8 },   // Obolon
  ].forEach((m, i) => {
    const mg = new THREE.Group();
    mg.position.set(m.x, m.y, m.z);
    mg.rotation.y = m.yaw;
    const npc = makeSimpleNpc(m.coat, m.hat, 1.0);
    // Acoustic guitar body + neck
    const gBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.48, 0.14)), woodMat);
    gBody.position.set(0.05, 0.96, -0.22);
    gBody.rotation.z = 0.25;
    const gNeck = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.52, 0.06)), darkMetalMat);
    gNeck.position.set(0.24, 1.32, -0.22);
    gNeck.rotation.z = 0.25;
    // Open guitar case with coins on ground
    const gCase = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.14, 0.44)), darkMetalMat);
    gCase.position.set(0, 0.07, -0.78);
    npc.g.add(gBody, gNeck);
    mg.add(npc.g, gCase);

    const noteSprites: THREE.Sprite[] = [];
    for (let n = 0; n < 3; n++) {
      const nMat = track(
        new THREE.SpriteMaterial({ map: noteTex, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      const ns = new THREE.Sprite(nMat);
      ns.scale.set(0.45, 0.45, 1);
      ns.position.set((n - 1) * 0.4, 2.0 + n * 0.35, -0.2);
      mg.add(ns);
      noteSprites.push(ns);
    }
    root.add(mg);
    musicians.push({ group: mg, body: npc.g, noteSprites, x: m.x, z: m.z, phase: i * 1.4 });
  });

  // Coffee / glintwein vendor steam clouds
  const vendorSteam: VendorSteamEntry[] = [];
  const cupCartGeo = track(new THREE.BoxGeometry(1.5, 1.0, 0.85));
  const cartMat = makeMat({ color: 0x7c2d12, roughness: 0.72 });
  [
    { x: 11.2, y: 0, z: -26.0 },     // Poshtova fair
    { x: -16.8, y: 0, z: 210.5 },    // Kontraktova
    { x: -6.0, y: 0, z: -186.0 },    // Maidan
    { x: -82.0, y: 0.14, z: -654.0 },// Ocean Plaza
    { x: -280.0, y: 0.1, z: -814.0 },// Respublika Park
  ].forEach((v, i) => {
    const cart = new THREE.Mesh(cupCartGeo, cartMat);
    cart.position.set(v.x, v.y + 0.5, v.z);
    const vendor = makeSimpleNpc(0x0f766e, 0xfef3c7, 0.98);
    vendor.g.position.set(v.x, v.y, v.z + 0.85);
    root.add(cart, vendor.g);
    const sprites: THREE.Sprite[] = [];
    for (let s = 0; s < 4; s++) {
      const sm = track(new THREE.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0.42, depthWrite: false }));
      const sp = new THREE.Sprite(sm);
      sp.position.set(v.x + (s - 1.5) * 0.18, v.y + 1.25, v.z);
      root.add(sp);
      sprites.push(sp);
    }
    vendorSteam.push({ sprites, x: v.x, y: v.y + 1.15, z: v.z, phase: i * 1.1 });
  });

  // Cozy winter braziers with friends gathered around warm flames
  const braziers: BrazierEntry[] = [];
  const fireMat = track(new THREE.MeshBasicMaterial({ color: 0xff8c1a }));
  const bowlGeo = track(new THREE.CylinderGeometry(0.65, 0.4, 0.55, 10));
  [
    { x: 14.5, y: 0, z: -18.5 },
    { x: -16.0, y: 0, z: 229.0 },
    { x: 44.0, y: 0, z: 506.0 },
    { x: -292.0, y: 0.1, z: -802.0 },
    { x: 334.0, y: 0.12, z: -210.0 },
  ].forEach((b, i) => {
    const bowl = new THREE.Mesh(bowlGeo, darkMetalMat);
    bowl.position.set(b.x, b.y + 0.28, b.z);
    const flame = new THREE.Mesh(track(new THREE.ConeGeometry(0.38, 0.72, 7)), fireMat);
    flame.position.set(b.x, b.y + 0.85, b.z);
    const glowMat = track(
      new THREE.SpriteMaterial({
        map: textures.lampHalo,
        color: 0xff9f43,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const lightGlow = new THREE.Sprite(glowMat);
    lightGlow.scale.set(3.2, 3.2, 1);
    lightGlow.position.set(b.x, b.y + 0.95, b.z);
    root.add(bowl, flame, lightGlow);

    // 3 friends standing around the warm brazier
    [0, 2.1, 4.2].forEach((ang, fi) => {
      const fr = makeSimpleNpc(fi === 0 ? 0x1e3a5f : fi === 1 ? 0x7f1d1d : 0x3f6212, fi === 1 ? 0xfde047 : 0x94a3b8, 0.98);
      fr.g.position.set(b.x + Math.cos(ang) * 1.45, b.y, b.z + Math.sin(ang) * 1.45);
      fr.g.lookAt(b.x, b.y, b.z);
      root.add(fr.g);
    });

    const sparks: THREE.Sprite[] = [];
    for (let k = 0; k < 3; k++) {
      const spM = track(new THREE.SpriteMaterial({ map: textures.lampHalo, color: 0xfde047, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      const sp = new THREE.Sprite(spM);
      sp.scale.set(0.22, 0.22, 1);
      root.add(sp);
      sparks.push(sp);
    }
    braziers.push({ flame, lightGlow, sparks, x: b.x, y: b.y + 0.9, z: b.z, phase: i * 1.3 });
  });

  // Kids playing snowballs (4 lively tossing pairs!)
  const snowballPairs: SnowballKidPair[] = [];
  const snowballGeo = track(new THREE.SphereGeometry(0.14, 8, 6));
  [
    { ax: 8.5, az: 17.5, bx: 15.5, bz: 17.5, y: 0 },
    { ax: -18.5, az: 218.5, bx: -10.5, bz: 218.5, y: 0 },
    { ax: 326, az: -224, bx: 332, bz: -224, y: 0.12 },
    { ax: -292, az: -818, bx: -284, bz: -818, y: 0.1 },
  ].forEach((kp, i) => {
    const a = makeSimpleNpc(0x2563eb, 0xef4444, 0.72);
    a.g.position.set(kp.ax, kp.y, kp.az);
    a.g.lookAt(kp.bx, kp.y, kp.bz);
    const b = makeSimpleNpc(0xdc2626, 0xfacc15, 0.72);
    b.g.position.set(kp.bx, kp.y, kp.bz);
    b.g.lookAt(kp.ax, kp.y, kp.az);
    const ball = new THREE.Mesh(snowballGeo, snowWhiteMat);
    root.add(a.g, b.g, ball);
    snowballPairs.push({
      kidA: a.g,
      kidB: b.g,
      armA: a.armR,
      armB: b.armR,
      ball,
      ax: kp.ax,
      az: kp.az,
      bx: kp.bx,
      bz: kp.bz,
      y: kp.y,
      phase: i * 1.2,
    });
  });

  // =========================================================================
  // 8. POOLED FOOTPRINTS & DUAL CAR TIRE TRACKS ON SNOW
  // =========================================================================
  const MAX_STEPS = 120;
  const MAX_TIRES = 120;
  const stepGeo = track(new THREE.PlaneGeometry(0.18, 0.34));
  stepGeo.rotateX(-Math.PI * 0.5);
  const tireGeo = track(new THREE.PlaneGeometry(0.28, 0.92));
  tireGeo.rotateX(-Math.PI * 0.5);

  const stepPool: SnowMark[] = [];
  for (let i = 0; i < MAX_STEPS; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(stepGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    stepPool.push({ mesh, mat, age: 99, life: 14 });
  }
  const tirePool: SnowMark[] = [];
  for (let i = 0; i < MAX_TIRES; i++) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: 0x64748b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(tireGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    tirePool.push({ mesh, mat, age: 99, life: 18 });
  }
  let stepIdx = 0;
  let tireIdx = 0;
  let stepDistAccum = 0;
  let stepLeft = true;
  let tireDistAccum = 0;
  const prevPlayerPos = new THREE.Vector3(999, 0, 999);
  const prevCarPos = new THREE.Vector3(999, 0, 999);
  let musicChimeCooldown = 0;

  markDynamic(
    ...birds.map((b) => b.group),
    ...pets.map((p) => p.group),
    ...smokeParticles.map((s) => s.sprite),
    ...skyPlanes.map((p) => p.group),
    ...musicians.map((m) => m.group),
    ...braziers.flatMap((br) => [br.flame, br.lightGlow, ...br.sparks]),
    ...snowballPairs.flatMap((kp) => [kp.ball, kp.armA, kp.armB]),
    ...stepPool.map((m) => m.mesh),
    ...tirePool.map((m) => m.mesh),
    ...vendorSteam.flatMap((v) => v.sprites),
  );
  scene.add(root);

  return {
    update: (
      dt,
      elapsedSec,
      playerPos,
      playerYaw,
      walkSpeed,
      carPos,
      carHeading,
      carSpeed,
      isDrivingCar,
      _isNightOrDusk,
      onNearMusician,
      scareBirdsTrigger = false,
    ) => {
      // 1. Sync pedestrian signal lights with 12s cycle
      for (let i = 0; i < pedSignals.length; i++) {
        const ps = pedSignals[i];
        const carPhase = getSyncedTrafficLight(elapsedSec, ps.phaseOffset);
        // Pedestrians walk safely when car phase is red!
        const walkOk = carPhase === 'red';
        ps.greenMat.emissiveIntensity = walkOk ? 2.8 : 0.1;
        ps.redMat.emissiveIntensity = walkOk ? 0.1 : 2.8;
      }

      // 2. Refresh departure boards
      for (let i = 0; i < departureBoards.length; i++) {
        redrawDepartureBoard(departureBoards[i], elapsedSec);
      }

      // 3. Reactive crow & pigeon flocks
      const scareOrigin = isDrivingCar ? carPos : playerPos;
      const scareRadius = scareBirdsTrigger ? 18 : isDrivingCar ? 13 : 8.5;
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const distPlayer = Math.hypot(b.x - scareOrigin.x, b.z - scareOrigin.z);
        if (!b.scared && distPlayer < scareRadius && scareOrigin.y < 10) {
          b.scared = true;
          b.scareTimer = 5.5 + (i % 4) * 1.1;
          const awayX = b.x - scareOrigin.x || 1;
          const awayZ = b.z - scareOrigin.z || 1;
          const alen = Math.hypot(awayX, awayZ) || 1;
          b.vx = (awayX / alen) * (5.2 + (i % 3) * 1.2);
          b.vz = (awayZ / alen) * (5.2 + (i % 3) * 1.2);
          b.vy = 4.2 + (i % 3) * 0.8;
        }
        if (b.scared) {
          b.scareTimer -= dt;
          b.flapPhase += dt * 18.0;
          const flap = Math.sin(b.flapPhase) * 0.78;
          b.wingL.rotation.z = flap;
          b.wingR.rotation.z = -flap;
          if (b.scareTimer > 1.8) {
            b.x += b.vx * dt;
            b.y = Math.min(b.homeY + 14.0, b.y + b.vy * dt);
            b.z += b.vz * dt;
            // gentle spiral arc
            const ang = Math.atan2(b.vx, b.vz) + dt * 0.85;
            const spd = Math.hypot(b.vx, b.vz);
            b.vx = Math.sin(ang) * spd;
            b.vz = Math.cos(ang) * spd;
            b.group.rotation.y = Math.atan2(-b.vx, -b.vz);
          } else {
            // Return smoothly home
            b.x = THREE.MathUtils.damp(b.x, b.homeX, 1.5, dt);
            b.y = THREE.MathUtils.damp(b.y, b.homeY, 1.6, dt);
            b.z = THREE.MathUtils.damp(b.z, b.homeZ, 1.5, dt);
            if (b.scareTimer <= 0 && b.y - b.homeY < 0.25) {
              b.scared = false;
              b.y = b.homeY;
              b.wingL.rotation.z = 0;
              b.wingR.rotation.z = 0;
            }
          }
          b.group.position.set(b.x, b.y, b.z);
        } else {
          // Gentle pecking idle motion on snow
          const peck = Math.sin(elapsedSec * 2.5 + b.flapPhase);
          b.group.position.y = b.homeY + (peck > 0.7 ? 0.04 : 0);
        }
      }

      // 4. Courtyard dogs & cats
      for (let i = 0; i < pets.length; i++) {
        const pt = pets[i];
        const dSq = (pt.homeX - playerPos.x) ** 2 + (pt.homeZ - playerPos.z) ** 2;
        pt.group.visible = dSq < 180 * 180;
        if (!pt.group.visible) continue;
        pt.tail.rotation.z = Math.sin(elapsedSec * (pt.isCat ? 2.4 : 8.5) + pt.phase) * (pt.isCat ? 0.25 : 0.45);
        pt.head.rotation.y = Math.sin(elapsedSec * 1.1 + pt.phase) * 0.28;
      }

      // 5. Chimney smoke plumes (TEC-5 + Podil rooftops)
      for (let i = 0; i < smokeParticles.length; i++) {
        const s = smokeParticles[i];
        s.age += dt;
        if (s.age >= s.life) s.age -= s.life;
        const maxDist = s.endScale >= 10 ? 900 : 220;
        const sdx = s.ox - playerPos.x;
        const sdz = s.oz - playerPos.z;
        const vis = sdx * sdx + sdz * sdz < maxDist * maxDist;
        s.sprite.visible = vis;
        if (!vis) continue;
        const t = s.age / s.life;
        const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, t);
        s.sprite.scale.set(sc, sc, 1);
        s.sprite.position.set(
          s.ox + s.driftX * t * s.life * 0.42 + Math.sin(elapsedSec + i) * 0.6 * t,
          s.oy + s.riseSpeed * s.age,
          s.oz + s.driftZ * t * s.life * 0.42,
        );
        (s.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.36;
      }

      // 6. High-altitude airplanes
      for (let i = 0; i < skyPlanes.length; i++) {
        const pl = skyPlanes[i];
        pl.angle += pl.speed * dt;
        const px = pl.cx + Math.cos(pl.angle) * pl.rx;
        const pz = pl.cz + Math.sin(pl.angle) * pl.rz;
        const tx = -Math.sin(pl.angle) * pl.rx * Math.sign(pl.speed);
        const tz = Math.cos(pl.angle) * pl.rz * Math.sign(pl.speed);
        pl.group.position.set(px, pl.alt, pz);
        pl.group.rotation.y = Math.atan2(-tx, -tz);
        const flash = ((elapsedSec * 1.8 + i * 0.4) % 1.0) < 0.1;
        pl.strobeMat.color.setHex(flash ? 0xffffff : 0x334155);
      }

      // 7. Street musicians + floating notes + gentle melody trigger
      musicChimeCooldown = Math.max(0, musicChimeCooldown - dt);
      for (let i = 0; i < musicians.length; i++) {
        const m = musicians[i];
        const dist = Math.hypot(m.x - playerPos.x, m.z - playerPos.z);
        m.group.visible = dist < 240;
        if (!m.group.visible) continue;
        m.body.rotation.z = Math.sin(elapsedSec * 2.4 + m.phase) * 0.06;
        for (let n = 0; n < m.noteSprites.length; n++) {
          const nt = ((elapsedSec * 0.55 + n * 0.33 + m.phase) % 1.0);
          const sp = m.noteSprites[n];
          sp.position.set((n - 1) * 0.35 + Math.sin(nt * 6) * 0.18, 1.9 + nt * 1.5, -0.2);
          (sp.material as THREE.SpriteMaterial).opacity = Math.sin(nt * Math.PI) * 0.92;
        }
        if (dist < 14 && musicChimeCooldown <= 0 && onNearMusician) {
          musicChimeCooldown = 3.6;
          onNearMusician();
        }
      }

      // 8. Coffee vendor steam
      for (let i = 0; i < vendorSteam.length; i++) {
        const v = vendorSteam[i];
        const vis = (v.x - playerPos.x) ** 2 + (v.z - playerPos.z) ** 2 < 160 * 160;
        for (let s = 0; s < v.sprites.length; s++) {
          const sp = v.sprites[s];
          sp.visible = vis;
          if (!vis) continue;
          const t = ((elapsedSec * 0.45 + s * 0.25 + v.phase) % 1.0);
          sp.position.set(v.x + Math.sin(elapsedSec * 1.5 + s) * 0.22, v.y + t * 1.4, v.z);
          const sc = 0.42 + t * 0.95;
          sp.scale.set(sc, sc, 1);
          (sp.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.38;
        }
      }

      // 9. Braziers flickering glow & embers
      for (let i = 0; i < braziers.length; i++) {
        const br = braziers[i];
        const bdx = br.x - playerPos.x;
        const bdz = br.z - playerPos.z;
        const bVis = bdx * bdx + bdz * bdz < 220 * 220;
        br.lightGlow.visible = bVis;
        for (let k = 0; k < br.sparks.length; k++) br.sparks[k].visible = bVis;
        if (!bVis) continue;
        const fl = 0.85 + Math.sin(elapsedSec * 11 + br.phase) * 0.16;
        br.flame.scale.set(fl, 0.9 + Math.cos(elapsedSec * 13 + br.phase) * 0.18, fl);
        const gs = 2.8 + Math.sin(elapsedSec * 8 + br.phase) * 0.4;
        br.lightGlow.scale.set(gs, gs, 1);
        for (let k = 0; k < br.sparks.length; k++) {
          const t = ((elapsedSec * 0.7 + k * 0.33 + br.phase) % 1.0);
          br.sparks[k].position.set(
            br.x + Math.sin(t * 9 + k) * 0.32,
            br.y + t * 2.1,
            br.z + Math.cos(t * 8 + k) * 0.28,
          );
          (br.sparks[k].material as THREE.SpriteMaterial).opacity = (1 - t) * 0.85;
        }
      }

      // 10. Kids tossing snowballs
      for (let i = 0; i < snowballPairs.length; i++) {
        const kp = snowballPairs[i];
        const kdx = kp.ax - playerPos.x;
        const kdz = kp.az - playerPos.z;
        const kVis = kdx * kdx + kdz * kdz < 220 * 220;
        kp.ball.visible = kVis;
        if (!kVis) continue;
        const cyc = ((elapsedSec * 0.55 + kp.phase) % 2.0);
        const forward = cyc < 1.0;
        const t = forward ? cyc : cyc - 1.0;
        kp.ball.position.set(
          THREE.MathUtils.lerp(forward ? kp.ax : kp.bx, forward ? kp.bx : kp.ax, t),
          kp.y + 1.0 + Math.sin(t * Math.PI) * 1.45,
          THREE.MathUtils.lerp(forward ? kp.az : kp.bz, forward ? kp.bz : kp.az, t),
        );
        kp.armA.rotation.x = forward && t < 0.25 ? -1.4 : -0.3;
        kp.armB.rotation.x = !forward && t < 0.25 ? -1.4 : -0.3;
      }

      // 11. Footprints & Dual Car Tire Tracks on snow
      if (!isDrivingCar && walkSpeed > 0.3 && playerPos.y < 28) {
        const moved = Math.hypot(playerPos.x - prevPlayerPos.x, playerPos.z - prevPlayerPos.z);
        if (moved < 8) {
          stepDistAccum += moved;
          if (stepDistAccum > 0.65) {
            stepDistAccum = 0;
            stepLeft = !stepLeft;
            const mark = stepPool[stepIdx];
            stepIdx = (stepIdx + 1) % MAX_STEPS;
            const rx = Math.cos(playerYaw) * (stepLeft ? -0.15 : 0.15);
            const rz = -Math.sin(playerYaw) * (stepLeft ? -0.15 : 0.15);
            const gy = groundHeightAt(playerPos.x + rx, playerPos.z + rz, playerPos.y);
            mark.mesh.position.set(playerPos.x + rx, gy + 0.045, playerPos.z + rz);
            mark.mesh.rotation.y = playerYaw;
            mark.age = 0;
            mark.mesh.visible = true;
          }
        }
      }
      prevPlayerPos.copy(playerPos);

      if (isDrivingCar && Math.abs(carSpeed) > 0.4) {
        const moved = Math.hypot(carPos.x - prevCarPos.x, carPos.z - prevCarPos.z);
        if (moved < 10) {
          tireDistAccum += moved;
          if (tireDistAccum > 0.85) {
            tireDistAccum = 0;
            [-0.86, 0.86].forEach((sideOffset) => {
              const mark = tirePool[tireIdx];
              tireIdx = (tireIdx + 1) % MAX_TIRES;
              const rx = Math.cos(carHeading) * sideOffset;
              const rz = -Math.sin(carHeading) * sideOffset;
              const gy = groundHeightAt(carPos.x + rx, carPos.z + rz, carPos.y);
              mark.mesh.position.set(carPos.x + rx, gy + 0.046, carPos.z + rz);
              mark.mesh.rotation.y = carHeading;
              mark.age = 0;
              mark.mesh.visible = true;
            });
          }
        }
      }
      prevCarPos.copy(carPos);

      for (let i = 0; i < MAX_STEPS; i++) {
        const m = stepPool[i];
        if (!m.mesh.visible) continue;
        m.age += dt;
        if (m.age >= m.life) {
          m.mesh.visible = false;
        } else {
          m.mat.opacity = (1 - m.age / m.life) * 0.34;
        }
      }
      for (let i = 0; i < MAX_TIRES; i++) {
        const m = tirePool[i];
        if (!m.mesh.visible) continue;
        m.age += dt;
        if (m.age >= m.life) {
          m.mesh.visible = false;
        } else {
          m.mat.opacity = (1 - m.age / m.life) * 0.38;
        }
      }
    },
    dispose: () => {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
