import * as THREE from 'three';
import type { DroneShowShape, MpGraffitiEntry } from '../multiplayer/mpClient';

export interface DroneAndMuralsController {
  setDroneShape: (shape: DroneShowShape) => void;
  getDroneShape: () => DroneShowShape;
  isNearGraffitiWall: (pos: THREE.Vector3) => boolean;
  getGraffitiWallAnchor: () => { x: number; y: number; z: number; normalX: number; normalZ: number };
  addGraffitiDecal: (entry: MpGraffitiEntry) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

const GRAFFITI_WALL_POS = new THREE.Vector3(66.0, 0, 27.6);
const DRONE_CENTER = new THREE.Vector3(92, 46, 0);

function sampleTextPoints(text: string, count: number): Array<[number, number]> {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(text, 128, 50);
  const data = ctx.getImageData(0, 0, 256, 96).data;
  const hits: Array<[number, number]> = [];
  for (let y = 0; y < 96; y += 3) {
    for (let x = 0; x < 256; x += 3) {
      if (data[(y * 256 + x) * 4] > 140) {
        hits.push([(x - 128) * 0.28, (48 - y) * 0.28]);
      }
    }
  }
  const out: Array<[number, number]> = [];
  if (hits.length === 0) return out;
  for (let i = 0; i < count; i++) {
    out.push(hits[Math.floor((i / count) * hits.length)]);
  }
  return out;
}

function buildDroneTargets(shape: DroneShowShape, count: number): Array<{ x: number; y: number; z: number; color: number }> {
  const res: Array<{ x: number; y: number; z: number; color: number }> = [];
  if (shape === 'heart') {
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3) * 1.15;
      const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 1.15;
      res.push({ x: 0, y: hy, z: hx, color: i % 3 === 0 ? 0xff99cc : 0xff2d75 });
    }
  } else if (shape === 'trident') {
    // Classic minimalist glowing Ukrainian Tryzub silhouette
    const strokes: Array<[number, number]> = [];
    for (let i = -14; i <= 14; i++) {
      strokes.push([0, i * 1.25]); // center spine
      if (i > -10) {
        strokes.push([-10.5, i * 1.15]); // left prong
        strokes.push([10.5, i * 1.15]); // right prong
      }
    }
    for (let i = -10; i <= 10; i++) {
      strokes.push([i * 1.05, -10.5]); // bottom bar
      strokes.push([i * 1.05, 0]); // cross loop bar
    }
    for (let i = 0; i < count; i++) {
      const [pz, py] = strokes[i % strokes.length];
      res.push({ x: 0, y: py, z: pz, color: i % 2 === 0 ? 0xffd60a : 0x38bdf8 });
    }
  } else if (shape === 'tree') {
    for (let i = 0; i < count; i++) {
      const f = i / count;
      const y = -16 + f * 34;
      const radius = Math.max(0.6, (1 - f) * 15.5);
      const angle = i * 2.399;
      res.push({
        x: Math.cos(angle) * radius * 0.45,
        y,
        z: Math.sin(angle) * radius,
        color: f > 0.92 ? 0xffd60a : i % 5 === 0 ? 0xff4d6d : 0x22c55e,
      });
    }
  } else if (shape === 'kyiv') {
    const pts = sampleTextPoints('КИЇВ', count);
    for (let i = 0; i < count; i++) {
      const [pz, py] = pts[i] || [0, 0];
      res.push({ x: 0, y: py, z: pz, color: py > 1 ? 0x38bdf8 : 0xffd60a });
    }
  } else {
    // Idle halo orbiting gently
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      res.push({
        x: Math.cos(a) * 18,
        y: Math.sin(a * 3) * 2.5,
        z: Math.sin(a) * 18,
        color: i % 2 === 0 ? 0x60a5fa : 0xfbbf24,
      });
    }
  }
  return res;
}

