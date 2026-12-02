import {useFrame} from '@react-three/fiber';
import {forwardRef, useRef} from 'react';
import * as THREE from 'three';

const DEFAULT_POSITION: [number, number, number] = [0, 0, 0];
const DEFAULT_ROTATION: [number, number, number] = [0, 0, 0];

export interface HumanoidCharacterProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
  state?: 'idle' | 'walk' | 'run' | 'action' | 'jump' | 'fall' | 'dash' | 'swim';
  toolType?: 'none' | 'pickaxe' | 'sword' | 'dual_sword' | 'gun';
  skinColor?: string;
  clothesColor?: string;
  pantsColor?: string;
  hairColor?: string;
  capeColor?: string;
  swordColor?: string;
  comboStep?: number;
  castShadow?: boolean;
  /** Optional imperative animation driver ref for high-FPS enemies without React re-renders */
  animStateRef?: React.MutableRefObject<{
    state: 'idle' | 'walk' | 'run' | 'action' | 'jump' | 'fall' | 'dash' | 'swim';
    comboStep: number;
    attackPulse: number;
  }>;
}

/**
 * Articulated Anime Warrior Character with two-segment limbs, torso twist,
 * dynamic cape, facial features, boots resting strictly at Y=0, and proper
 * multi-jointed Blox-style combat acting (4-hit alternating combos, sprint lean,
 * jump/fall poses, dash lunge, and freestyle swim).
 */
export const HumanoidCharacter = forwardRef<
  THREE.Group,
  HumanoidCharacterProps
