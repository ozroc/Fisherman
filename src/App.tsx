/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { LucideWaves, LucideWind, LucideAnchor } from 'lucide-react';

// Constants
const WATER_COLOR = 0x001e0f;

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [boatPhase, setBoatPhase] = useState<'approach' | 'orbit'>('approach');
  const [isFishing, setIsFishing] = useState(false);
  const [fishingStatus, setFishingStatus] = useState<string>('Idle');
  const [caughtFish, setCaughtFish] = useState<string | null>(null);
  const [fishImageUrl, setFishImageUrl] = useState<string | null>(null);
  const isFishingRef = useRef(false);
  const fishingStateRef = useRef<'idle' | 'waiting' | 'biting' | 'reeling'>('idle');
  const lastJumpPosRef = useRef<THREE.Vector3 | null>(null);
  const lastJumpTimeRef = useRef<number>(0);
  const targetSplashPointRef = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // --- Scene Setup ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    containerRef.current.appendChild(renderer.domElement);

    // --- Lighting ---
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 10, 7);
    scene.add(directionalLight);

    const sun = new THREE.Vector3();
    const sky = new Sky();
    sky.scale.setScalar(10000);
    scene.add(sky);

    const skyUniforms = sky.material.uniforms;
    skyUniforms['turbidity'].value = 10;
    skyUniforms['rayleigh'].value = 2;
    skyUniforms['mieCoefficient'].value = 0.005;
    skyUniforms['mieDirectionalG'].value = 0.8;

    // Sunset position
    const phi = THREE.MathUtils.degToRad(88);
    const theta = THREE.MathUtils.degToRad(180);
    sun.setFromSphericalCoords(1, phi, theta);
    skyUniforms['sunPosition'].value.copy(sun);

    // --- Water ---
    const waterGeometry = new THREE.PlaneGeometry(10000, 10000);
    const water = new Water(waterGeometry, {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals: new THREE.TextureLoader().load(
        'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/textures/waternormals.jpg',
        (texture) => {
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        }
      ),
      sunDirection: new THREE.Vector3(),
      sunColor: 0xffffff,
      waterColor: WATER_COLOR,
      distortionScale: 3.7,
      fog: scene.fog !== undefined,
    });
    water.rotation.x = -Math.PI / 2;
    scene.add(water);

    // --- Boat ---
    const boatGeo = new THREE.BoxGeometry(2, 0.4, 5);
    const boatMat = new THREE.MeshStandardMaterial({ color: 0x4a3728 }); // Wood color
    const boat = new THREE.Mesh(boatGeo, boatMat);
    boat.position.set(0, 0.2, -40); // Fixed position closer to island
    scene.add(boat);

    // --- Island ---
    const islandGroup = new THREE.Group();
    islandGroup.position.set(0, -0.5, -100);
    scene.add(islandGroup);

    // Sand mound
    const sandGeo = new THREE.CylinderGeometry(20, 25, 5, 32);
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xedc9af });
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.position.y = 2.5;
    islandGroup.add(sand);

    // Palm Trees
    const createPalmTree = (x: number, z: number) => {
      const group = new THREE.Group();
      // Trunk
      const trunkGeo = new THREE.CylinderGeometry(0.2, 0.4, 6, 8);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 3;
      trunk.rotation.z = (Math.random() - 0.5) * 0.2; // Slight lean
      group.add(trunk);
      
      // Leaves
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d5a27, side: THREE.DoubleSide });
      for (let i = 0; i < 8; i++) {
        const leafGeo = new THREE.PlaneGeometry(1.5, 4);
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.position.y = 6;
        leaf.rotation.x = Math.PI / 2.5;
        leaf.rotation.z = (i / 8) * Math.PI * 2;
        leaf.translateY(2);
        group.add(leaf);
      }
      group.position.set(x, 4.5, z);
      return group;
    };

    islandGroup.add(createPalmTree(5, 5));
    islandGroup.add(createPalmTree(-8, 2));
    islandGroup.add(createPalmTree(2, -10));
    islandGroup.add(createPalmTree(-5, -6));

    // --- Fishing Rod ---
    const rodGroup = new THREE.Group();
    
    // Rod
    const rodPartGeo = new THREE.CylinderGeometry(0.01, 0.03, 4, 8);
    const rodPartMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
    const rodPart = new THREE.Mesh(rodPartGeo, rodPartMat);
    rodPart.rotation.x = Math.PI / 4; // Tilted forward and up
    rodPart.position.set(0, 1.4, 1.4); // Centered so tip is at (0, 2.8, 2.8)
    rodGroup.add(rodPart);
    
    // Reel
    const reelPartGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.15, 16);
    const reelPartMat = new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.8, roughness: 0.2 });
    const reelPart = new THREE.Mesh(reelPartGeo, reelPartMat);
    reelPart.position.set(0, 0.2, 0.2);
    reelPart.rotation.z = Math.PI / 2;
    rodGroup.add(reelPart);
    
    // Line
    const linePoints = [
      new THREE.Vector3(0, 2.8, 2.8), // Tip of rod
      new THREE.Vector3(0, -4, 5)    // Initial line end
    ];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });
    const line = new THREE.Line(lineGeo, lineMat);
    rodGroup.add(line);

    rodGroup.position.set(0.5, 0.15, 0.50); // Positioned to be clearly visible in front of camera
    rodGroup.rotation.y = -0.2;
    rodGroup.visible = false;
    boat.add(rodGroup);

    // --- Ripple System ---
    const ripples: { mesh: THREE.Mesh; startTime: number; duration: number }[] = [];
    const rippleGeo = new THREE.RingGeometry(0.1, 0.15, 32);
    
    const createRipple = (pos: THREE.Vector3) => {
      [0, 400, 800].forEach((delay) => {
        const startTime = performance.now() + delay;
        const rippleMat = new THREE.MeshBasicMaterial({ 
          color: 0xffffff, 
          transparent: true, 
          opacity: 0, 
          side: THREE.DoubleSide 
        });
        const ripple = new THREE.Mesh(rippleGeo, rippleMat);
        ripple.position.copy(pos);
        ripple.position.y = 0.05; // Slightly above water
        ripple.rotation.x = -Math.PI / 2;
        scene.add(ripple);
        ripples.push({ mesh: ripple, startTime, duration: 2500 });
      });
    };

    // --- Fish System ---
    const fishGroup = new THREE.Group();
    scene.add(fishGroup);

    const fishGeo = new THREE.CapsuleGeometry(0.1, 0.3, 4, 8);
    const fishMat = new THREE.MeshStandardMaterial({ color: 0x3a7ebf, metalness: 0.6, roughness: 0.3 });
    
    const createJumpingFish = (startPos: THREE.Vector3) => {
      // Randomize fish properties
      const jumpDuration = 1000 + Math.random() * 1000;
      const jumpHeight = 1.5 + Math.random() * 2.5;
      const jumpDistance = 3 + Math.random() * 7;
      const jumpAngle = Math.random() * Math.PI * 2;
      const fishScale = 0.8 + Math.random() * 0.7;
      
      const endPos = new THREE.Vector3(
        startPos.x + Math.cos(jumpAngle) * jumpDistance,
        0,
        startPos.z + Math.sin(jumpAngle) * jumpDistance
      );

      const fish = new THREE.Mesh(fishGeo, fishMat.clone());
      (fish.material as THREE.MeshStandardMaterial).color.setHSL(0.55 + Math.random() * 0.1, 0.5, 0.4 + Math.random() * 0.2);
      fish.scale.setScalar(fishScale);
      fish.position.copy(startPos);
      fish.position.y = -0.5;
      fishGroup.add(fish);
      
      createRipple(startPos); // Splash when starting jump
      
      const startTime = performance.now();
      
      const animateJump = () => {
        const elapsed = performance.now() - startTime;
        const progress = elapsed / jumpDuration;
        
        if (progress < 1) {
          // Parabolic jump
          const y = Math.sin(progress * Math.PI) * jumpHeight - 0.5;
          
          // Horizontal interpolation
          fish.position.x = THREE.MathUtils.lerp(startPos.x, endPos.x, progress);
          fish.position.z = THREE.MathUtils.lerp(startPos.z, endPos.z, progress);
          fish.position.y = y;
          
          // Rotation: Look in direction of jump
          const nextProgress = Math.min(1, progress + 0.01);
          const nextX = THREE.MathUtils.lerp(startPos.x, endPos.x, nextProgress);
          const nextZ = THREE.MathUtils.lerp(startPos.z, endPos.z, nextProgress);
          const nextY = Math.sin(nextProgress * Math.PI) * jumpHeight - 0.5;
          fish.lookAt(nextX, nextY, nextZ);
          fish.rotateX(Math.PI / 2);
          
          requestAnimationFrame(animateJump);
        } else {
          createRipple(endPos); // Splash when landing
          fishGroup.remove(fish);
          (fish.material as THREE.MeshStandardMaterial).dispose();
        }
      };
      animateJump();
    };

    // --- Bird System ---
    const birdsGroup = new THREE.Group();
    scene.add(birdsGroup);

    const createBird = () => {
      const bird = new THREE.Group();
      const wingGeo = new THREE.PlaneGeometry(0.5, 0.2);
      const wingMat = new THREE.MeshStandardMaterial({ color: 0x111111, side: THREE.DoubleSide });
      
      const leftWing = new THREE.Mesh(wingGeo, wingMat);
      leftWing.position.x = -0.25;
      bird.add(leftWing);
      
      const rightWing = new THREE.Mesh(wingGeo, wingMat);
      rightWing.position.x = 0.25;
      bird.add(rightWing);
      
      const angle = Math.random() * Math.PI * 2;
      const radius = 40 + Math.random() * 60;
      bird.position.set(Math.cos(angle) * radius, 8 + Math.random() * 12, Math.sin(angle) * radius);
      
      birdsGroup.add(bird);
      
      const speed = 0.02 + Math.random() * 0.05;
      const flapSpeed = 5 + Math.random() * 5;
      
      return { mesh: bird, leftWing, rightWing, speed, flapSpeed, angle, radius };
    };

    const birds: any[] = [];
    for (let i = 0; i < 8; i++) birds.push(createBird());

    // Camera setup (First-person on boat)
    const cameraOffset = new THREE.Vector3(0, 1.5, 0.5); 
    camera.position.copy(boat.position).add(cameraOffset);

    // --- Stars ---
    const starsGeo = new THREE.BufferGeometry();
    const starsCount = 4000;
    const starsPositions = new Float32Array(starsCount * 3);
    for (let i = 0; i < starsCount; i++) {
      const r = 800 + Math.random() * 200;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starsPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starsPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starsPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starsPositions, 3));
    const starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, transparent: true, opacity: 0 });
    const stars = new THREE.Points(starsGeo, starsMat);
    scene.add(stars);

    // --- Moon ---
    const moonGeo = new THREE.SphereGeometry(15, 32, 32);
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xffffcc });
    const moon = new THREE.Mesh(moonGeo, moonMat);
    scene.add(moon);

    // --- Animation State ---
    let currentPhase: 'approach' | 'orbit' = 'approach';
    const islandTarget = new THREE.Vector3(0, 0.2, -100);
    const orbitRadius = 60;
    let orbitAngle = 0;

    // Camera Look Controls
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let startTimeClick = 0;

    const onMouseDown = (e: MouseEvent) => { 
      isDragging = true; 
      startX = e.clientX;
      startY = e.clientY;
      startTimeClick = performance.now();
    };
    
    const fishTypes = [
      { name: 'Cod', image: 'https://images.unsplash.com/photo-1534120247760-c44c3e4a62f1?auto=format&fit=crop&w=400&q=80' },
      { name: 'Goldfish', image: 'https://images.unsplash.com/photo-1522069169874-c58ec4b76be5?auto=format&fit=crop&w=400&q=80' },
      { name: 'Salmon', image: 'https://images.unsplash.com/photo-1598331668826-20cecc596b86?auto=format&fit=crop&w=400&q=80' },
      { name: 'Bass', image: 'https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?auto=format&fit=crop&w=400&q=80' },
      { name: 'Trout', image: 'https://images.unsplash.com/photo-1518291344630-4857135fb581?auto=format&fit=crop&w=400&q=80' },
      { name: 'Clownfish', image: 'https://images.unsplash.com/photo-1524704654690-b56c05c78a00?auto=format&fit=crop&w=400&q=80' },
      { name: 'Blue Marlin', image: 'https://images.unsplash.com/photo-1559564484-e484c204390a?auto=format&fit=crop&w=400&q=80' },
      { name: 'Betta Fish', image: 'https://images.unsplash.com/photo-1534567059665-3f9ee062678c?auto=format&fit=crop&w=400&q=80' }
    ];

    const onMouseUp = (e: MouseEvent) => { 
      isDragging = false; 
      const rect = renderer.domElement.getBoundingClientRect();
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      const duration = performance.now() - startTimeClick;
      
      if (dist < 30 && duration < 500) {
        // Raycast to water
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        camera.updateMatrixWorld();
        raycaster.setFromCamera(mouse, camera);
        
        const intersects = raycaster.intersectObject(water, false);
        
        // Fallback point if raycast fails (50 units in front of boat)
        const boatForward = new THREE.Vector3(0, 0, 1).applyQuaternion(boat.quaternion);
        const fallbackPoint = boat.position.clone().add(boatForward.multiplyScalar(5));
        const point = intersects.length > 0 ? intersects[0].point : fallbackPoint;
        
        if (point) {
          if (fishingStateRef.current === 'idle') {
            // Start Fishing
            isFishingRef.current = true;
            setIsFishing(true);
            fishingStateRef.current = 'waiting';
            setFishingStatus('Waiting for bite...');
            setCaughtFish(null);
            setFishImageUrl(null);
            targetSplashPointRef.current = point.clone();
            
            // Initial orientation
            boat.updateMatrixWorld();
            rodGroup.lookAt(point);
            rodGroup.updateMatrixWorld();
            
            // Position line end at water (in rodGroup local space)
            const localPoint = rodGroup.worldToLocal(point.clone());
            linePoints[1].copy(localPoint);
            line.geometry.setFromPoints(linePoints);
            
            // Create ripple at splash point
            createRipple(point);
            
            // Check if near a recent jump
            if (lastJumpPosRef.current) {
              const d = point.distanceTo(lastJumpPosRef.current);
              const timeSinceJump = performance.now() - lastJumpTimeRef.current;
              
              if (d < 15 && timeSinceJump < 8000) {
                // Bite after random delay
                setTimeout(() => {
                  if (fishingStateRef.current === 'waiting') {
                    fishingStateRef.current = 'biting';
                    setFishingStatus('PULL NOW!');
                  }
                }, 1000 + Math.random() * 2000);
              }
            }
          } else if (fishingStateRef.current === 'biting') {
            // Catch fish
            fishingStateRef.current = 'reeling';
            setFishingStatus('Caught something!');
            const fishData = fishTypes[Math.floor(Math.random() * fishTypes.length)];
            setCaughtFish(fishData.name);
            setFishImageUrl(fishData.image);
            
            setTimeout(() => {
              fishingStateRef.current = 'idle';
              setIsFishing(false);
              isFishingRef.current = false;
              setFishingStatus('Idle');
            }, 4000);
          } else {
            // Reset
            fishingStateRef.current = 'idle';
            setIsFishing(false);
            isFishingRef.current = false;
            setFishingStatus('Idle');
            setCaughtFish(null);
            setFishImageUrl(null);
          }
        }
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      // No longer used for looking, but kept for consistency if needed
    };

    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    // --- Game Loop ---
    const startTime = performance.now();
    let lastFishJumpTime = 0;

    const animate = () => {
      requestAnimationFrame(animate);
      const delta = (performance.now() - startTime) / 1000;
      const now = performance.now();

      // Sun Cycle Logic (3 minutes = 180 seconds)
      const cycleDuration = 180;
      const linearProgress = (delta % cycleDuration) / cycleDuration;
      const linearAngle = linearProgress * Math.PI * 2;
      
      // Non-linear angle to slow down at horizon (0 and PI)
      const sunAngle = linearAngle - 0.4 * Math.sin(2 * linearAngle);
      
      // Sun position: Rises right (+X), sets left (-X)
      const sunX = Math.cos(sunAngle) * 400;
      const sunY = Math.sin(sunAngle) * 400;
      const sunZ = -200;
      
      const sunPos = new THREE.Vector3(sunX, sunY, sunZ);
      sky.material.uniforms['sunPosition'].value.copy(sunPos);
      directionalLight.position.copy(sunPos);
      water.material.uniforms['sunDirection'].value.copy(sunPos.clone().normalize());

      // Moon position (opposite to sun)
      const moonAngle = sunAngle + Math.PI;
      moon.position.set(Math.cos(moonAngle) * 400, Math.sin(moonAngle) * 400, -200);

      // Adjust lighting based on sun height
      const dayIntensity = Math.max(0, Math.sin(sunAngle));
      directionalLight.intensity = dayIntensity * 1.0;
      ambientLight.intensity = 0.2 + dayIntensity * 0.4;
      
      // Stars opacity
      stars.material.opacity = Math.max(0, -Math.sin(sunAngle));
      
      // Bioluminescence & Night Effects
      if (sunY < 0) {
        // Night time
        const nightIntensity = Math.min(1, Math.abs(sunY) / 400);
        const bioColor = new THREE.Color(0x003366).lerp(new THREE.Color(0x00ffff), nightIntensity * 0.5);
        water.material.uniforms['waterColor'].value.copy(bioColor);
        ambientLight.color.setHex(0x001133); // Deep blue night light
        ambientLight.intensity = 0.3;
      } else {
        // Day time
        water.material.uniforms['waterColor'].value.setHex(WATER_COLOR);
        ambientLight.color.setHex(0xffffff);
      }

      // Fish Jumping Logic
      if (now - lastFishJumpTime > 3000 + Math.random() * 5000) {
        lastFishJumpTime = now;
        const angle = Math.random() * Math.PI * 2;
        const dist = 20 + Math.random() * 30;
        const jumpPos = new THREE.Vector3(
          boat.position.x + Math.cos(angle) * dist,
          0,
          boat.position.z + Math.sin(angle) * dist
        );
        createJumpingFish(jumpPos);
        lastJumpPosRef.current = jumpPos;
        lastJumpTimeRef.current = now;
      }

      // Boat Movement Logic - DISABLED as requested
      /*
      if (currentPhase === 'approach') {
        const toIsland = islandTarget.clone().sub(boat.position);
        const dist = toIsland.length();
        if (dist > orbitRadius) {
          const dir = toIsland.normalize();
          boat.position.add(dir.multiplyScalar(0.05)); // Slower approach (was 0.15)
          boat.lookAt(islandTarget);
        } else {
          currentPhase = 'orbit';
          setBoatPhase('orbit');
          orbitAngle = Math.atan2(boat.position.z - islandTarget.z, boat.position.x - islandTarget.x);
        }
      } else {
        orbitAngle -= 0.001; // Slower orbit (was 0.003)
        boat.position.x = islandTarget.x + Math.cos(orbitAngle) * orbitRadius;
        boat.position.z = islandTarget.z + Math.sin(orbitAngle) * orbitRadius;
        
        // Look ahead in the orbit
        const nextAngle = orbitAngle - 0.01;
        const nextPos = new THREE.Vector3(
          islandTarget.x + Math.cos(nextAngle) * orbitRadius,
          boat.position.y,
          islandTarget.z + Math.sin(nextAngle) * orbitRadius
        );
        boat.lookAt(nextPos);
      }
      */
      
      // Boat is fixed, but let's keep it looking at the island
      boat.lookAt(islandTarget);

      // Gentle Swaying (Balanceo) - Kept commented as per user's last edit
      // const swayZ = Math.sin(delta * 0.8) * 0.04;
      // const swayX = Math.sin(delta * 0.6) * 0.03;
      // boat.rotation.z += swayZ;
      // boat.rotation.x += swayX;
      // boat.position.y = 0.2 + Math.sin(delta * 0.5) * 0.05;

      // Camera Follow - Boat is fixed so this stays stable
      const camPos = new THREE.Vector3(0, 1.5, 0.5).applyQuaternion(boat.quaternion).add(boat.position);
      camera.position.copy(camPos); // No lerp needed for fixed boat
      
      // Always look at the island
      const lookAtTarget = islandTarget.clone().add(new THREE.Vector3(0, 2, 0)); // Look at island center
      camera.lookAt(lookAtTarget);

      // Water Animation
      water.material.uniforms['time'].value += 1.0 / 60.0;

      // Update Rod Visibility
      rodGroup.visible = isFishingRef.current;
      
      if (isFishingRef.current && targetSplashPointRef.current) {
        // Keep rod pointed at target world position
        boat.updateMatrixWorld();
        rodGroup.lookAt(targetSplashPointRef.current);
        rodGroup.updateMatrixWorld();
        
        // Update line end point in local space
        const localPoint = rodGroup.worldToLocal(targetSplashPointRef.current.clone()).add(new THREE.Vector3(0, -0.15, 0)); //PABLO 2
        linePoints[1].copy(localPoint);
        line.geometry.setFromPoints(linePoints);
      }

      // Bird Animation
      birds.forEach(bird => {
        bird.angle += bird.speed * 0.1;
        const radius = bird.radius;
        bird.mesh.position.x = Math.cos(bird.angle) * radius;
        bird.mesh.position.z = Math.sin(bird.angle) * radius;
        bird.mesh.lookAt(new THREE.Vector3(Math.cos(bird.angle + 0.1) * radius, bird.mesh.position.y, Math.sin(bird.angle + 0.1) * radius));
        
        const flap = Math.sin(delta * bird.flapSpeed) * 0.5;
        bird.leftWing.rotation.z = flap;
        bird.rightWing.rotation.z = -flap;
      });

      // Ripple Animation
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        if (now < r.startTime) continue;

        const elapsed = now - r.startTime;
        const progress = elapsed / r.duration;

        if (progress < 1) {
          const scale = 1 + progress * 15;
          r.mesh.scale.set(scale, scale, 1);
          (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.4 * (1 - progress);
        } else {
          scene.remove(r.mesh);
          r.mesh.geometry.dispose();
          (r.mesh.material as THREE.MeshBasicMaterial).dispose();
          ripples.splice(i, 1);
        }
      }
      
      // Rod Shake if biting
      if (fishingStateRef.current === 'biting') {
        rodGroup.rotation.x = Math.sin(now * 50) * 0.1;
        rodGroup.rotation.z = Math.cos(now * 40) * 0.1;
      } else {
        rodGroup.rotation.x = 0;
        rodGroup.rotation.z = 0;
      }

      renderer.render(scene, camera);
    };

    setLoading(false);
    animate();

    // --- Cleanup ---
    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      if (containerRef.current) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden font-sans">
      <div ref={containerRef} className="w-full h-full" />

      {/* UI Overlay */}
      <div className="absolute top-0 left-0 w-full p-8 pointer-events-none flex justify-between items-start">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-light tracking-widest text-white/90 uppercase">Fisherman</h1>
          <p className="text-xs tracking-[0.2em] text-white/50 uppercase">Peaceful Waters</p>
        </div>
        
        <div className="flex gap-8 bg-black/20 backdrop-blur-md p-6 rounded-2xl border border-white/10 pointer-events-auto">
          <div className="flex flex-col items-center">
            <LucideAnchor className="w-4 h-4 text-white/40 mb-2" />
            <span className="text-2xl font-mono text-white">
              {fishingStatus}
            </span>
            <span className="text-[10px] uppercase tracking-widest text-white/40">Status</span>
          </div>
          {caughtFish && (
            <>
              <div className="w-[1px] bg-white/10 h-12 self-center" />
              <div className="flex flex-col items-center">
                <span className="text-2xl font-mono text-emerald-400 animate-bounce">{caughtFish}</span>
                <span className="text-[10px] uppercase tracking-widest text-white/40">Caught!</span>
              </div>
              {fishImageUrl && (
                <div className="ml-4 overflow-hidden rounded-lg border border-white/20 w-24 h-18">
                  <img 
                    src={fishImageUrl} 
                    alt={caughtFish} 
                    className="w-full h-full object-cover" 
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
            </>
          )}
          <div className="w-[1px] bg-white/10 h-12 self-center" />
          <div className="flex flex-col items-center">
            <LucideWaves className="w-4 h-4 text-white/40 mb-2" />
            <span className="text-2xl font-mono text-white">Calm</span>
            <span className="text-[10px] uppercase tracking-widest text-white/40">Sea State</span>
          </div>
          <div className="w-[1px] bg-white/10 h-12 self-center" />
          <div className="flex flex-col items-center">
            <LucideWind className="w-4 h-4 text-white/40 mb-2" />
            <span className="text-2xl font-mono text-white">Light</span>
            <span className="text-[10px] uppercase tracking-widest text-white/40">Breeze</span>
          </div>
        </div>
      </div>

      {/* Quote */}
      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 pointer-events-none text-center flex flex-col gap-4">
        <p className="text-white/30 italic text-sm tracking-widest uppercase">
          "The charm of fishing is that it is the pursuit of what is elusive but attainable, a perpetual series of occasions for hope."
        </p>
        <p className="text-white/20 text-[10px] uppercase tracking-[0.4em]">
          Click on jumping fish to cast • Click when rod shakes to pull
        </p>
      </div>

      {/* Loading Screen */}
      {loading && (
        <div className="absolute inset-0 bg-black flex items-center justify-center z-[100]">
          <div className="flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-white/10 border-t-white rounded-full animate-spin" />
            <p className="text-white/40 uppercase tracking-[0.3em] text-[10px]">Preparing the boat...</p>
          </div>
        </div>
      )}
    </div>
  );
}
