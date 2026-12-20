import * as THREE from 'three';
import type { MpPlayer, MpSnowballEvent } from '../multiplayer/mpClient';

const OUTFIT_COLORS: Record<string, number> = {
  navy: 0x1e3a8a,
  burgundy: 0x881337,
  emerald: 0x065f46,
  gold_parka: 0xd97706,
  emerald_parka: 0x047857,
  festive_crimson: 0xb91c1c,
};

const PAINT_COLORS: Record<string, number> = {
  navy: 0x1e3a8a,
  crimson: 0xb91c1c,
  pearl: 0xf1f5f9,
  emerald: 0x047857,
  amber: 0xd97706,
  violet: 0x6d28d9,
  obsidian: 0x0f172a,
};

function createNameplateSprite(name: string, score: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(score > 0 ? `${name} · ❄️${score}` : name, 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.set(0, 2.55, 0);
  sprite.renderOrder = 20;
  return sprite;
}

interface RemoteAvatarEntry {
  id: string;
  root: THREE.Group;
  personGroup: THREE.Group;
  carGroup: THREE.Group;
  carBodyMat: THREE.MeshStandardMaterial;
  coatMat: THREE.MeshStandardMaterial;
  nameSprite: THREE.Sprite;
  lastName: string;
  lastScore: number;
  targetPos: THREE.Vector3;
  targetYaw: number;
  mode: string;
  dancing: boolean;
  walkPhase: number;
}

interface ActiveSnowball {
  id: string;
  ownerId: string;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
}

export interface Multiplayer3DController {
  syncPlayers: (players: MpPlayer[], selfId: string | null) => void;
  spawnSnowball: (ev: MpSnowballEvent) => void;
  update: (
    dt: number,
    selfId: string | null,
    onHitRemote: (targetId: string) => void,
    onSnowPop?: (pos: THREE.Vector3) => void,
  ) => void;
  dispose: () => void;
}

export function createMultiplayer3D(scene: THREE.Scene): Multiplayer3DController {
  const root = new THREE.Group();
  root.name = 'MultiplayerActors';
  scene.add(root);

  const avatars = new Map<string, RemoteAvatarEntry>();
  const snowballs: ActiveSnowball[] = [];
  const seenSnowballIds = new Set<string>();

  const snowballGeo = new THREE.SphereGeometry(0.16, 10, 10);
  const snowballMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, metalness: 0.7, roughness: 0.15 });
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });

  const createAvatar = (p: MpPlayer): RemoteAvatarEntry => {
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);

    // On-foot winter avatar
    const person = new THREE.Group();
    const coatMat = new THREE.MeshStandardMaterial({
      color: OUTFIT_COLORS[p.outfit] ?? 0x0284c7,
      roughness: 0.75,
    });
    const legGeo = new THREE.BoxGeometry(0.19, 0.78, 0.2);
    const legL = new THREE.Mesh(legGeo, darkMat);
    legL.position.set(-0.14, 0.39, 0);
    const legR = new THREE.Mesh(legGeo, darkMat);
    legR.position.set(0.14, 0.39, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.78, 0.32), coatMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.21, 0.06, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8 }),
    );
    scarf.rotation.x = Math.PI * 0.5;
    scarf.position.y = 1.54;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), skinMat);
    head.position.y = 1.78;
    const beanie = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.24, 10), coatMat);
    beanie.position.y = 1.98;
    person.add(legL, legR, torso, scarf, head, beanie);

    // Remote convoy car
    const car = new THREE.Group();
    const carBodyMat = new THREE.MeshStandardMaterial({
      color: PAINT_COLORS[p.carPaintId] ?? 0x2563eb,
      roughness: 0.28,
      metalness: 0.65,
    });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.68, 4.1), carBodyMat);
    chassis.position.y = 0.62;
    chassis.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.62, 2.05), carBodyMat);
    cabin.position.set(0, 1.24, -0.15);
    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.42, 1.78), glassMat);
    windows.position.set(0, 1.24, -0.15);
    const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
    wGeo.rotateZ(Math.PI * 0.5);
    for (const wx of [-0.96, 0.96]) {
      for (const wz of [-1.22, 1.22]) {
        const w = new THREE.Mesh(wGeo, darkMat);
        w.position.set(wx, 0.32, wz);
        car.add(w);
      }
    }
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), hlMat);
    hlL.position.set(-0.62, 0.68, -2.06);
    const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), hlMat);
    hlR.position.set(0.62, 0.68, -2.06);
    car.add(chassis, cabin, windows, hlL, hlR);
    car.visible = p.mode === 'car';
    person.visible = p.mode !== 'car';

    const nameSprite = createNameplateSprite(p.name, p.snowballScore);
    g.add(person, car, nameSprite);
    root.add(g);

    return {
      id: p.id,
      root: g,
      personGroup: person,
      carGroup: car,
      carBodyMat,
      coatMat,
      nameSprite,
      lastName: p.name,
      lastScore: p.snowballScore,
      targetPos: new THREE.Vector3(p.x, p.y, p.z),
      targetYaw: p.yaw,
      mode: p.mode,
      dancing: Boolean(p.dancing),
      walkPhase: 0,
    };
  };

  return {
    syncPlayers: (players, selfId) => {
      const aliveIds = new Set<string>();
      for (const p of players) {
        if (selfId && p.id === selfId) continue;
        aliveIds.add(p.id);
        let entry = avatars.get(p.id);
        if (!entry) {
          entry = createAvatar(p);
          avatars.set(p.id, entry);
        }
        entry.targetPos.set(p.x, p.y, p.z);
        entry.targetYaw = p.yaw;
        entry.mode = p.mode;
        entry.dancing = Boolean(p.dancing);
        entry.personGroup.visible = p.mode !== 'car';
        entry.carGroup.visible = p.mode === 'car';
        entry.coatMat.color.setHex(OUTFIT_COLORS[p.outfit] ?? 0x0284c7);
        entry.carBodyMat.color.setHex(PAINT_COLORS[p.carPaintId] ?? 0x2563eb);
        if (entry.lastName !== p.name || entry.lastScore !== p.snowballScore) {
          entry.root.remove(entry.nameSprite);
          entry.nameSprite.material.map?.dispose();
          entry.nameSprite.material.dispose();
          entry.nameSprite = createNameplateSprite(p.name, p.snowballScore);
          entry.root.add(entry.nameSprite);
          entry.lastName = p.name;
          entry.lastScore = p.snowballScore;
        }
      }
      for (const [id, entry] of avatars.entries()) {
        if (!aliveIds.has(id)) {
          root.remove(entry.root);
          entry.nameSprite.material.map?.dispose();
          entry.nameSprite.material.dispose();
          entry.coatMat.dispose();
          entry.carBodyMat.dispose();
          avatars.delete(id);
        }
      }
    },

    spawnSnowball: (ev) => {
      if (ev.id && seenSnowballIds.has(ev.id)) return;
      if (ev.id) {
        seenSnowballIds.add(ev.id);
        if (seenSnowballIds.size > 200) {
          const first = seenSnowballIds.values().next().value;
          if (first) seenSnowballIds.delete(first);
        }
      }
      const mesh = new THREE.Mesh(snowballGeo, snowballMat);
      mesh.position.set(ev.x, ev.y, ev.z);
      root.add(mesh);
      snowballs.push({
        id: ev.id,
        ownerId: ev.ownerId,
        mesh,
        vel: new THREE.Vector3(ev.vx, ev.vy, ev.vz),
        age: 0,
      });
    },

    update: (dt, selfId, onHitRemote, onSnowPop) => {
      const damp = 1 - Math.exp(-10 * dt);
      for (const entry of avatars.values()) {
        const dx = entry.targetPos.x - entry.root.position.x;
        const dz = entry.targetPos.z - entry.root.position.z;
        const moving = Math.hypot(dx, dz) > 0.08;
        entry.root.position.lerp(entry.targetPos, damp);
        entry.root.rotation.y = THREE.MathUtils.lerp(entry.root.rotation.y, entry.targetYaw, damp);
        if (entry.dancing && entry.mode !== 'car') {
          entry.walkPhase += dt * 11.0;
          entry.personGroup.position.y = Math.abs(Math.sin(entry.walkPhase)) * 0.24;
          entry.root.rotation.y += dt * 1.6;
          entry.personGroup.children[0].rotation.x = Math.sin(entry.walkPhase) * 0.35;
          entry.personGroup.children[1].rotation.x = -Math.sin(entry.walkPhase) * 0.35;
        } else if (moving && entry.mode !== 'car') {
          entry.personGroup.position.y = 0;
          entry.walkPhase += dt * 9.5;
          entry.personGroup.children[0].rotation.x = Math.sin(entry.walkPhase) * 0.48;
          entry.personGroup.children[1].rotation.x = -Math.sin(entry.walkPhase) * 0.48;
        } else {
          entry.personGroup.position.y = 0;
          entry.personGroup.children[0].rotation.x *= 0.85;
          entry.personGroup.children[1].rotation.x *= 0.85;
        }
        entry.nameSprite.position.y = entry.mode === 'car' ? 2.45 : 2.55;
      }

      for (let i = snowballs.length - 1; i >= 0; i--) {
        const sb = snowballs[i];
        sb.age += dt;
        sb.vel.y -= 13.5 * dt;
        sb.mesh.position.addScaledVector(sb.vel, dt);

        let hit = false;
        if (selfId && sb.ownerId === selfId) {
          for (const entry of avatars.values()) {
            const dist = Math.hypot(
              sb.mesh.position.x - entry.root.position.x,
              sb.mesh.position.z - entry.root.position.z,
            );
            if (dist < 1.35 && Math.abs(sb.mesh.position.y - (entry.root.position.y + 1.1)) < 1.4) {
              hit = true;
              onHitRemote(entry.id);
              onSnowPop?.(sb.mesh.position.clone());
              break;
            }
          }
        }
        if (hit || sb.age > 3.2 || sb.mesh.position.y < -2.0) {
          if (!hit && sb.mesh.position.y < 0.25) {
            onSnowPop?.(sb.mesh.position.clone());
          }
          root.remove(sb.mesh);
          snowballs.splice(i, 1);
        }
      }
    },

    dispose: () => {
      for (const entry of avatars.values()) {
        root.remove(entry.root);
        entry.nameSprite.material.map?.dispose();
        entry.nameSprite.material.dispose();
        entry.coatMat.dispose();
        entry.carBodyMat.dispose();
      }
      avatars.clear();
      for (const sb of snowballs) root.remove(sb.mesh);
      snowballs.length = 0;
      snowballGeo.dispose();
      snowballMat.dispose();
      skinMat.dispose();
      darkMat.dispose();
      glassMat.dispose();
      hlMat.dispose();
      scene.remove(root);
    },
  };
}