function makeMuralTexture(title: string, c1: string, c2: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Stylized geometric street-art composition
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(256, 230, 55 + i * 28, i * 0.4, i * 0.4 + Math.PI * 1.3);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.moveTo(110, 320);
  ctx.quadraticCurveTo(256, 120, 402, 260);
  ctx.quadraticCurveTo(280, 290, 110, 320);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 420, 512, 92);
  ctx.fillStyle = accent;
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 478);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGraffitiTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  // Spray paint splatters
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 36; i++) {
    ctx.beginPath();
    ctx.arc(70 + Math.random() * 372, 60 + Math.random() * 136, 4 + Math.random() * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 108px sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(text, 256, 132);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.fillText(text, 256, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildDroneShowAndMurals(scene: THREE.Scene): DroneAndMuralsController {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'DroneShowAndKyivMurals';

  // =========================================================================
  // 1. 100-DRONE LIGHT SHOW OVER DNIPRO
  // =========================================================================
  const DRONE_COUNT = 100;
  const droneGeo = track(new THREE.SphereGeometry(0.68, 8, 8));
  const droneMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    }),
  );
  const droneMesh = new THREE.InstancedMesh(droneGeo, droneMat, DRONE_COUNT);
  droneMesh.frustumCulled = false;

  let currentShape: DroneShowShape = 'idle';
  let targets = buildDroneTargets('idle', DRONE_COUNT);
  const curPos = targets.map((t) => new THREE.Vector3(DRONE_CENTER.x + t.x, DRONE_CENTER.y + t.y, DRONE_CENTER.z + t.z));
  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  for (let i = 0; i < DRONE_COUNT; i++) {
    dummy.position.copy(curPos[i]);
    dummy.updateMatrix();
    droneMesh.setMatrixAt(i, dummy.matrix);
    droneMesh.setColorAt(i, tempColor.setHex(targets[i].color));
  }
  droneMesh.instanceMatrix.needsUpdate = true;
  if (droneMesh.instanceColor) droneMesh.instanceColor.needsUpdate = true;
  root.add(droneMesh);

  // =========================================================================
  // 2. 4 LEGENDARY KYIV MURALS ON PODIL & ANDRIIVSKYI
  // =========================================================================
  const muralDefs = [
    { pos: [-16.2, 4.8, 38.0], rotY: Math.PI * 0.5, title: 'ПТИЦА НАД ДНЕПРОМ', c1: '#0f172a', c2: '#0284c7', acc: '#fbbf24' },
    { pos: [-16.2, 5.2, 74.0], rotY: Math.PI * 0.5, title: 'КАШТАНОВЫЙ ЗАКАТ', c1: '#4c1d95', c2: '#be123c', acc: '#fcd34d' },
    { pos: [2.8, 4.4, 148.0], rotY: -Math.PI * 0.5, title: 'КОСМИЧЕСКИЙ ПОДОЛ', c1: '#020617', c2: '#0f766e', acc: '#22e8ff' },
    { pos: [-29.0, 5.6, 56.0], rotY: Math.PI * 0.25, title: 'KYIV ART', c1: '#1e1b4b', c2: '#a21caf', acc: '#34d399' },
  ];
  for (const m of muralDefs) {
    const tex = track(makeMuralTexture(m.title, m.c1, m.c2, m.acc));
    const plane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(7.2, 6.4)),
      track(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })),
    );
    plane.position.set(m.pos[0], m.pos[1], m.pos[2]);
    plane.rotation.y = m.rotY;
    root.add(plane);
  }

  // =========================================================================
  // 3. INTERACTIVE GRAFFITI WALL (on Night Club Waterfront Pier north edge, facing south)
  // =========================================================================
  const wallMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 }));
  const wall = new THREE.Mesh(track(new THREE.BoxGeometry(12.2, 4.4, 0.6)), wallMat);
  wall.position.set(GRAFFITI_WALL_POS.x, 2.2, GRAFFITI_WALL_POS.z);
  wall.castShadow = true;
  wall.receiveShadow = true;
  const wallCap = new THREE.Mesh(
    track(new THREE.BoxGeometry(12.4, 0.22, 0.75)),
    track(new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.9 })),
  );
  wallCap.position.set(GRAFFITI_WALL_POS.x, 4.5, GRAFFITI_WALL_POS.z);
  root.add(wall, wallCap);

  const wallHeaderTex = track(makeGraffitiTexture('ART WALL', '#22e8ff'));
  const wallHeader = new THREE.Mesh(
    track(new THREE.PlaneGeometry(4.6, 1.9)),
    track(new THREE.MeshBasicMaterial({ map: wallHeaderTex, transparent: true, side: THREE.DoubleSide })),
  );
  wallHeader.position.set(GRAFFITI_WALL_POS.x, 3.3, GRAFFITI_WALL_POS.z + 0.34);
  root.add(wallHeader);

  const seenGraffitiIds = new Set<string>();
  const graffitiMeshes: THREE.Mesh[] = [];
  const decalGeo = track(new THREE.PlaneGeometry(2.6, 1.3));

  const addGraffitiDecal = (entry: MpGraffitiEntry) => {
    if (entry.id && seenGraffitiIds.has(entry.id)) return;
    if (entry.id) seenGraffitiIds.add(entry.id);
    const tex = makeGraffitiTexture(entry.text, entry.color);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const decal = new THREE.Mesh(decalGeo, mat);
    decal.position.set(entry.x + entry.normalX * 0.04, entry.y, entry.z + entry.normalZ * 0.04);
    decal.rotation.y = Math.atan2(entry.normalX, entry.normalZ);
    root.add(decal);
    graffitiMeshes.push(decal);
    if (graffitiMeshes.length > 35) {
      const old = graffitiMeshes.shift()!;
      root.remove(old);
      (old.material as THREE.MeshBasicMaterial).map?.dispose();
      (old.material as THREE.Material).dispose();
    }
  };

  scene.add(root);

  return {
    setDroneShape: (shape) => {
      currentShape = shape;
      targets = buildDroneTargets(shape, DRONE_COUNT);
      for (let i = 0; i < DRONE_COUNT; i++) {
        droneMesh.setColorAt(i, tempColor.setHex(targets[i].color));
      }
      if (droneMesh.instanceColor) droneMesh.instanceColor.needsUpdate = true;
    },
    getDroneShape: () => currentShape,
    isNearGraffitiWall: (pos) =>
      Math.hypot(pos.x - GRAFFITI_WALL_POS.x, pos.z - GRAFFITI_WALL_POS.z) < 9.5 &&
      Math.abs(pos.y) < 5.0,
    getGraffitiWallAnchor: () => ({
      x: GRAFFITI_WALL_POS.x + (Math.random() - 0.5) * 8.2,
      y: 1.55 + Math.random() * 1.45,
      z: GRAFFITI_WALL_POS.z + 0.34,
      normalX: 0,
      normalZ: 1,
    }),
    addGraffitiDecal,
    update: (dt, elapsed) => {
      const k = 1 - Math.exp(-2.8 * dt);
      const bobY = Math.sin(elapsed * 1.4) * 1.1;
      for (let i = 0; i < DRONE_COUNT; i++) {
        const t = targets[i];
        const tx =
          currentShape === 'idle'
            ? DRONE_CENTER.x + Math.cos(elapsed * 0.45 + (i / DRONE_COUNT) * Math.PI * 2) * 18
            : DRONE_CENTER.x + t.x;
        const tz =
          currentShape === 'idle'
            ? DRONE_CENTER.z + Math.sin(elapsed * 0.45 + (i / DRONE_COUNT) * Math.PI * 2) * 18
            : DRONE_CENTER.z + t.z;
        const ty = DRONE_CENTER.y + t.y + bobY;
        curPos[i].x += (tx - curPos[i].x) * k;
        curPos[i].y += (ty - curPos[i].y) * k;
        curPos[i].z += (tz - curPos[i].z) * k;
        const twinkle = 0.8 + 0.25 * Math.sin(elapsed * 5.0 + i * 0.7);
        dummy.position.copy(curPos[i]);
        dummy.scale.setScalar(twinkle);
        dummy.updateMatrix();
        droneMesh.setMatrixAt(i, dummy.matrix);
      }
      droneMesh.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      for (const d of graffitiMeshes) {
        root.remove(d);
        (d.material as THREE.MeshBasicMaterial).map?.dispose();
        (d.material as THREE.Material).dispose();
      }
      graffitiMeshes.length = 0;
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