>(function HumanoidCharacter(
  {
    position = DEFAULT_POSITION,
    rotation = DEFAULT_ROTATION,
    state = 'idle',
    toolType = 'none',
    skinColor = '#fcd5b5',
    clothesColor = '#3b82f6',
    pantsColor = '#1e3a8a',
    hairColor = '#1e293b',
    capeColor,
    swordColor = '#e2e8f0',
    comboStep = 0,
    castShadow = true,
    animStateRef,
  }: HumanoidCharacterProps,
  ref,
) {
  const pelvisRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const capeRef = useRef<THREE.Mesh>(null);

  const leftShoulder = useRef<THREE.Group>(null);
  const leftElbow = useRef<THREE.Group>(null);
  const rightShoulder = useRef<THREE.Group>(null);
  const rightElbow = useRef<THREE.Group>(null);

  const leftHip = useRef<THREE.Group>(null);
  const leftKnee = useRef<THREE.Group>(null);
  const rightHip = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);

  const smoothState = useRef({
    pelvisY: 0.78,
    torsoPitch: 0,
    torsoYaw: 0,
    lArmX: 0,
    lArmZ: 0.14,
    lElbowX: -0.25,
    rArmX: 0,
    rArmZ: -0.14,
    rElbowX: -0.25,
    lLegX: 0,
    lKneeX: 0.1,
    rLegX: 0,
    rKneeX: 0.1,
    attackSwing: 0,
  });

  useFrame(({clock}, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const st = animStateRef ? animStateRef.current.state : state;
    const cStep = animStateRef ? animStateRef.current.comboStep : comboStep;

    let targetPelvisY = 0.78;
    let targetTorsoPitch = 0;
    let targetTorsoYaw = 0;
    let tLArmX = 0.1;
    let tLArmZ = 0.16;
    let tLElbowX = -0.35;
    let tRArmX = 0.1;
    let tRArmZ = -0.16;
    let tRElbowX = -0.35;
    let tLLegX = 0;
    let tLKneeX = 0.08;
    let tRLegX = 0;
    let tRKneeX = 0.08;

    if (st === 'idle') {
      const breath = Math.sin(t * 2.4);
      targetPelvisY = 0.77 + breath * 0.015;
      targetTorsoPitch = 0.04 + breath * 0.02;
      targetTorsoYaw = toolType !== 'none' ? 0.18 : 0.06;
      tLArmX = toolType !== 'none' ? -0.35 : -0.05 + breath * 0.04;
      tLArmZ = 0.22;
      tLElbowX = -0.55;
      tRArmX = toolType === 'sword' || toolType === 'dual_sword' ? -0.45 : -0.12;
      tRArmZ = -0.22;
      tRElbowX = toolType !== 'none' ? -0.75 : -0.45;
      tLLegX = -0.12;
      tLKneeX = 0.22;
      tRLegX = 0.14;
      tRKneeX = 0.24;
    } else if (st === 'walk' || st === 'run') {
      const spd = st === 'run' ? 13.5 : 7.5;
      const amp = st === 'run' ? 0.92 : 0.48;
      const s = Math.sin(t * spd);
      const c = Math.cos(t * spd);
      targetPelvisY = 0.74 + Math.abs(c) * (st === 'run' ? 0.09 : 0.04);
      targetTorsoPitch = st === 'run' ? -0.26 : -0.1;
      targetTorsoYaw = s * (st === 'run' ? 0.24 : 0.1);

      tLLegX = s * amp;
      tLKneeX = Math.max(0.08, -s * (st === 'run' ? 1.05 : 0.55) + 0.25);
      tRLegX = -s * amp;
      tRKneeX = Math.max(0.08, s * (st === 'run' ? 1.05 : 0.55) + 0.25);

      tLArmX = -s * amp * 0.85;
      tLArmZ = 0.24;
      tLElbowX = st === 'run' ? -1.15 : -0.55;
      tRArmX = toolType === 'sword' && st === 'run' ? 0.45 : s * amp * 0.85;
      tRArmZ = -0.24;
      tRElbowX = toolType === 'sword' && st === 'run' ? -0.35 : st === 'run' ? -1.15 : -0.55;
    } else if (st === 'jump') {
      targetPelvisY = 0.84;
      targetTorsoPitch = -0.12;
      tLLegX = -0.55;
      tLKneeX = 0.95;
      tRLegX = 0.25;
      tRKneeX = 0.55;
      tLArmX = -0.95;
      tLArmZ = 0.45;
      tLElbowX = -0.5;
      tRArmX = -0.85;
      tRArmZ = -0.45;
      tRElbowX = -0.5;
    } else if (st === 'fall') {
      targetPelvisY = 0.78;
      targetTorsoPitch = 0.14;
      tLLegX = -0.25;
      tLKneeX = 0.45;
      tRLegX = 0.3;
      tRKneeX = 0.45;
      tLArmX = -1.35;
      tLArmZ = 0.75;
      tLElbowX = -0.3;
      tRArmX = -1.35;
      tRArmZ = -0.75;
      tRElbowX = -0.3;
    } else if (st === 'dash') {
      targetPelvisY = 0.72;
      targetTorsoPitch = -0.55;
      tLArmX = 0.95;
      tLArmZ = 0.32;
      tLElbowX = -0.2;
      tRArmX = 0.95;
      tRArmZ = -0.32;
      tRElbowX = -0.2;
      tLLegX = -0.55;
      tLKneeX = 0.65;
      tRLegX = 0.75;
      tRKneeX = 0.3;
    } else if (st === 'swim') {
      const stroke = Math.sin(t * 7.5);
      targetPelvisY = 0.55;
      targetTorsoPitch = -1.25;
      tLArmX = -1.8 + stroke * 0.9;
      tRArmX = -1.8 - stroke * 0.9;
      tLElbowX = -0.3;
      tRElbowX = -0.3;
      tLLegX = stroke * 0.45;
      tRLegX = -stroke * 0.45;
      tLKneeX = 0.25;
      tRKneeX = 0.25;
    } else if (st === 'action') {
      // 4-hit alternating Blox-style martial & sword combo acting
      const pulse = Math.sin(t * 22);
      const step = cStep % 4;
      targetPelvisY = 0.72;
      tLLegX = -0.38;
      tLKneeX = 0.55;
      tRLegX = 0.42;
      tRKneeX = 0.35;

      if (step === 0) {
        // Combo 1: Right diagonal slash / punch with torso twist
        targetTorsoPitch = -0.22;
        targetTorsoYaw = -0.65;
        tRArmX = -1.45 - pulse * 0.55;
        tRArmZ = -0.55;
        tRElbowX = -0.35;
        tLArmX = 0.35;
        tLElbowX = -0.8;
      } else if (step === 1) {
        // Combo 2: Left reverse cleave / left hook
        targetTorsoPitch = -0.22;
        targetTorsoYaw = 0.7;
        tLArmX = -1.45 + pulse * 0.55;
        tLArmZ = 0.55;
        tLElbowX = -0.35;
        tRArmX = 0.35;
        tRElbowX = -0.8;
      } else if (step === 2) {
        // Combo 3: Rising uppercut / spinning slam
        targetTorsoPitch = 0.15;
        targetTorsoYaw = Math.sin(t * 18) * 0.85;
        tRArmX = -2.25;
        tRArmZ = -0.35;
        tRElbowX = -0.25;
        tLArmX = -1.6;
        tLArmZ = 0.45;
      } else {
        // Combo 4: Heavy finisher lunge
        targetTorsoPitch = -0.45;
        targetTorsoYaw = -0.35;
        tRArmX = -1.65;
        tRArmZ = -0.1;
        tRElbowX = -0.1;
        tLArmX = -1.35;
        tLArmZ = 0.15;
        tLElbowX = -0.2;
      }
    }

    const lerpRate = Math.min(1, 18 * dt);
    const sm = smoothState.current;
    sm.pelvisY += (targetPelvisY - sm.pelvisY) * lerpRate;
    sm.torsoPitch += (targetTorsoPitch - sm.torsoPitch) * lerpRate;
    sm.torsoYaw += (targetTorsoYaw - sm.torsoYaw) * lerpRate;
    sm.lArmX += (tLArmX - sm.lArmX) * lerpRate;
    sm.lArmZ += (tLArmZ - sm.lArmZ) * lerpRate;
    sm.lElbowX += (tLElbowX - sm.lElbowX) * lerpRate;
    sm.rArmX += (tRArmX - sm.rArmX) * lerpRate;
    sm.rArmZ += (tRArmZ - sm.rArmZ) * lerpRate;
    sm.rElbowX += (tRElbowX - sm.rElbowX) * lerpRate;
    sm.lLegX += (tLLegX - sm.lLegX) * lerpRate;
    sm.lKneeX += (tLKneeX - sm.lKneeX) * lerpRate;
    sm.rLegX += (tRLegX - sm.rLegX) * lerpRate;
    sm.rKneeX += (tRKneeX - sm.rKneeX) * lerpRate;

    if (pelvisRef.current) pelvisRef.current.position.y = sm.pelvisY;
    if (torsoRef.current) {
      torsoRef.current.rotation.x = sm.torsoPitch;
      torsoRef.current.rotation.y = sm.torsoYaw;
    }
    if (headRef.current) {
      headRef.current.rotation.x = -sm.torsoPitch * 0.55;
      headRef.current.rotation.y = -sm.torsoYaw * 0.45;
    }
    if (capeRef.current) {
      const wind = st === 'run' || st === 'dash' ? 0.55 : 0.14;
      capeRef.current.rotation.x = wind + Math.sin(t * 7) * 0.08;
    }

    if (leftShoulder.current) {
      leftShoulder.current.rotation.x = sm.lArmX;
      leftShoulder.current.rotation.z = sm.lArmZ;
    }
    if (leftElbow.current) leftElbow.current.rotation.x = sm.lElbowX;

    if (rightShoulder.current) {
      rightShoulder.current.rotation.x = sm.rArmX;
      rightShoulder.current.rotation.z = sm.rArmZ;
    }
    if (rightElbow.current) rightElbow.current.rotation.x = sm.rElbowX;

    if (leftHip.current) leftHip.current.rotation.x = sm.lLegX;
    if (leftKnee.current) leftKnee.current.rotation.x = sm.lKneeX;

    if (rightHip.current) rightHip.current.rotation.x = sm.rLegX;
    if (rightKnee.current) rightKnee.current.rotation.x = sm.rKneeX;
  });

  return (
    <group ref={ref} position={position} rotation={rotation}>
      <group ref={pelvisRef} position={[0, 0.78, 0]}>
        {/* Waist / Belt / Sash */}
        <mesh position={[0, 0.04, 0]} castShadow={castShadow}>
          <boxGeometry args={[0.42, 0.14, 0.25]} />
          <meshStandardMaterial color={pantsColor} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.09, 0]}>
          <boxGeometry args={[0.45, 0.06, 0.27]} />
          <meshStandardMaterial color="#f59e0b" metalness={0.5} roughness={0.35} />
        </mesh>

        {/* Articulated Upper Torso */}
        <group ref={torsoRef} position={[0, 0.12, 0]}>
          {/* Chest */}
          <mesh position={[0, 0.28, 0]} castShadow={castShadow}>
            <boxGeometry args={[0.48, 0.48, 0.26]} />
            <meshStandardMaterial color={clothesColor} roughness={0.55} />
          </mesh>
          {/* Jacket Lapels / Collar */}
          <mesh position={[0, 0.51, -0.02]} castShadow={castShadow}>
            <cylinderGeometry args={[0.16, 0.2, 0.1, 10]} />
            <meshStandardMaterial color={clothesColor} roughness={0.5} />
          </mesh>
          {/* Dynamic Cape / Coat Tail */}
          {capeColor && (
            <mesh ref={capeRef} position={[0, 0.45, 0.16]} castShadow={castShadow}>
              <boxGeometry args={[0.52, 0.85, 0.04]} />
              <meshStandardMaterial color={capeColor} roughness={0.7} />
            </mesh>
          )}

          {/* Sculpted Anime Head & Hair */}
          <group ref={headRef} position={[0, 0.72, 0]}>
            <mesh castShadow={castShadow}>
              <sphereGeometry args={[0.21, 16, 16]} />
              <meshStandardMaterial color={skinColor} roughness={0.65} />
            </mesh>
            {/* Anime Eyes (Facing -Z) */}
            <mesh position={[-0.075, 0.02, -0.185]}>
              <boxGeometry args={[0.055, 0.045, 0.02]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
            <mesh position={[0.075, 0.02, -0.185]}>
              <boxGeometry args={[0.055, 0.045, 0.02]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
            <mesh position={[-0.072, 0.032, -0.197]}>
              <boxGeometry args={[0.02, 0.02, 0.01]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh position={[0.078, 0.032, -0.197]}>
              <boxGeometry args={[0.02, 0.02, 0.01]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* Layered Anime Hair */}
            <mesh position={[0, 0.08, 0.02]} castShadow={castShadow}>
              <sphereGeometry args={[0.225, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
              <meshStandardMaterial color={hairColor} roughness={0.75} />
            </mesh>
            <mesh position={[0, 0.12, -0.16]} rotation={[0.45, 0, 0]}>
              <coneGeometry args={[0.14, 0.22, 6]} />
              <meshStandardMaterial color={hairColor} roughness={0.75} />
            </mesh>
          </group>

          {/* Left Articulated Arm (Shoulder -> Elbow -> Fist / Off-hand Blade) */}
          <group ref={leftShoulder} position={[-0.31, 0.44, 0]}>
            <mesh castShadow={castShadow}>
              <sphereGeometry args={[0.095, 10, 10]} />
              <meshStandardMaterial color={clothesColor} />
            </mesh>
            <mesh position={[0, -0.15, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.075, 0.068, 0.28, 10]} />
              <meshStandardMaterial color={clothesColor} />
            </mesh>
            <group ref={leftElbow} position={[0, -0.3, 0]}>
              <mesh position={[0, -0.14, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.065, 0.058, 0.26, 10]} />
                <meshStandardMaterial color={skinColor} />
              </mesh>
              <mesh position={[0, -0.28, 0]} castShadow={castShadow}>
                <sphereGeometry args={[0.065, 10, 10]} />
                <meshStandardMaterial color={skinColor} />
              </mesh>
              {toolType === 'dual_sword' && (
                <SwordBlade color={swordColor} castShadow={castShadow} />
              )}
            </group>
          </group>

          {/* Right Articulated Arm (Shoulder -> Elbow -> Fist / Weapon) */}
          <group ref={rightShoulder} position={[0.31, 0.44, 0]}>
            <mesh castShadow={castShadow}>
              <sphereGeometry args={[0.095, 10, 10]} />
              <meshStandardMaterial color={clothesColor} />
            </mesh>
            <mesh position={[0, -0.15, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.075, 0.068, 0.28, 10]} />
              <meshStandardMaterial color={clothesColor} />
            </mesh>
            <group ref={rightElbow} position={[0, -0.3, 0]}>
              <mesh position={[0, -0.14, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.065, 0.058, 0.26, 10]} />
                <meshStandardMaterial color={skinColor} />
              </mesh>
              <mesh position={[0, -0.28, 0]} castShadow={castShadow}>
                <sphereGeometry args={[0.065, 10, 10]} />
                <meshStandardMaterial color={skinColor} />
              </mesh>
              {(toolType === 'sword' || toolType === 'dual_sword') && (
                <SwordBlade color={swordColor} castShadow={castShadow} />
              )}
              {toolType === 'gun' && (
                <group position={[0, -0.28, -0.16]}>
                  <mesh castShadow={castShadow}>
                    <boxGeometry args={[0.07, 0.09, 0.36]} />
                    <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
                  </mesh>
                  <mesh position={[0, -0.06, 0.1]}>
                    <boxGeometry args={[0.06, 0.14, 0.08]} />
                    <meshStandardMaterial color="#78350f" />
                  </mesh>
                </group>
              )}
            </group>
          </group>
        </group>

        {/* Left Articulated Leg (Hip at y=0.78 -> Knee at -0.36 -> Boot bottom at -0.78 => World Y=0) */}
        <group ref={leftHip} position={[-0.13, 0, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[0.095, 0.082, 0.36, 10]} />
            <meshStandardMaterial color={pantsColor} />
          </mesh>
          <group ref={leftKnee} position={[0, -0.36, 0]}>
            <mesh position={[0, -0.17, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.08, 0.068, 0.34, 10]} />
              <meshStandardMaterial color={pantsColor} />
            </mesh>
            {/* Combat Boot (bottom strictly at y=-0.42 relative to knee => 0.78-0.36-0.42 = 0) */}
            <mesh position={[0, -0.36, -0.05]} castShadow={castShadow}>
              <boxGeometry args={[0.16, 0.12, 0.28]} />
              <meshStandardMaterial color="#18181b" roughness={0.5} />
            </mesh>
          </group>
        </group>

        {/* Right Articulated Leg */}
        <group ref={rightHip} position={[0.13, 0, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[0.095, 0.082, 0.36, 10]} />
            <meshStandardMaterial color={pantsColor} />
          </mesh>
          <group ref={rightKnee} position={[0, -0.36, 0]}>
            <mesh position={[0, -0.17, 0]} castShadow={castShadow}>
              <cylinderGeometry args={[0.08, 0.068, 0.34, 10]} />
              <meshStandardMaterial color={pantsColor} />
            </mesh>
            <mesh position={[0, -0.36, -0.05]} castShadow={castShadow}>
              <boxGeometry args={[0.16, 0.12, 0.28]} />
              <meshStandardMaterial color="#18181b" roughness={0.5} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
});

function SwordBlade({
  color,
  castShadow,
}: {
  color: string;
  castShadow: boolean;
}) {
  return (
    <group position={[0, -0.28, -0.45]} rotation={[Math.PI / 2, 0, 0]}>
      {/* Handle */}
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.24, 8]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      {/* Crossguard */}
      <mesh position={[0, 0.3, 0]}>
        <boxGeometry args={[0.16, 0.03, 0.16]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.2} />
      </mesh>
      {/* Blade */}
      <mesh position={[0, -0.18, 0]} castShadow={castShadow}>
        <boxGeometry args={[0.035, 0.96, 0.09]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.22}
          metalness={0.9}
          roughness={0.15}
        />
      </mesh>
    </group>
  );
}
