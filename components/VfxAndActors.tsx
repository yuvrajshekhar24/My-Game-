import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {FRUITS, SWORDS} from '../data/worldData';
import {FactionId, FruitId, HotbarSlot, RaceId, SwordId} from '../types';
import {HumanoidCharacter} from './HumanoidCharacter';

export const MAX_PROJECTILES = 32;
export const MAX_PARTICLES = 140;
export const MAX_SHOCKWAVES = 16;
export const MAX_ABILITY_LIGHTS = 12;
export const MAX_SLASH_ARCS = 12;

export interface PooledProjectile {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
  damage: number;
  source: 'player' | 'enemy' | 'cannon';
  aoeRadius: number;
  isFruit: boolean;
  isSword: boolean;
  isGun: boolean;
}

export interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

export interface PooledShockwave {
  active: boolean;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  maxRadius: number;
  color: string;
}

export interface PooledLight {
  active: boolean;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  intensity: number;
  color: string;
}

export interface PooledSlashArc {
  active: boolean;
  x: number;
  y: number;
  z: number;
  rotY: number;
  tiltZ: number;
  scale: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface AnimeHeroVisualProps {
  faction: FactionId;
  race: RaceId;
  locomotion: 'idle' | 'walk' | 'run' | 'action' | 'jump' | 'fall' | 'dash' | 'swim';
  comboStep: number;
  equippedSlot: HotbarSlot;
  equippedSword: SwordId;
  activeFruit: FruitId | null;
  busoActive: boolean;
  busoStage: number;
  kenActive: boolean;
  transformKind: 'none' | 'buddha' | 'dragon' | 'kitsune';
  kitsuneTails: number;
  controlRoomActive: boolean;
}

export const AnimeHeroVisual = forwardRef<THREE.Group, AnimeHeroVisualProps>(
  function AnimeHeroVisual(
    {
      faction,
      race,
      locomotion,
      comboStep,
      equippedSlot,
      equippedSword,
      activeFruit,
      busoActive,
      busoStage,
      kenActive,
      transformKind,
      kitsuneTails,
      controlRoomActive,
    },
    ref,
  ) {
  const dragonBodyRef = useRef<THREE.Group>(null);
  const tailGroupRef = useRef<THREE.Group>(null);
  const roomRef = useRef<THREE.Mesh>(null);

  const clothesColor =
    busoActive && busoStage >= 3
      ? '#312e81'
      : faction === 'corsair'
        ? '#dc2626'
        : '#f8fafc';
  const pantsColor =
    busoActive && busoStage >= 4
      ? '#1e1b4b'
      : faction === 'corsair'
        ? '#1e293b'
        : '#1d4ed8';
  const skinColor = busoActive && busoStage >= 5 ? '#4c1d95' : '#fcd5b5';

  const swordColor = SWORDS[equippedSword]?.color ?? '#e2e8f0';
  const isDualSword = equippedSlot === 2 && Boolean(SWORDS[equippedSword]?.dual);
  const fruitColor = activeFruit ? FRUITS[activeFruit].color : '#38bdf8';

  useFrame(({clock}) => {
    const t = clock.getElapsedTime();
    if (dragonBodyRef.current) {
      dragonBodyRef.current.position.y = 2.6 + Math.sin(t * 3.5) * 0.35;
    }
    if (tailGroupRef.current) {
      tailGroupRef.current.rotation.y = Math.sin(t * 6) * 0.22;
    }
    if (roomRef.current) {
      roomRef.current.rotation.y += 0.01;
    }
  });

  if (transformKind === 'dragon') {
    return (
      <group ref={ref}>
        <group ref={dragonBodyRef}>
          {/* Eastern Sky Dragon Head & Long Segmented Serpentine Body (-Z forward) */}
          <mesh position={[0, 0.3, -2.5]} castShadow>
            <boxGeometry args={[1.3, 1.1, 1.8]} />
            <meshStandardMaterial color="#10b981" emissive="#059669" emissiveIntensity={0.4} />
          </mesh>
          {/* Dragon Horns */}
          <mesh position={[-0.45, 1.1, -2.0]} rotation={[0.4, 0, -0.3]}>
            <coneGeometry args={[0.16, 1.1, 6]} />
            <meshStandardMaterial color="#fbbf24" />
          </mesh>
          <mesh position={[0.45, 1.1, -2.0]} rotation={[0.4, 0, 0.3]}>
            <coneGeometry args={[0.16, 1.1, 6]} />
            <meshStandardMaterial color="#fbbf24" />
          </mesh>
          {/* Serpentine Segments */}
          {[0, 1, 2, 3, 4].map((seg) => (
            <mesh
              key={seg}
              position={[0, Math.sin(seg * 0.9) * 0.35, -0.6 + seg * 1.4]}
              castShadow>
              <sphereGeometry args={[0.95 - seg * 0.11, 12, 12]} />
              <meshStandardMaterial color="#10b981" emissive="#fbbf24" emissiveIntensity={0.18} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }

  if (transformKind === 'kitsune') {
    return (
      <group ref={ref}>
        {/* Radiant Nine-Tailed Spirit Fox Form (-Z forward) */}
        <group position={[0, 1.1, 0]}>
          <mesh position={[0, 0.1, 0]} castShadow>
            <boxGeometry args={[1.2, 1.0, 2.2]} />
            <meshStandardMaterial color="#38bdf8" emissive="#6366f1" emissiveIntensity={0.65} />
          </mesh>
          <mesh position={[0, 0.7, -1.35]} castShadow>
            <boxGeometry args={[0.95, 0.85, 1.1]} />
            <meshStandardMaterial color="#e0f2fe" emissive="#38bdf8" emissiveIntensity={0.5} />
          </mesh>
          <group ref={tailGroupRef} position={[0, 0.4, 1.2]}>
            {Array.from({length: 9}).map((_, idx) => {
              const angle = ((idx - 4) / 4) * 0.95;
              return (
                <mesh
                  key={idx}
                  position={[Math.sin(angle) * 0.8, 0.4 + Math.cos(angle) * 0.3, 0.8]}
                  rotation={[0.6, angle, 0]}>
                  <coneGeometry args={[0.24, 2.2, 6]} />
                  <meshStandardMaterial color="#38bdf8" emissive="#818cf8" emissiveIntensity={0.85} />
                </mesh>
              );
            })}
          </group>
        </group>
      </group>
    );
  }

  const charScale = transformKind === 'buddha' ? 3.5 : 1;

  return (
    <group ref={ref}>
      <group scale={charScale}>
        <HumanoidCharacter
          state={locomotion}
          comboStep={comboStep}
          toolType={
            isDualSword
              ? 'dual_sword'
              : equippedSlot === 2
                ? 'sword'
                : equippedSlot === 4
                  ? 'gun'
                  : 'none'
          }
          swordColor={busoActive ? '#9333ea' : swordColor}
          capeColor={faction === 'corsair' ? '#7f1d1d' : '#f8fafc'}
          hairColor={faction === 'corsair' ? '#0f172a' : '#1e3a8a'}
          skinColor={skinColor}
          clothesColor={transformKind === 'buddha' ? '#fbbf24' : clothesColor}
          pantsColor={transformKind === 'buddha' ? '#f59e0b' : pantsColor}
        />

        {/* Faction Headgear */}
        {faction === 'corsair' ? (
          <mesh position={[0, 1.98, 0]}>
            <cylinderGeometry args={[0.24, 0.25, 0.14, 12]} />
            <meshStandardMaterial color="#b91c1c" />
          </mesh>
        ) : (
          <group position={[0, 2.0, -0.02]}>
            <mesh>
              <cylinderGeometry args={[0.24, 0.24, 0.16, 12]} />
              <meshStandardMaterial color="#f8fafc" />
            </mesh>
            <mesh position={[0, -0.05, -0.18]}>
              <boxGeometry args={[0.36, 0.04, 0.18]} />
              <meshStandardMaterial color="#1d4ed8" />
            </mesh>
          </group>
        )}

        {/* Race Cosmetic */}
        {race === 'skyborn' && (
          <group position={[0, 1.35, 0.28]}>
            <mesh position={[-0.38, 0.1, 0]} rotation={[0, 0.4, 0.35]}>
              <boxGeometry args={[0.55, 0.28, 0.06]} />
              <meshStandardMaterial color="#fef9c3" emissive="#fde047" emissiveIntensity={0.35} />
            </mesh>
            <mesh position={[0.38, 0.1, 0]} rotation={[0, -0.4, -0.35]}>
              <boxGeometry args={[0.55, 0.28, 0.06]} />
              <meshStandardMaterial color="#fef9c3" emissive="#fde047" emissiveIntensity={0.35} />
            </mesh>
          </group>
        )}

        {/* Ironclad Haki Obsidian Aura Ring */}
        {busoActive && (
          <mesh position={[0, 1.05, 0]}>
            <cylinderGeometry args={[0.42, 0.42, 0.9, 12, 1, true]} />
            <meshBasicMaterial color="#7c3aed" transparent opacity={0.18} side={THREE.DoubleSide} />
          </mesh>
        )}

        {/* Farsight Instinct Golden Eye Glow */}
        {kenActive && (
          <mesh position={[0, 1.64, -0.2]}>
            <boxGeometry args={[0.24, 0.05, 0.04]} />
            <meshBasicMaterial color="#fde047" />
          </mesh>
        )}

        {equippedSlot === 3 && activeFruit && (
          <mesh position={[0, 1.1, 0]}>
            <sphereGeometry args={[0.62, 12, 12]} />
            <meshBasicMaterial color={fruitColor} transparent opacity={0.18} wireframe />
          </mesh>
        )}

        {/* Kitsune Spirit Tails Indicator */}
        {activeFruit === 'kitsune' && kitsuneTails > 0 && (
          <group position={[0, 0.9, 0.35]}>
            {Array.from({length: Math.min(3, kitsuneTails)}).map((_, i) => (
              <mesh
                key={i}
                position={[(i - (Math.min(3, kitsuneTails) - 1) / 2) * 0.25, 0.15, 0.35]}
                rotation={[0.8, 0, 0]}>
                <coneGeometry args={[0.1, 0.85, 6]} />
                <meshStandardMaterial color="#38bdf8" emissive="#6366f1" emissiveIntensity={0.8} />
              </mesh>
            ))}
          </group>
        )}

        {/* Buddha Radiant Golden Halo */}
        {transformKind === 'buddha' && (
          <mesh position={[0, 1.2, 0]}>
            <sphereGeometry args={[1.05, 16, 16]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.22} />
          </mesh>
        )}
      </group>

      {/* Control ROOM Dome */}
      {controlRoomActive && (
        <mesh ref={roomRef}>
          <sphereGeometry args={[24, 28, 20]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.13} side={THREE.DoubleSide} wireframe />
        </mesh>
      )}
    </group>
  );
});

const dummyObj = new THREE.Object3D();

export function PooledEffectsRenderer({
  projectilesRef,
  particlesRef,
  shockwavesRef,
  lightsRef,
  slashArcsRef,
}: {
  projectilesRef: React.MutableRefObject<PooledProjectile[]>;
  particlesRef: React.MutableRefObject<PooledParticle[]>;
  shockwavesRef: React.MutableRefObject<PooledShockwave[]>;
  lightsRef: React.MutableRefObject<PooledLight[]>;
  slashArcsRef: React.MutableRefObject<PooledSlashArc[]>;
}) {
  const projMeshRef = useRef<THREE.InstancedMesh>(null);
  const partMeshRef = useRef<THREE.InstancedMesh>(null);
  const waveMeshRef = useRef<THREE.InstancedMesh>(null);
  const slashMeshRef = useRef<THREE.InstancedMesh>(null);
  const lightRefs = useRef<Array<THREE.PointLight | null>>([]);
  const tempCol = useMemo(() => new THREE.Color(), []);
  const tempEuler = useMemo(() => new THREE.Euler(), []);

  useFrame(() => {
    // Update projectiles instanced mesh
    if (projMeshRef.current) {
      const list = projectilesRef.current;
      for (let i = 0; i < MAX_PROJECTILES; i++) {
        const p = list[i];
        if (p && p.active) {
          dummyObj.position.set(p.x, p.y, p.z);
          dummyObj.scale.setScalar(p.radius);
          dummyObj.rotation.set(0, 0, 0);
          dummyObj.updateMatrix();
          projMeshRef.current.setMatrixAt(i, dummyObj.matrix);
          tempCol.set(p.color);
          projMeshRef.current.setColorAt(i, tempCol);
        } else {
          dummyObj.position.set(0, -999, 0);
          dummyObj.scale.setScalar(0.001);
          dummyObj.updateMatrix();
          projMeshRef.current.setMatrixAt(i, dummyObj.matrix);
        }
      }
      projMeshRef.current.instanceMatrix.needsUpdate = true;
      if (projMeshRef.current.instanceColor) projMeshRef.current.instanceColor.needsUpdate = true;
    }

    // Update particles instanced mesh
    if (partMeshRef.current) {
      const list = particlesRef.current;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const pt = list[i];
        if (pt && pt.active) {
          const s = pt.size * Math.max(0.1, pt.life / pt.maxLife);
          dummyObj.position.set(pt.x, pt.y, pt.z);
          dummyObj.scale.setScalar(s);
          dummyObj.updateMatrix();
          partMeshRef.current.setMatrixAt(i, dummyObj.matrix);
          partMeshRef.current.setColorAt(i, pt.color);
        } else {
          dummyObj.position.set(0, -999, 0);
          dummyObj.scale.setScalar(0.001);
          dummyObj.updateMatrix();
          partMeshRef.current.setMatrixAt(i, dummyObj.matrix);
        }
      }
      partMeshRef.current.instanceMatrix.needsUpdate = true;
      if (partMeshRef.current.instanceColor) partMeshRef.current.instanceColor.needsUpdate = true;
    }

    // Update expanding shockwaves
    if (waveMeshRef.current) {
      const list = shockwavesRef.current;
      for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        const w = list[i];
        if (w && w.active) {
          const t = 1 - w.life / w.maxLife;
          const rad = 0.5 + t * w.maxRadius;
          dummyObj.position.set(w.x, w.y, w.z);
          dummyObj.rotation.set(Math.PI / 2, 0, 0);
          dummyObj.scale.set(rad, rad, Math.max(0.2, 1 - t));
          dummyObj.updateMatrix();
          waveMeshRef.current.setMatrixAt(i, dummyObj.matrix);
          tempCol.set(w.color);
          waveMeshRef.current.setColorAt(i, tempCol);
        } else {
          dummyObj.position.set(0, -999, 0);
          dummyObj.scale.setScalar(0.001);
          dummyObj.updateMatrix();
          waveMeshRef.current.setMatrixAt(i, dummyObj.matrix);
        }
      }
      waveMeshRef.current.instanceMatrix.needsUpdate = true;
      if (waveMeshRef.current.instanceColor) waveMeshRef.current.instanceColor.needsUpdate = true;
    }

    // Update 3D crescent slash arcs
    if (slashMeshRef.current) {
      const list = slashArcsRef.current;
      for (let i = 0; i < MAX_SLASH_ARCS; i++) {
        const arc = list[i];
        if (arc && arc.active) {
          const prog = 1 - arc.life / arc.maxLife;
          dummyObj.position.set(arc.x, arc.y, arc.z);
          tempEuler.set(Math.PI / 2, arc.rotY, arc.tiltZ, 'YXZ');
          dummyObj.rotation.copy(tempEuler);
          const s = arc.scale * (0.8 + prog * 0.5);
          dummyObj.scale.set(s, s, Math.max(0.25, 1 - prog));
          dummyObj.updateMatrix();
          slashMeshRef.current.setMatrixAt(i, dummyObj.matrix);
          tempCol.set(arc.color);
          slashMeshRef.current.setColorAt(i, tempCol);
        } else {
          dummyObj.position.set(0, -999, 0);
          dummyObj.scale.setScalar(0.001);
          dummyObj.updateMatrix();
          slashMeshRef.current.setMatrixAt(i, dummyObj.matrix);
        }
      }
      slashMeshRef.current.instanceMatrix.needsUpdate = true;
      if (slashMeshRef.current.instanceColor) slashMeshRef.current.instanceColor.needsUpdate = true;
    }

    // Update pre-allocated PointLight pool (max 12)
    const lights = lightsRef.current;
    for (let i = 0; i < MAX_ABILITY_LIGHTS; i++) {
      const pl = lightRefs.current[i];
      const data = lights[i];
      if (!pl || !data) continue;
      if (data.active) {
        pl.position.set(data.x, data.y, data.z);
        pl.intensity = data.intensity * (data.life / data.maxLife);
        pl.color.set(data.color);
      } else {
        pl.intensity = 0;
      }
    }
  });

  return (
    <group>
      <instancedMesh ref={projMeshRef} args={[undefined, undefined, MAX_PROJECTILES]} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={partMeshRef} args={[undefined, undefined, MAX_PARTICLES]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={waveMeshRef} args={[undefined, undefined, MAX_SHOCKWAVES]} frustumCulled={false}>
        <torusGeometry args={[1, 0.14, 8, 24]} />
        <meshBasicMaterial transparent opacity={0.85} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={slashMeshRef} args={[undefined, undefined, MAX_SLASH_ARCS]} frustumCulled={false}>
        <torusGeometry args={[1.6, 0.16, 6, 18, Math.PI * 1.15]} />
        <meshBasicMaterial transparent opacity={0.92} toneMapped={false} />
      </instancedMesh>
      {Array.from({length: MAX_ABILITY_LIGHTS}).map((_, idx) => (
        <pointLight
          key={idx}
          ref={(el) => {
            lightRefs.current[idx] = el;
          }}
          intensity={0}
          distance={18}
          decay={1.4}
          castShadow={false}
        />
      ))}
    </group>
  );
}
