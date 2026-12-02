import {Html} from '@react-three/drei';
import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {BOATS, getIslandsForSea} from '../data/worldData';
import {BoatId, FactionId, GraphicsPreset, IslandDef, NpcDef, SeaId} from '../types';
import {getIslandTerrainHeightAt, getOceanHeight} from '../utils/worldMath';
import {HumanoidCharacter} from './HumanoidCharacter';

/**
 * Custom Anime Gerstner Ocean Shader matching CPU getOceanHeight(x, z, time).
 * Includes shoreline foam rings, sun specular glints, and turquoise subsurface scatter.
 */
export function AnimeOcean({
  sea,
  preset,
  playerPosRef,
}: {
  sea: SeaId;
  preset: GraphicsPreset;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const meshRef = useRef<THREE.Mesh>(null);

  const seaColors = useMemo(() => {
    if (sea === 2) {
      return {deep: '#0c4a6e', shallow: '#06b6d4', foam: '#f0f9ff'};
    }
    if (sea === 3) {
      return {deep: '#1e1b4b', shallow: '#0284c7', foam: '#e0f2fe'};
    }
    return {deep: '#0369a1', shallow: '#22d3ee', foam: '#ffffff'};
  }, [sea]);

  const shaderMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: {value: 0},
        uDeepColor: {value: new THREE.Color(seaColors.deep)},
        uShallowColor: {value: new THREE.Color(seaColors.shallow)},
        uFoamColor: {value: new THREE.Color(seaColors.foam)},
        uSunDir: {value: new THREE.Vector3(0.4, 0.75, 0.35).normalize()},
        uPlayerPos: {value: new THREE.Vector3()},
        uPreset: {value: preset === 'ultra' ? 2.0 : preset === 'balanced' ? 1.0 : 0.0},
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying vec3 vNormal;

        float waveHeight(vec2 p, float t) {
          float w1 = sin(p.x * 0.065 + p.y * 0.032 + t * 1.45) * 0.34;
          float w2 = cos(p.x * 0.042 - p.y * 0.075 + t * 1.85) * 0.22;
          float w3 = sin((p.x + p.y) * 0.11 - t * 2.3) * 0.11;
          return w1 + w2 + w3;
        }

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          float h = waveHeight(worldPos.xz, uTime);
          worldPos.y += h;
          float hx = waveHeight(worldPos.xz + vec2(0.5, 0.0), uTime);
          float hz = waveHeight(worldPos.xz + vec2(0.0, 0.5), uTime);
          vNormal = normalize(vec3(h - hx, 0.5, h - hz));
          vWaveH = h;
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunDir;
        uniform vec3 uPlayerPos;
        uniform float uPreset;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying vec3 vNormal;

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, vNormal), 0.0), 3.0);
          float crest = smoothstep(-0.25, 0.55, vWaveH);
          vec3 baseCol = mix(uDeepColor, uShallowColor, crest * 0.65 + fresnel * 0.35);

          // Anime 3-band stylized sun specular glint
          vec3 halfDir = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(vNormal, halfDir), 0.0), 48.0);
          float celSpec = step(0.32, spec);
          baseCol += vec3(1.0, 0.94, 0.72) * celSpec * 0.65;

          // Subtle wave crest foam lines
          if (uPreset > 0.5) {
            float foamPattern = sin(vWorldPos.x * 0.32 + uTime * 1.8) * cos(vWorldPos.z * 0.32 - uTime * 1.4);
            float foamMask = smoothstep(0.42, 0.62, vWaveH + foamPattern * 0.25);
            baseCol = mix(baseCol, uFoamColor, foamMask * 0.45);
          }

          // Horizon distance blend
          float dist = length(vWorldPos.xz - uPlayerPos.xz);
          float fogFactor = smoothstep(380.0, 820.0, dist);
          vec3 skyMist = vec3(0.49, 0.83, 0.99);
          vec3 finalCol = mix(baseCol, skyMist, fogFactor);
          gl_FragColor = vec4(finalCol, 0.94);
        }
      `,
      transparent: true,
    });
  }, [seaColors, preset]);

  const segments = preset === 'ultra' ? 140 : preset === 'balanced' ? 96 : 60;

  useFrame(({clock}) => {
    shaderMat.uniforms.uTime.value = clock.getElapsedTime();
    shaderMat.uniforms.uPlayerPos.value.copy(playerPosRef.current);
    shaderMat.uniforms.uPreset.value =
      preset === 'ultra' ? 2.0 : preset === 'balanced' ? 1.0 : 0.0;
    if (meshRef.current) {
      // Snap ocean grid to texel steps around player to prevent vertex swimming
      const snap = 14;
      meshRef.current.position.x = Math.round(playerPosRef.current.x / snap) * snap;
      meshRef.current.position.z = Math.round(playerPosRef.current.z / snap) * snap;
    }
  });

  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0, 0]}
      material={shaderMat}
      receiveShadow>
      <planeGeometry args={[1800, 1800, segments, segments]} />
    </mesh>
  );
}

/**
 * Atmospheric horizon haze cylinder sealing the ocean horizon cleanly.
 */
export function HorizonHaze({color = '#7dd3fc'}: {color?: string}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 128, 0, 0);
    const col = new THREE.Color(color);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grad.addColorStop(0.55, `rgba(${r},${g},${b},0.25)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 128);
    return new THREE.CanvasTexture(c);
  }, [color]);

  return (
    <mesh position={[0, 48, 0]}>
      <cylinderGeometry args={[860, 860, 110, 48, 1, true]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.DoubleSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

function createIslandSurfaceTexture(
  groundColor: string,
  sandColor: string,
  biome: IslandDef['biome'],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = groundColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle organic speckles & cel patches
  for (let i = 0; i < 1800; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * 256;
    const py = Math.abs(y) * 256;
    ctx.fillStyle = i % 3 === 0 ? sandColor : i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(px, py, biome === 'desert' ? 4 : 3, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

const NPC_ROLE_CONFIG: Record<
  NpcDef['role'],
  {
    tag: string;
    clothes: string;
    pants: string;
    skin: string;
    robeColor: string;
    hatColor: string;
    badgeColor: string;
  }
> = {
  quest: {
    tag: 'QUEST GIVER',
    clothes: '#d97706',
    pants: '#1e293b',
    skin: '#fcd5b5',
    robeColor: '#b45309',
    hatColor: '#f59e0b',
    badgeColor: '#fbbf24',
  },
  boat: {
    tag: 'BOAT DEALER',
    clothes: '#0284c7',
    pants: '#f8fafc',
    skin: '#f1c27d',
    robeColor: '#0369a1',
    hatColor: '#f8fafc',
    badgeColor: '#38bdf8',
  },
  fruit_gacha: {
    tag: 'FRUIT GACHA',
    clothes: '#7e22ce',
    pants: '#312e81',
    skin: '#e0ac69',
    robeColor: '#9333ea',
    hatColor: '#c084fc',
    badgeColor: '#e879f9',
  },
  sword_dealer: {
    tag: 'SWORD DEALER',
    clothes: '#334155',
    pants: '#0f172a',
    skin: '#fcd5b5',
    robeColor: '#475569',
    hatColor: '#e2e8f0',
    badgeColor: '#cbd5e1',
  },
  style_teacher: {
    tag: 'STYLE MASTER',
    clothes: '#ea580c',
    pants: '#1c1917',
    skin: '#d9a066',
    robeColor: '#c2410c',
    hatColor: '#fdba74',
    badgeColor: '#fb923c',
  },
  ability_teacher: {
    tag: 'ABILITY TEACHER',
    clothes: '#4f46e5',
    pants: '#1e1b4b',
    skin: '#e0ac69',
    robeColor: '#4338ca',
    hatColor: '#818cf8',
    badgeColor: '#a78bfa',
  },
  instinct_teacher: {
    tag: 'INSTINCT TRAINER',
    clothes: '#ca8a04',
    pants: '#1e293b',
    skin: '#fcd5b5',
    robeColor: '#a16207',
    hatColor: '#fde047',
    badgeColor: '#facc15',
  },
  gun_dealer: {
    tag: 'GUN DEALER',
    clothes: '#1d4ed8',
    pants: '#0f172a',
    skin: '#f1c27d',
    robeColor: '#1e40af',
    hatColor: '#60a5fa',
    badgeColor: '#93c5fd',
  },
  tailor: {
    tag: 'TAILOR',
    clothes: '#db2777',
    pants: '#831843',
    skin: '#fcd5b5',
    robeColor: '#ec4899',
    hatColor: '#f9a8d4',
    badgeColor: '#f472b6',
  },
  home_spawn: {
    tag: 'HOME SPAWN',
    clothes: '#059669',
    pants: '#064e3b',
    skin: '#e0ac69',
    robeColor: '#10b981',
    hatColor: '#6ee7b7',
    badgeColor: '#34d399',
  },
  raid_scientist: {
    tag: 'RAID SCIENTIST',
    clothes: '#f8fafc',
    pants: '#334155',
    skin: '#fcd5b5',
    robeColor: '#e2e8f0',
    hatColor: '#06b6d4',
    badgeColor: '#22d3ee',
  },
  sea_gate: {
    tag: 'SEA NAVIGATOR',
    clothes: '#f8fafc',
    pants: '#1e3a8a',
    skin: '#d9a066',
    robeColor: '#1d4ed8',
    hatColor: '#fbbf24',
    badgeColor: '#fde047',
  },
};

function CostumedNpc({
  npc,
  x,
  y,
  z,
  showShadows,
  showWorldHtml,
  playerPosRef,
}: {
  npc: NpcDef;
  x: number;
  y: number;
  z: number;
  showShadows: boolean;
  showWorldHtml: boolean;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const cfg = NPC_ROLE_CONFIG[npc.role];
  const [isNear, setIsNear] = useState(false);

  useFrame(() => {
    const px = playerPosRef.current.x;
    const pz = playerPosRef.current.z;
    const nearNow = (px - x) * (px - x) + (pz - z) * (pz - z) < 72; // ~8.5 units
    if (nearNow !== isNear) {
      setIsNear(nearNow);
    }
  });
  const hasDressSkirt =
    npc.role === 'fruit_gacha' ||
    npc.role === 'tailor' ||
    npc.role === 'ability_teacher' ||
    npc.role === 'home_spawn' ||
    npc.role === 'raid_scientist';

  return (
    <group position={[x, y, z]}>
      <HumanoidCharacter
        state="idle"
        toolType={npc.role === 'sword_dealer' ? 'sword' : 'none'}
        clothesColor={cfg.clothes}
        pantsColor={cfg.pants}
        skinColor={cfg.skin}
        castShadow={showShadows}
      />

      {/* Role Dress / Coat / Tunic Skirt */}
      {hasDressSkirt ? (
        <mesh position={[0, 0.52, 0]} castShadow={showShadows}>
          <cylinderGeometry args={[0.27, 0.46, 0.72, 10]} />
          <meshStandardMaterial color={cfg.robeColor} roughness={0.65} />
        </mesh>
      ) : (
        <mesh position={[0, 0.92, 0.19]} castShadow={showShadows}>
          <boxGeometry args={[0.52, 0.95, 0.08]} />
          <meshStandardMaterial color={cfg.robeColor} roughness={0.65} />
        </mesh>
      )}

      {/* Role Hat / Crown / Hood */}
      {npc.role === 'boat' || npc.role === 'sea_gate' ? (
        <group position={[0, 1.98, 0]}>
          <mesh>
            <cylinderGeometry args={[0.25, 0.25, 0.16, 12]} />
            <meshStandardMaterial color={cfg.hatColor} />
          </mesh>
          <mesh position={[0, -0.05, -0.2]}>
            <boxGeometry args={[0.38, 0.05, 0.22]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
        </group>
      ) : npc.role === 'quest' ? (
        <group position={[0, 1.98, 0]}>
          <mesh>
            <cylinderGeometry args={[0.36, 0.38, 0.06, 12]} />
            <meshStandardMaterial color={cfg.hatColor} />
          </mesh>
          <mesh position={[0, 0.14, 0]}>
            <cylinderGeometry args={[0.2, 0.23, 0.22, 12]} />
            <meshStandardMaterial color={cfg.robeColor} />
          </mesh>
        </group>
      ) : npc.role === 'fruit_gacha' || npc.role === 'ability_teacher' ? (
        <mesh position={[0, 2.08, 0]}>
          <coneGeometry args={[0.32, 0.48, 8]} />
          <meshStandardMaterial color={cfg.hatColor} emissive={cfg.badgeColor} emissiveIntensity={0.25} />
        </mesh>
      ) : (
        <mesh position={[0, 1.94, 0]}>
          <cylinderGeometry args={[0.24, 0.24, 0.1, 10]} />
          <meshStandardMaterial color={cfg.hatColor} />
        </mesh>
      )}

      {/* Role Prop (Ship Wheel for Boat Dealer, Glowing Fruit for Gacha, Scroll for Quest) */}
      {npc.role === 'boat' && (
        <mesh position={[-0.44, 1.0, -0.25]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.28, 0.05, 6, 12]} />
          <meshStandardMaterial color="#b45309" />
        </mesh>
      )}
      {npc.role === 'fruit_gacha' && (
        <mesh position={[-0.4, 1.15, -0.25]}>
          <dodecahedronGeometry args={[0.2, 0]} />
          <meshStandardMaterial color="#e879f9" emissive="#c084fc" emissiveIntensity={0.8} />
        </mesh>
      )}
      {npc.role === 'quest' && (
        <mesh position={[-0.4, 1.05, -0.22]} rotation={[0.3, 0, 0.2]}>
          <cylinderGeometry args={[0.07, 0.07, 0.45, 8]} />
          <meshStandardMaterial color="#fef3c7" />
        </mesh>
      )}

      {/* Floating Role Beacon */}
      <mesh position={[0, 2.55, 0]}>
        <octahedronGeometry args={[0.22, 0]} />
        <meshBasicMaterial color={cfg.badgeColor} />
      </mesh>

      {/* Character Name Tag (Only visible when player walks near this NPC) */}
      {showWorldHtml && isNear && (
        <Html position={[0, 3.05, 0]} center zIndexRange={[10, 0]} distanceFactor={20}>
          <div className="pointer-events-none select-none bg-slate-950/85 border border-white/25 rounded-md px-2 py-0.5 text-center shadow whitespace-nowrap">
            <div
              className="text-[9px] font-black tracking-wider leading-tight"
              style={{color: cfg.badgeColor}}>
              {cfg.tag}
            </div>
            <div className="text-[10px] font-bold text-white leading-tight">
              {npc.name}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}

const IslandMesh = React.memo(function IslandMesh({
  island,
  showShadows,
  showWorldHtml,
  playerPosRef,
}: {
  island: IslandDef;
  showShadows: boolean;
  showWorldHtml: boolean;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const terrainGeo = useMemo(() => {
    const size = (island.radius + 10) * 2;
    const geo = new THREE.PlaneGeometry(size, size, 52, 52);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGround = new THREE.Color(island.groundColor);
    const cSand = new THREE.Color(island.sandColor);
    const cAccent = new THREE.Color(island.accentColor);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = -pos.getY(i);
      const wx = island.x + lx;
      const wz = island.z + lz;
      const h = getIslandTerrainHeightAt(wx, wz, island);
      pos.setZ(i, h);

      if (h < 1.35) {
        tmpCol.copy(cSand);
      } else if (h > island.peakHeight * 0.72) {
        tmpCol.copy(cGround).lerp(cAccent, 0.35);
      } else {
        tmpCol.copy(cGround);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [island]);

  const surfaceTex = useMemo(
    () => createIslandSurfaceTexture(island.groundColor, island.sandColor, island.biome),
    [island.groundColor, island.sandColor, island.biome],
  );

  // Generate deterministic trees & rocks around larger island perimeter
  const props = useMemo(() => {
    const list: Array<{x: number; y: number; z: number; scale: number; kind: 'tree' | 'rock'}> = [];
    for (let i = 0; i < 30; i++) {
      const angle = (i / 30) * Math.PI * 2 + island.x * 0.01;
      const r = island.radius * (0.42 + ((i * 37) % 10) * 0.042);
      const px = island.x + Math.cos(angle) * r;
      const pz = island.z + Math.sin(angle) * r;
      // Keep dock lane clear
      if (Math.hypot(px - island.dockX, pz - island.dockZ) < 16) continue;
      const py = getIslandTerrainHeightAt(px, pz, island);
      if (py > 0.6) {
        list.push({
          x: px,
          y: py,
          z: pz,
          scale: 1.05 + ((i * 19) % 7) * 0.1,
          kind: i % 4 === 0 ? 'rock' : 'tree',
        });
      }
    }
    return list;
  }, [island]);

  const dirZ = island.dockZ >= island.z ? 1 : -1;
  const pierCenterZ = island.dockZ + dirZ * 4.5;
  const plazaY = island.peakHeight * 0.55;

  return (
    <group>
      {/* Analytical Heightfield Terrain */}
      <mesh
        geometry={terrainGeo}
        position={[island.x, 0, island.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow={showShadows}>
        <meshStandardMaterial
          map={surfaceTex}
          vertexColors
          roughness={0.88}
          metalness={0.04}
        />
      </mesh>

      {/* Shoreline Foam Ring */}
      <mesh position={[island.x, 0.14, island.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[island.radius * 0.92, island.radius * 1.03, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>

      {/* Wooden Harbor Pier */}
      <group position={[island.dockX, 0, pierCenterZ]}>
        <mesh position={[0, 0.9, 0]} castShadow={showShadows} receiveShadow={showShadows}>
          <boxGeometry args={[7, 0.5, 13]} />
          <meshStandardMaterial color="#7c4a2d" roughness={0.9} />
        </mesh>
        {[-3, 3].map((px) =>
          [-5, 0, 5].map((pz) => (
            <mesh key={`${px}_${pz}`} position={[px, 0, pz]} castShadow={showShadows}>
              <cylinderGeometry args={[0.3, 0.35, 3.2, 8]} />
              <meshStandardMaterial color="#4a2c18" roughness={0.95} />
            </mesh>
          )),
        )}
      </group>

      {/* Central Stone Plaza & Landmarks */}
      <mesh position={[island.x, plazaY * 0.5 + 0.22, island.z]} receiveShadow={showShadows}>
        <boxGeometry args={[11, plazaY + 0.45, 11]} />
        <meshStandardMaterial color={island.accentColor} roughness={0.8} />
      </mesh>
      <mesh position={[island.x - 15, plazaY * 0.5 + 2.2, island.z - 15]} castShadow={showShadows}>
        <boxGeometry args={[3, plazaY + 4.5, 3]} />
        <meshStandardMaterial color={island.accentColor} roughness={0.7} />
      </mesh>
      <mesh position={[island.x + 15, plazaY * 0.5 + 2.2, island.z - 15]} castShadow={showShadows}>
        <boxGeometry args={[3, plazaY + 4.5, 3]} />
        <meshStandardMaterial color={island.accentColor} roughness={0.7} />
      </mesh>

      {/* Biome Signature Centerpiece */}
      {island.biome === 'volcano' && (
        <mesh position={[island.x, plazaY + 6, island.z - 22]} castShadow={showShadows}>
          <coneGeometry args={[12, 16, 10, 1, false]} />
          <meshStandardMaterial color="#292524" emissive="#ea580c" emissiveIntensity={0.35} roughness={0.9} />
        </mesh>
      )}
      {island.biome === 'desert' && (
        <mesh position={[island.x, plazaY + 6, island.z - 22]} castShadow={showShadows}>
          <coneGeometry args={[14, 14, 4]} />
          <meshStandardMaterial color="#d97706" roughness={0.85} />
        </mesh>
      )}
      {island.biome === 'sky' && (
        <mesh position={[island.x, plazaY + 6, island.z - 18]} castShadow={showShadows}>
          <sphereGeometry args={[6, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.5} roughness={0.3} />
        </mesh>
      )}
      {island.biome === 'coral' && (
        <mesh position={[island.x, plazaY + 4, island.z]} >
          <sphereGeometry args={[28, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color="#22d3ee" transparent opacity={0.14} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Scattered Palm / Pine Trees & Boulders */}
      {props.map((p, idx) =>
        p.kind === 'rock' ? (
          <mesh key={idx} position={[p.x, p.y + 0.8 * p.scale, p.z]} scale={p.scale} castShadow={showShadows}>
            <icosahedronGeometry args={[1.4, 0]} />
            <meshStandardMaterial color="#64748b" roughness={0.9} flatShading />
          </mesh>
        ) : (
          <group key={idx} position={[p.x, p.y, p.z]} scale={p.scale}>
            <mesh position={[0, 2.1, 0]} castShadow={showShadows}>
              <cylinderGeometry args={[0.22, 0.38, 4.2, 7]} />
              <meshStandardMaterial color="#78350f" roughness={0.92} />
            </mesh>
            <mesh position={[0, 4.4, 0]} castShadow={showShadows}>
              <dodecahedronGeometry args={[1.65, 1]} />
              <meshStandardMaterial
                color={
                  island.biome === 'snow'
                    ? '#bae6fd'
                    : island.biome === 'volcano'
                      ? '#7f1d1d'
                      : island.biome === 'haunted'
                        ? '#7e22ce'
                        : '#22c55e'
                }
                roughness={0.8}
                flatShading
              />
            </mesh>
          </group>
        ),
      )}

      {/* Costumed NPCs with Name Tags */}
      {island.npcs.map((npc) => {
        const nx = island.x + npc.offsetX;
        const nz = island.z + npc.offsetZ;
        const ny = Math.max(1.15, getIslandTerrainHeightAt(nx, nz, island));
        return (
          <CostumedNpc
            key={npc.id}
            npc={npc}
            x={nx}
            y={ny}
            z={nz}
            showShadows={showShadows}
            showWorldHtml={showWorldHtml}
            playerPosRef={playerPosRef}
          />
        );
      })}
    </group>
  );
});

export function SkyClouds({preset}: {preset: GraphicsPreset}) {
  const groupRef = useRef<THREE.Group>(null);
  const clouds = useMemo(
    () =>
      Array.from({length: preset === 'mobile' ? 8 : 18}).map((_, i) => ({
        x: Math.sin(i * 2.3) * 420,
        y: 68 + (i % 4) * 10,
        z: Math.cos(i * 1.9) * 420,
        sx: 18 + (i % 3) * 8,
        sy: 5 + (i % 2) * 3,
        sz: 12 + (i % 4) * 5,
      })),
    [preset],
  );

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.008;
    }
  });

  return (
    <group ref={groupRef}>
      {clouds.map((c, idx) => (
        <group key={idx} position={[c.x, c.y, c.z]}>
          <mesh scale={[c.sx, c.sy, c.sz]}>
            <dodecahedronGeometry args={[1, 1]} />
            <meshStandardMaterial color="#ffffff" roughness={0.95} transparent opacity={0.86} />
          </mesh>
          <mesh position={[c.sx * 0.45, -0.8, 0]} scale={[c.sx * 0.65, c.sy * 0.75, c.sz * 0.75]}>
            <dodecahedronGeometry args={[1, 1]} />
            <meshStandardMaterial color="#f0f9ff" roughness={0.95} transparent opacity={0.82} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function WorldIslands({
  sea,
  preset,
  showWorldHtml,
  playerPosRef,
}: {
  sea: SeaId;
  preset: GraphicsPreset;
  showWorldHtml: boolean;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const islands = useMemo(() => getIslandsForSea(sea), [sea]);
  const showShadows = preset !== 'mobile';

  return (
    <group>
      {preset !== 'mobile' && <SkyClouds preset={preset} />}
      {islands.map((island) => (
        <IslandMesh
          key={island.id}
          island={island}
          showShadows={showShadows}
          showWorldHtml={showWorldHtml}
          playerPosRef={playerPosRef}
        />
      ))}
    </group>
  );
}

export interface VesselMeshProps {
  boatId: BoatId;
  faction: FactionId;
  active: boolean;
}

export const VesselMesh = forwardRef<THREE.Group, VesselMeshProps>(
  function VesselMesh({boatId, faction, active}, ref) {
  const spec = BOATS[boatId];
  const hullColor = faction === 'warden' && boatId !== 'miracle_gold' ? '#f8fafc' : spec.hullColor;
  const sailColor = faction === 'warden' && boatId !== 'miracle_gold' ? '#2563eb' : spec.sailColor;

  if (!active) return <group ref={ref} visible={false} />;

  return (
    <group ref={ref}>
      {/* Main Hull */}
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[spec.width, 1.1, spec.length]} />
        <meshStandardMaterial color={hullColor} roughness={0.65} metalness={boatId === 'miracle_gold' ? 0.7 : 0.1} />
      </mesh>
      {/* Pointed Prow (-Z forward) */}
      <mesh position={[0, 0.5, -spec.length * 0.58]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <coneGeometry args={[spec.width * 0.48, 2.2, 4]} />
        <meshStandardMaterial color={hullColor} roughness={0.65} />
      </mesh>
      {/* Deck */}
      <mesh position={[0, 1.02, 0]} receiveShadow>
        <boxGeometry args={[spec.width * 0.88, 0.12, spec.length * 0.9]} />
        <meshStandardMaterial color="#b45309" roughness={0.85} />
      </mesh>
      {/* Mast & Sail */}
      <mesh position={[0, 3.6, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.18, 5.4, 8]} />
        <meshStandardMaterial color="#78350f" />
      </mesh>
      <mesh position={[0, 4.0, -0.2]} castShadow>
        <boxGeometry args={[spec.width * 1.15, 2.8, 0.14]} />
        <meshStandardMaterial color={sailColor} roughness={0.7} />
      </mesh>
      {/* Helm Wheel */}
      <mesh position={[0, 1.8, spec.length * 0.25]} rotation={[Math.PI / 4, 0, 0]}>
        <torusGeometry args={[0.38, 0.06, 8, 12]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.5} />
      </mesh>
      {/* Cannons */}
      {spec.cannons && (
        <>
          <mesh position={[-spec.width * 0.55, 1.2, -0.8]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.16, 0.2, 1.0, 8]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} />
          </mesh>
          <mesh position={[spec.width * 0.55, 1.2, -0.8]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.16, 0.2, 1.0, 8]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} />
          </mesh>
        </>
      )}
    </group>
  );
});

export function SeaWaveBobber({
  x,
  z,
  children,
}: {
  x: number;
  z: number;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({clock}) => {
    if (ref.current) {
      ref.current.position.y = getOceanHeight(x, z, clock.getElapsedTime());
    }
  });
  return (
    <group ref={ref} position={[x, 0, z]}>
      {children}
    </group>
  );
}
