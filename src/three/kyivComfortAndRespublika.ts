import * as THREE from 'three';
import type { KyivTextureLibrary } from './textures';
import type { BoxCollider } from './worldTerrain';
import type { ShopZone } from './kyivLandmarks';
import type { BenchSpot, SharedArchitectureMats } from './maidanAndAndriivskyi';
import { createNpcPerson } from './faceBuilder';
import { markDynamic } from './sceneOptimizer';

export const COMFORT_TOWN_CENTER_X = 334;
export const COMFORT_TOWN_CENTER_Z = -218;
export const RESPUBLIKA_CENTER_X = -245;
export const RESPUBLIKA_CENTER_Z = -809;

export interface ComfortAndRespublikaRig {
  update: (dt: number, elapsedSec: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

function createSignTex(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  titleHex: string,
  subHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = titleHex;
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 48);
  ctx.fillStyle = subHex;
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 90);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createComfortFacadeTex(
  wallHex: string,
  trimHex: string,
  floors: number,
  cols: number,
  seed: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal stucco bands
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, 256, 10);
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 240, 256, 16);

  const cellW = 256 / cols;
  const cellH = 230 / floors;
  for (let r = 0; r < floors; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cellW + cellW * 0.2;
      const y = 10 + r * cellH + cellH * 0.18;
      const w = cellW * 0.6;
      const h = cellH * 0.56;
      const lit = (r * 7 + col * 11 + seed * 5) % 9 < 5;
      ctx.fillStyle = lit
        ? (r + col + seed) % 2 === 0
          ? '#fde68a'
          : '#fef3c7'
        : '#1e293b';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5, y);
      ctx.lineTo(x + w * 0.5, y + h);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function buildComfortAndRespublika(
  scene: THREE.Scene,
  textures: KyivTextureLibrary,
  colliders: BoxCollider[],
  shopZones: ShopZone[],
  benchSpots: BenchSpot[],
  mats: SharedArchitectureMats,
  registerLight: (
    x: number,
    y: number,
    z: number,
    color: number,
    duskIntensity: number,
    distance?: number,
    decay?: number,
    dayIntensity?: number,
  ) => void,
): ComfortAndRespublikaRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const makeMat = (p: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(p));

  const root = new THREE.Group();
  root.name = 'KyivComfortAndRespublika';

  const aniso = textures.snowGround.anisotropy || 4;
  const asphaltMat = makeMat({
    map: textures.asphaltClean,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.04,
    color: 0x475569,
    roughness: 0.9,
  });
  const whiteMat = makeMat({ color: 0xf1f5f9, roughness: 0.65 });
  const woodMat = makeMat({ map: textures.woodTimber, color: 0xb07a4f, roughness: 0.78 });
  const darkMetalMat = mats.darkIronMat;
  const greenGlassMat = makeMat({
    color: 0x6ee7b7,
    emissive: 0x10b981,
    emissiveIntensity: 0.14,
    transparent: true,
    opacity: 0.32,
    roughness: 0.12,
    metalness: 0.25,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const neonEmeraldMat = makeMat({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.45 });
  const neonAmberMat = makeMat({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.5 });
  const neonCoralMat = makeMat({ color: 0xfb7185, emissive: 0xf43f5e, emissiveIntensity: 1.4 });
  const pineMat = mats.pineGreenMat;
  const trunkMat = mats.trunkMat;
  const snowCapMat = mats.snowMat;

  const addPine = (x: number, y: number, z: number, scale = 1.0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const tr = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22 * scale, 0.3 * scale, 1.5 * scale, 7)), trunkMat);
    tr.position.y = 0.75 * scale;
    const c1 = new THREE.Mesh(track(new THREE.ConeGeometry(1.7 * scale, 2.5 * scale, 8)), pineMat);
    c1.position.y = 2.1 * scale;
    const c2 = new THREE.Mesh(track(new THREE.ConeGeometry(1.25 * scale, 2.1 * scale, 8)), pineMat);
    c2.position.y = 3.5 * scale;
    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.8 * scale, 0.9 * scale, 8)), snowCapMat);
    cap.position.y = 4.45 * scale;
    g.add(tr, c1, c2, cap);
    root.add(g);
  };

  const addLamp = (x: number, y: number, z: number) => {
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6)), darkMetalMat);
    pole.position.set(x, y + 2.6, z);
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 0.1, 0.1)), darkMetalMat);
    arm.position.set(x + 0.35, y + 5.1, z);
    const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 8, 8)), mats.lampBulbMat);
    bulb.position.set(x + 0.72, y + 4.95, z);
    root.add(pole, arm, bulb);
  };

  const addBench = (x: number, y: number, z: number, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    bg.rotation.y = rotY;
    const seat = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.12, 0.56)), woodMat);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.48, 0.1)), woodMat);
    back.position.set(0, 0.82, -0.23);
    [-0.85, 0.85].forEach((lx) => {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.48, 0.52)), darkMetalMat);
      leg.position.set(lx, 0.24, 0);
      bg.add(leg);
    });
    bg.add(seat, back);
    root.add(bg);
    benchSpots.push({ x, y, z, yaw: rotY });
  };

  // =========================================================================
  // 1. ЖК «КОМФОРТ ТАУН» (Left Bank, north of Osokorky: x: 274..394, z: -264..-172)
  //    Connected cleanly south along x = 300 boulevard to Osokorky!
  // =========================================================================
  const ctX = COMFORT_TOWN_CENTER_X; // 334
  const ctZ = COMFORT_TOWN_CENTER_Z; // -218

  // Base snow courtyard & pedestrian avenues
  const ctGround = new THREE.Mesh(track(new THREE.BoxGeometry(122, 0.18, 94)), mats.snowMat);
  ctGround.position.set(ctX, 0.0, ctZ);
  ctGround.receiveShadow = true;
  root.add(ctGround);

  // Connecting road straight south along x = 300 to Osokorky crossRoad1 (z: -298..-264)
  const ctRoadLink = new THREE.Mesh(track(new THREE.BoxGeometry(10.5, 0.16, 40)), asphaltMat);
  ctRoadLink.position.set(300, 0.04, -280);
  ctRoadLink.receiveShadow = true;
  root.add(ctRoadLink);

  // Inner tiled promenade cross (east-west & north-south)
  const ctWalkNS = new THREE.Mesh(track(new THREE.BoxGeometry(8.5, 0.14, 88)), mats.marbleFloorMat);
  ctWalkNS.position.set(ctX, 0.05, ctZ);
  ctWalkNS.receiveShadow = true;
  const ctWalkEW = new THREE.Mesh(track(new THREE.BoxGeometry(114, 0.14, 8.5)), mats.marbleFloorMat);
  ctWalkEW.position.set(ctX, 0.05, ctZ);
  ctWalkEW.receiveShadow = true;
  const ctEntryWalk = new THREE.Mesh(track(new THREE.BoxGeometry(10.5, 0.14, 34)), mats.marbleFloorMat);
  ctEntryWalk.position.set(300, 0.05, -248);
  ctEntryWalk.receiveShadow = true;
  // Perimeter courtyard walkways linking ALL 12 colorful houses directly to central cross & entry road
  const ctNorthWalk = new THREE.Mesh(track(new THREE.BoxGeometry(108, 0.12, 5.2)), mats.marbleFloorMat);
  ctNorthWalk.position.set(ctX, 0.045, -196);
  const ctSouthWalk = new THREE.Mesh(track(new THREE.BoxGeometry(108, 0.12, 5.2)), mats.marbleFloorMat);
  ctSouthWalk.position.set(ctX, 0.045, -240);
  const ctWestWalk = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 0.12, 52)), mats.marbleFloorMat);
  ctWestWalk.position.set(298, 0.045, -218);
  const ctEastWalk = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 0.12, 52)), mats.marbleFloorMat);
  ctEastWalk.position.set(370, 0.045, -218);
  ctNorthWalk.receiveShadow = true;
  ctSouthWalk.receiveShadow = true;
  ctWestWalk.receiveShadow = true;
  ctEastWalk.receiveShadow = true;
  root.add(ctWalkNS, ctWalkEW, ctEntryWalk, ctNorthWalk, ctSouthWalk, ctWestWalk, ctEastWalk);

  // Entry Welcome Arch facing south toward Osokorky (x = 300, z = -263.5)
  const archPostL = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 7.2, 1.1)), makeMat({ color: 0xf97316, roughness: 0.55 }));
  archPostL.position.set(294.2, 3.6, -263.5);
  const archPostR = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 7.2, 1.1)), makeMat({ color: 0x0ea5e9, roughness: 0.55 }));
  archPostR.position.set(305.8, 3.6, -263.5);
  const archTop = new THREE.Mesh(track(new THREE.BoxGeometry(13.2, 1.5, 1.3)), whiteMat);
  archTop.position.set(300, 7.3, -263.5);
  const ctSignTex = track(
    createSignTex('ЖК «КОМФОРТ ТАУН»', 'Кольоровий квартал · Лівий берег', '#0f172a', '#facc15', '#fef08a', '#bae6fd', aniso),
  );
  const ctSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(12.2, 2.2, 0.35)),
    makeMat({ map: ctSignTex, emissiveMap: ctSignTex, emissive: 0xffffff, emissiveIntensity: 0.55 }),
  );
  ctSign.position.set(300, 7.45, -264.2);
  root.add(archPostL, archPostR, archTop, ctSign);

  // 12 signature bright Lego-like pitched-roof Comfort Town apartment blocks!
  interface ColorBlockDef {
    x: number;
    z: number;
    w: number;
    d: number;
    floors: number;
    wall: string;
    roof: number;
    trim: string;
  }
  const ctBlocks: ColorBlockDef[] = [
    // North row (z = -188)
    { x: 290, z: -188, w: 20, d: 11, floors: 6, wall: '#facc15', roof: 0xd97706, trim: '#fef08a' },
    { x: 316, z: -188, w: 18, d: 11, floors: 5, wall: '#fb7185', roof: 0xbe123c, trim: '#fecdd3' },
    { x: 352, z: -188, w: 20, d: 11, floors: 7, wall: '#38bdf8', roof: 0x0369a1, trim: '#bae6fd' },
    { x: 378, z: -188, w: 18, d: 11, floors: 6, wall: '#34d399', roof: 0x047857, trim: '#a7f3d0' },
    // Middle flanks (z = -218, framing central square x: 316..352)
    { x: 288, z: -214, w: 12, d: 22, floors: 6, wall: '#fb923c', roof: 0xc2410c, trim: '#fed7aa' },
    { x: 306, z: -222, w: 11, d: 16, floors: 5, wall: '#e2e8f0', roof: 0x475569, trim: '#cbd5e1' },
    { x: 362, z: -214, w: 11, d: 18, floors: 6, wall: '#c084fc', roof: 0x7e22ce, trim: '#e9d5ff' },
    { x: 380, z: -220, w: 12, d: 22, floors: 7, wall: '#f472b6', roof: 0xbe185d, trim: '#fbcfe8' },
    // South row (z = -246, leaving open entry corridor around x = 300!)
    { x: 282, z: -246, w: 13, d: 11, floors: 5, wall: '#2dd4bf', roof: 0x0f766e, trim: '#99f6e4' },
    { x: 320, z: -248, w: 18, d: 11, floors: 6, wall: '#60a5fa', roof: 0x1d4ed8, trim: '#bfdbfe' },
    { x: 352, z: -248, w: 18, d: 11, floors: 5, wall: '#fde047', roof: 0xa16207, trim: '#fef9c3' },
    { x: 378, z: -246, w: 16, d: 11, floors: 6, wall: '#f87171', roof: 0x991b1b, trim: '#fecaca' },
  ];

  ctBlocks.forEach((b, i) => {
    const h = b.floors * 2.85;
    const fTex = track(createComfortFacadeTex(b.wall, b.trim, b.floors, Math.max(4, Math.round(b.w / 3.4)), i + 1, aniso));
    const body = new THREE.Mesh(
      track(new THREE.BoxGeometry(b.w, h, b.d)),
      makeMat({ map: fTex, roughness: 0.72 }),
    );
    body.position.set(b.x, h * 0.5 + 0.08, b.z);
    body.receiveShadow = true;

    // Signature Comfort Town sloped pitched roof + snow cap ridge
    const roofMat = makeMat({ color: b.roof, roughness: 0.55, metalness: 0.25 });
    const alongX = b.w >= b.d;
    const roofShape = new THREE.Shape();
    const span = alongX ? b.d : b.w;
    const len = alongX ? b.w + 0.8 : b.d + 0.8;
    const ridgeH = 2.8;
    roofShape.moveTo(-span * 0.54, 0);
    roofShape.lineTo(span * 0.54, 0);
    roofShape.lineTo(0, ridgeH);
    roofShape.closePath();
    const roofGeo = track(new THREE.ExtrudeGeometry(roofShape, { depth: len, bevelEnabled: false }));
    if (alongX) {
      roofGeo.rotateY(Math.PI * 0.5);
      roofGeo.translate(-len * 0.5, h + 0.08, 0);
    } else {
      roofGeo.translate(0, h + 0.08, -len * 0.5);
    }
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.position.set(b.x, 0, b.z);

    // Crisp bright roof cornice
    const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(b.w + 0.5, 0.35, b.d + 0.5)), whiteMat);
    cornice.position.set(b.x, h + 0.08, b.z);

    root.add(body, cornice, roofMesh);
    colliders.push({
      minX: b.x - b.w * 0.5 - 0.35,
      maxX: b.x + b.w * 0.5 + 0.35,
      minZ: b.z - b.d * 0.5 - 0.35,
      maxZ: b.z + b.d * 0.5 + 0.35,
      maxY: h + ridgeH,
    });
  });

  // Central Comfort Town Courtyard: glowing winter tree, benches & neighborhood cafe
  const ctTreeX = ctX;
  const ctTreeZ = ctZ;
  const ctTrunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.56, 2.4, 8)), trunkMat);
  ctTrunk.position.set(ctTreeX, 1.2, ctTreeZ);
  const ctT1 = new THREE.Mesh(track(new THREE.ConeGeometry(3.5, 4.4, 10)), pineMat);
  ctT1.position.set(ctTreeX, 3.6, ctTreeZ);
  const ctT2 = new THREE.Mesh(track(new THREE.ConeGeometry(2.6, 3.7, 10)), pineMat);
  ctT2.position.set(ctTreeX, 6.2, ctTreeZ);
  const ctT3 = new THREE.Mesh(track(new THREE.ConeGeometry(1.65, 2.9, 10)), pineMat);
  ctT3.position.set(ctTreeX, 8.4, ctTreeZ);
  const ctStar = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.55, 0)), neonAmberMat);
  ctStar.position.set(ctTreeX, 10.2, ctTreeZ);
  const ctRing = new THREE.Mesh(track(new THREE.TorusGeometry(3.9, 0.14, 8, 28)), neonEmeraldMat);
  ctRing.rotation.x = Math.PI * 0.5;
  ctRing.position.set(ctTreeX, 0.2, ctTreeZ);
  root.add(ctTrunk, ctT1, ctT2, ctT3, ctStar, ctRing);
  registerLight(ctTreeX, 5.2, ctTreeZ, 0xfde68a, 3.8, 34, 1.25, 0.4);

  // Cozy Comfort Bakery/Cafe kiosk at courtyard corner
  const ctCafeX = ctX + 10.5;
  const ctCafeZ = ctZ - 8.5;
  const ctCafe = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 3.6, 5.0)), makeMat({ color: 0xfef3c7, roughness: 0.65 }));
  ctCafe.position.set(ctCafeX, 1.88, ctCafeZ);
  const ctCafeRoof = new THREE.Mesh(track(new THREE.BoxGeometry(7.6, 0.55, 5.8)), makeMat({ color: 0x0f766e, roughness: 0.5 }));
  ctCafeRoof.position.set(ctCafeX, 3.9, ctCafeZ);
  const ctCafeWin = new THREE.Mesh(track(new THREE.BoxGeometry(4.8, 1.6, 0.15)), mats.warmGlassMat);
  ctCafeWin.position.set(ctCafeX, 1.75, ctCafeZ + 2.52);
  const ctCafeSignTex = track(createSignTex('КАВ\'ЯРНЯ', 'Какао · Круасани · Комфорт', '#064e3b', '#34d399', '#fef08a', '#ecfdf5', aniso));
  const ctCafeSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(5.6, 0.95, 0.22)),
    makeMat({ map: ctCafeSignTex, emissiveMap: ctCafeSignTex, emissive: 0xffffff, emissiveIntensity: 0.65 }),
  );
  ctCafeSign.position.set(ctCafeX, 3.35, ctCafeZ + 2.65);
  root.add(ctCafe, ctCafeRoof, ctCafeWin, ctCafeSign);
  colliders.push({
    minX: ctCafeX - 3.6,
    maxX: ctCafeX + 3.6,
    minZ: ctCafeZ - 2.7,
    maxZ: ctCafeZ + 2.7,
    maxY: 4.2,
  });
  shopZones.push({
    x: ctCafeX,
    y: 0.12,
    z: ctCafeZ + 4.4,
    radius: 4.0,
    info: {
      shopId: 'comfort_cafe',
      title: 'Кав\'ярня «Комфорт Таун»',
      cashierName: 'Бариста Оля',
      items: [
        { id: 'ct_cocoa', name: 'Зимове какао з маршмелоу', price: 70, hpRestore: 15, kind: 'drink' },
        { id: 'ct_croissant', name: 'Мигдалевий круасан', price: 85, hpRestore: 24, kind: 'food' },
      ],
    },
  });

  // Benches, pines & warm lamps in Comfort Town
  addBench(ctX - 6.0, 0.12, ctZ, Math.PI * 0.5);
  addBench(ctX + 6.0, 0.12, ctZ, -Math.PI * 0.5);
  addBench(ctX, 0.12, ctZ + 6.0, Math.PI);
  addBench(ctX, 0.12, ctZ - 6.0, 0);
  [[282, -200], [296, -205], [326, -206], [344, -206], [368, -200], [386, -200], [326, -232], [344, -232], [292, -256], [312, -256]].forEach(([px, pz], idx) => {
    addPine(px, 0.08, pz, 0.95 + (idx % 3) * 0.16);
  });
  [[294, -236], [306, -236], [ctX - 9, ctZ + 9], [ctX + 9, ctZ + 9], [ctX - 9, ctZ - 9], [ctX + 12, ctZ - 2]].forEach(([lx, lz]) => {
    addLamp(lx, 0.1, lz);
  });
  registerLight(300, 5.5, -264, 0xfef3c7, 3.0, 28, 1.25, 0.3);

  // =========================================================================
  // 2. ТРЦ «RESPUBLIKA PARK» (near Nastya's ЖК «Веселка», x: -286..-204, z: -844..-774)
  //    32m wide snowy boulevard connects East Entrance directly to ЖК «Веселка»!
  // =========================================================================
  const rpX = RESPUBLIKA_CENTER_X; // -245
  const rpZ = RESPUBLIKA_CENTER_Z; // -809

  // Ground apron + parking lot + connecting boulevard to Nastya's ЖК (distinct Y heights to prevent any z-fighting!)
  const rpPlaza = new THREE.Mesh(track(new THREE.BoxGeometry(92, 0.18, 86)), mats.marbleFloorMat);
  rpPlaza.position.set(rpX, 0.0, rpZ); // top y = 0.090
  rpPlaza.receiveShadow = true;
  const rpBoulevard = new THREE.Mesh(track(new THREE.BoxGeometry(36, 0.16, 18)), asphaltMat);
  rpBoulevard.position.set(-188, 0.014, -809); // top y = 0.094 (under rpBypassNS)
  rpBoulevard.receiveShadow = true;
  const rpCross = new THREE.Mesh(track(new THREE.BoxGeometry(36, 0.14, 7.6)), mats.marbleFloorMat);
  rpCross.position.set(-188, 0.06, -809); // top y = 0.130 (clean above roads & sidewalks)
  rpCross.receiveShadow = true;
  root.add(rpPlaza, rpBoulevard, rpCross);

  // Subtle emerald walkway edge trims flanking the crosswalk between ЖК «Веселка» West Gate & mall entrance
  const edgeTrimEN = new THREE.Mesh(track(new THREE.BoxGeometry(17, 0.06, 0.28)), neonEmeraldMat);
  edgeTrimEN.position.set(-178.5, 0.14, -805.1);
  const edgeTrimES = edgeTrimEN.clone();
  edgeTrimES.position.z = -812.9;
  const edgeTrimWN = new THREE.Mesh(track(new THREE.BoxGeometry(10, 0.06, 0.28)), neonEmeraldMat);
  edgeTrimWN.position.set(-206, 0.14, -805.1);
  const edgeTrimWS = edgeTrimWN.clone();
  edgeTrimWS.position.z = -812.9;
  root.add(edgeTrimEN, edgeTrimES, edgeTrimWN, edgeTrimWS);

  // Outer city bypass roads: cleanly trimmed flush at rpWestAve & strictly separated Y tops (zero stubs or z-fighting!)
  const rpBypassEW = new THREE.Mesh(track(new THREE.BoxGeometry(171.5, 0.16, 12)), asphaltMat);
  rpBypassEW.position.set(-205.75, 0.02, -742); // top y = 0.100, x: -291.5..-120, z: -748..-736
  rpBypassEW.receiveShadow = true;
  const rpBypassNS = new THREE.Mesh(track(new THREE.BoxGeometry(12, 0.16, 114.5)), asphaltMat);
  rpBypassNS.position.set(-194, 0.026, -805.25); // top y = 0.106, z: -862.5..-748 (trimmed clear of EW & South)
  rpBypassNS.receiveShadow = true;
  const rpBypassSidewalkEW = new THREE.Mesh(track(new THREE.BoxGeometry(168, 0.14, 3.2)), mats.marbleFloorMat);
  rpBypassSidewalkEW.position.set(-205, 0.048, -749.2); // top y = 0.118, z: -750.8..-747.6
  rpBypassSidewalkEW.receiveShadow = true;
  const rpBypassSidewalkNS = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.14, 111.7)), mats.marbleFloorMat);
  rpBypassSidewalkNS.position.set(-186.6, 0.054, -806.65); // top y = 0.124, z: -862.5..-750.8 (zero overlap with EW sidewalk!)
  rpBypassSidewalkNS.receiveShadow = true;
  // West avenue shifted cleanly east of Roller Coaster arch/stairs (x: -289.5..-281.5, clear of coaster x<=-292.9 & mall x>=-278!)
  const rpWestAve = new THREE.Mesh(track(new THREE.BoxGeometry(8.0, 0.16, 114.5)), asphaltMat);
  rpWestAve.position.set(-285.5, 0.026, -805.25); // top y = 0.106, z: -862.5..-748
  rpWestAve.receiveShadow = true;
  // Pedestrian marble crosswalk cleanly spanning from Respublika west side (-278) over rpWestAve straight to Coaster arch (-293.5)
  const rpCoasterLink = new THREE.Mesh(track(new THREE.BoxGeometry(16, 0.15, 9.2)), mats.marbleFloorMat);
  rpCoasterLink.position.set(-286.0, 0.061, -809); // top y = 0.136
  rpCoasterLink.receiveShadow = true;
  // South edge bypass link closing flush from rpWestAve (-289.5) to southBlvd (-184)
  const rpSouthLink = new THREE.Mesh(track(new THREE.BoxGeometry(105.5, 0.16, 11)), asphaltMat);
  rpSouthLink.position.set(-236.75, 0.018, -868); // top y = 0.098, x: -289.5..-184
  rpSouthLink.receiveShadow = true;
  root.add(rpBypassEW, rpBypassNS, rpBypassSidewalkEW, rpBypassSidewalkNS, rpWestAve, rpCoasterLink, rpSouthLink);

  // Crosswalk stripes across the N-S road right in front of the East entrance walkway
  for (let i = 0; i < 4; i++) {
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.03, 0.85)), whiteMat);
    stripe.position.set(-198.2 + i * 2.8, 0.115, -809);
    root.add(stripe);
  }

  // Directional glowing road sign at the turn from Ocean Plaza / ЖК «Веселка» north boulevard
  const dirPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.16, 5.2, 8)), darkMetalMat);
  dirPole.position.set(-133.5, 2.6, -749.2);
  const dirSignTex = track(
    createSignTex('ТРЦ «RESPUBLIKA PARK»', '← ПРЯМО ПО ПРОСПЕКТУ · 80 М', '#064e3b', '#34d399', '#ffffff', '#a7f3d0', aniso),
  );
  const dirBoard = new THREE.Mesh(
    track(new THREE.BoxGeometry(7.2, 1.5, 0.24)),
    makeMat({ map: dirSignTex, emissiveMap: dirSignTex, emissive: 0xffffff, emissiveIntensity: 0.65 }),
  );
  dirBoard.position.set(-133.5, 4.9, -749.2);
  root.add(dirPole, dirBoard);

  // Main walkable 2-level glass oasis hall (x: -278..-212 (66m), z: -836..-782 (54m), height 12.2m)
  const rpW = 66;
  const rpD = 54;
  const rpH = 12.2;

  const rpFloor = new THREE.Mesh(track(new THREE.BoxGeometry(rpW, 0.24, rpD)), mats.marbleFloorMat);
  rpFloor.position.set(rpX, 0.1, rpZ);
  rpFloor.receiveShadow = true;
  const rpRoof = new THREE.Mesh(track(new THREE.BoxGeometry(rpW + 2.4, 0.9, rpD + 2.4)), whiteMat);
  rpRoof.position.set(rpX, rpH + 0.3, rpZ);
  const rpSkylight = new THREE.Mesh(track(new THREE.BoxGeometry(rpW - 18, 0.35, rpD - 18)), greenGlassMat);
  rpSkylight.position.set(rpX, rpH + 0.85, rpZ);
  const rpRoofTrim = new THREE.Mesh(track(new THREE.BoxGeometry(rpW + 2.8, 0.45, rpD + 2.8)), neonEmeraldMat);
  rpRoofTrim.position.set(rpX, rpH - 0.12, rpZ);
  root.add(rpFloor, rpRoof, rpSkylight, rpRoofTrim);

  // Signature wooden wave canopy extending over the East Main Entrance facing Nastya's ЖК
  const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(9.0, 0.75, 28.0)), woodMat);
  canopy.position.set(rpX + rpW * 0.5 + 4.2, 6.2, rpZ);
  const canopyTrim = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, 0.25, 28.2)), neonEmeraldMat);
  canopyTrim.position.set(rpX + rpW * 0.5 + 4.2, 6.62, rpZ);
  root.add(canopy, canopyTrim);

  // Exterior walls (wide open East doorway: z: -817..-801, 16m wide!)
  const rpWallW = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, rpH, rpD)), whiteMat);
  rpWallW.position.set(rpX - rpW * 0.5, rpH * 0.5 + 0.1, rpZ);
  const rpWallN = new THREE.Mesh(track(new THREE.BoxGeometry(rpW, rpH, 0.6)), greenGlassMat);
  rpWallN.position.set(rpX, rpH * 0.5 + 0.1, rpZ + rpD * 0.5);
  const rpWallS = rpWallN.clone();
  rpWallS.position.z = rpZ - rpD * 0.5;
  const rpWallEN = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, rpH, 19)), greenGlassMat);
  rpWallEN.position.set(rpX + rpW * 0.5, rpH * 0.5 + 0.1, rpZ + 17.5);
  const rpWallES = rpWallEN.clone();
  rpWallES.position.z = rpZ - 17.5;
  const rpWallETop = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 5.8, 16)), greenGlassMat);
  rpWallETop.position.set(rpX + rpW * 0.5, rpH - 2.9 + 0.1, rpZ);
  root.add(rpWallW, rpWallN, rpWallS, rpWallEN, rpWallES, rpWallETop);

  // Decorative bright architectural ribs around entrance & corners
  [-rpD * 0.5, -8.2, 8.2, rpD * 0.5].forEach((oz) => {
    const col = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, rpH + 0.6, 1.1)), whiteMat);
    col.position.set(rpX + rpW * 0.5, rpH * 0.5, rpZ + oz);
    root.add(col);
  });

  // Wall colliders leaving the wide East entrance (z: -817..-801) completely open!
  colliders.push(
    { minX: rpX - rpW * 0.5 - 0.5, maxX: rpX - rpW * 0.5 + 0.5, minZ: rpZ - rpD * 0.5, maxZ: rpZ + rpD * 0.5, maxY: rpH },
    { minX: rpX - rpW * 0.5, maxX: rpX + rpW * 0.5, minZ: rpZ + rpD * 0.5 - 0.5, maxZ: rpZ + rpD * 0.5 + 0.5, maxY: rpH },
    { minX: rpX - rpW * 0.5, maxX: rpX + rpW * 0.5, minZ: rpZ - rpD * 0.5 - 0.5, maxZ: rpZ - rpD * 0.5 + 0.5, maxY: rpH },
    { minX: rpX + rpW * 0.5 - 0.5, maxX: rpX + rpW * 0.5 + 0.5, minZ: rpZ + 8.0, maxZ: rpZ + rpD * 0.5, maxY: rpH },
    { minX: rpX + rpW * 0.5 - 0.5, maxX: rpX + rpW * 0.5 + 0.5, minZ: rpZ - rpD * 0.5, maxZ: rpZ - 8.0, maxY: rpH },
  );

  // Iconic glowing façade sign facing East toward Nastya's ЖК!
  const rpSignTex = track(
    createSignTex('ТРЦ «RESPUBLIKA PARK»', 'Оазис · Neopolis · Фудкорт · Кіно', '#064e3b', '#34d399', '#ffffff', '#a7f3d0', aniso),
  );
  const rpSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.45, 3.0, 22.0)),
    makeMat({ map: rpSignTex, emissiveMap: rpSignTex, emissive: 0xffffff, emissiveIntensity: 0.72 }),
  );
  rpSign.position.set(rpX + rpW * 0.5 + 0.5, 9.6, rpZ);
  root.add(rpSign);

  // Indoor Oasis Park Centerpiece: glowing fountain ring + lush indoor oasis pines
  const oasisBase = new THREE.Mesh(track(new THREE.CylinderGeometry(5.6, 6.0, 0.55, 24)), woodMat);
  oasisBase.position.set(rpX, 0.38, rpZ);
  const oasisRing = new THREE.Mesh(track(new THREE.CylinderGeometry(4.6, 4.6, 0.25, 24)), neonEmeraldMat);
  oasisRing.position.set(rpX, 0.72, rpZ);
  root.add(oasisBase, oasisRing);
  [[-10, -10], [10, -10], [-10, 10], [10, 10], [0, -15], [0, 15], [-16, 0]].forEach(([ox, oz], idx) => {
    addPine(rpX + ox, 0.22, rpZ + oz, 1.05 + (idx % 3) * 0.2);
  });
  registerLight(rpX, 8.2, rpZ, 0xd1fae5, 4.6, 44, 1.15, 0.8);
  registerLight(rpX + 26, 6.2, rpZ, 0xfef3c7, 3.8, 36, 1.2, 0.6);

  // Signature Indoor NEOPOLIS Mini Roller-Coaster loop overhead!
  const coasterPts: THREE.Vector3[] = [];
  const coasterSegs = 40;
  for (let i = 0; i < coasterSegs; i++) {
    const a = (i / coasterSegs) * Math.PI * 2;
    const rx = 20.5;
    const rz = 15.5;
    const y = 6.8 + Math.sin(a * 2) * 1.9;
    coasterPts.push(new THREE.Vector3(rpX + Math.cos(a) * rx, y, rpZ + Math.sin(a) * rz));
  }
  const coasterCurve = new THREE.CatmullRomCurve3(coasterPts, true);
  const trackGeo = track(new THREE.TubeGeometry(coasterCurve, 72, 0.22, 8, true));
  const trackMesh = new THREE.Mesh(trackGeo, neonCoralMat);
  root.add(trackMesh);
  // Coaster support columns (offset by 1/16 turn so no pole stands in the east entrance center!)
  for (let i = 0; i < 8; i++) {
    const pt = coasterCurve.getPoint(((i + 0.5) / 8) % 1);
    const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, pt.y, 7)), darkMetalMat);
    col.position.set(pt.x, pt.y * 0.5, pt.z);
    root.add(col);
  }
  // Animated colorful coaster train (markDynamic!)
  const coasterCar = new THREE.Group();
  const cBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.9, 1.3)), neonAmberMat);
  cBody.position.y = 0.55;
  const cNose = new THREE.Mesh(track(new THREE.SphereGeometry(0.62, 10, 8)), neonCoralMat);
  cNose.position.set(1.25, 0.55, 0);
  coasterCar.add(cBody, cNose);
  root.add(coasterCar);

  // Indoor Food Court Counter (North interior) + Shop NPC
  const fcX = rpX - 4;
  const fcZ = rpZ + 20.5;
  const fcCounter = new THREE.Mesh(track(new THREE.BoxGeometry(11.0, 1.2, 2.2)), woodMat);
  fcCounter.position.set(fcX, 0.82, fcZ);
  const fcSignTex = track(createSignTex('ФУДКОРТ · ОАЗИС', 'Бургери · Рамен · Лимонади', '#0f172a', '#f59e0b', '#fef08a', '#ffffff', aniso));
  const fcSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(9.6, 1.4, 0.24)),
    makeMat({ map: fcSignTex, emissiveMap: fcSignTex, emissive: 0xffffff, emissiveIntensity: 0.72 }),
  );
  fcSign.position.set(fcX, 4.2, fcZ - 0.5);
  const fcVendor = createNpcPerson({ coatColor: 0x059669, hatColor: 0xfde047, yaw: Math.PI });
  fcVendor.group.position.set(fcX, 0.22, fcZ + 1.9);
  disposables.push(fcVendor);
  root.add(fcCounter, fcSign, fcVendor.group);
  shopZones.push({
    x: fcX,
    y: 0.22,
    z: fcZ - 2.6,
    radius: 4.5,
    info: {
      shopId: 'respublika_foodcourt',
      title: 'Фудкорт «Respublika Park»',
      cashierName: 'Шеф Максим',
      items: [
        { id: 'rp_ramen', name: 'Пряний зимовий рамен', price: 145, hpRestore: 36, kind: 'food' },
        { id: 'rp_burger', name: 'Крафтовий бургер з сиром', price: 130, hpRestore: 32, kind: 'food' },
        { id: 'rp_matcha', name: 'Гарячий матча-лате', price: 85, hpRestore: 14, kind: 'drink' },
      ],
    },
  });

  // Indoor Gift & Boutique Counter (South interior) + Shop NPC
  const btX = rpX - 4;
  const btZ = rpZ - 20.5;
  const btCounter = new THREE.Mesh(track(new THREE.BoxGeometry(10.0, 1.2, 2.0)), whiteMat);
  btCounter.position.set(btX, 0.82, btZ);
  const btSignTex = track(createSignTex('RESPUBLIKA BOUTIQUE', 'Подарунки · Зимовий одяг', '#3b0764', '#f472b6', '#ffffff', '#fbcfe8', aniso));
  const btSign = new THREE.Mesh(
    track(new THREE.BoxGeometry(9.0, 1.4, 0.24)),
    makeMat({ map: btSignTex, emissiveMap: btSignTex, emissive: 0xffffff, emissiveIntensity: 0.72 }),
  );
  btSign.position.set(btX, 4.2, btZ + 0.5);
  const btVendor = createNpcPerson({ coatColor: 0xbe185d, hatColor: 0xffffff, yaw: 0 });
  btVendor.group.position.set(btX, 0.22, btZ - 1.8);
  disposables.push(btVendor);
  root.add(btCounter, btSign, btVendor.group);
  shopZones.push({
    x: btX,
    y: 0.22,
    z: btZ + 2.6,
    radius: 4.5,
    info: {
      shopId: 'respublika_boutique',
      title: 'Бутик «Respublika Park»',
      cashierName: 'Консультант Іра',
      items: [
        { id: 'rp_macarons', name: 'Коробка макарунів', price: 110, hpRestore: 18, kind: 'food' },
        { id: 'rp_tea', name: 'Фруктовий чай з малиною', price: 65, hpRestore: 12, kind: 'drink' },
      ],
    },
  });

  // Outdoor landscaped plaza pines, benches & lamps along boulevard toward ЖК «Веселка»
  addBench(rpX + rpW * 0.5 + 5.5, 0.1, rpZ - 10, Math.PI * 0.5);
  addBench(rpX + rpW * 0.5 + 5.5, 0.1, rpZ + 10, Math.PI * 0.5);
  addBench(rpX - 6, 0.22, rpZ - 6, 0);
  addBench(rpX + 6, 0.22, rpZ + 6, Math.PI);
  [[-204, -824], [-204, -792], [-180, -823], [-180, -794], [-282, -838], [-282, -780]].forEach(([px, pz], idx) => {
    addPine(px, 0.08, pz, 1.0 + (idx % 2) * 0.2);
  });
  [[-202, -818], [-202, -800], [-185, -818], [-185, -799], [-174, -818], [-174, -800], [-185, -782], [-185, -764], [-172, -750], [-152, -750]].forEach(([lx, lz]) => {
    addLamp(lx, 0.1, lz);
  });

  markDynamic(ctStar, coasterCar);
  scene.add(root);

  const _coasterPos = new THREE.Vector3();
  const _coasterTan = new THREE.Vector3();

  return {
    update: (_dt, elapsedSec, playerPos) => {
      // Gentle spinning star atop Comfort Town tree
      if (playerPos.x > 160 && playerPos.z < -60) {
        ctStar.rotation.y = elapsedSec * 1.1;
      }
      // Animated Neopolis indoor roller-coaster car looping inside Respublika Park
      if (playerPos.x < -100 && playerPos.z < -640) {
        const u = (elapsedSec * 0.09) % 1;
        coasterCurve.getPointAt(u, _coasterPos);
        coasterCurve.getTangentAt(u, _coasterTan);
        coasterCar.position.copy(_coasterPos);
        coasterCar.rotation.y = Math.atan2(-_coasterTan.z, _coasterTan.x);
        coasterCar.rotation.z = Math.asin(THREE.MathUtils.clamp(_coasterTan.y, -0.5, 0.5));
      }
    },
    dispose: () => {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
