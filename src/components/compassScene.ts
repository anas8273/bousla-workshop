import * as THREE from 'three';

type Current<T> = { readonly current: T };

export function mountCompassScene(
  container: HTMLDivElement,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  targetAngleRef: Current<number>,
  pointerRef: Current<{ x: number; y: number }>,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  const width = container.clientWidth || 380;
  const height = container.clientHeight || 380;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
  function frameCompass(aspect: number) {
    camera.aspect = aspect;
    // Keep the outer ring inside the shorter edge, including portrait layouts.
    camera.position.set(0, 0.05, 7.15 / Math.min(1, aspect));
    camera.updateProjectionMatrix();
  }
  frameCompass(width / height);

  // Studio bright sunlit lighting
  const hemi = new THREE.HemisphereLight(0xffffff, 0xc7dbfc, 1.35);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(4, 6, 6);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
  rimLight.position.set(-5, 3, -3);
  scene.add(rimLight);

  const tealFill = new THREE.PointLight(0x0d9488, 1.1, 14);
  tealFill.position.set(3, -2.5, 3);
  scene.add(tealFill);

  const goldAccentLight = new THREE.PointLight(0xf59e0b, 1.3, 14);
  goldAccentLight.position.set(-3.5, 3.2, 4);
  scene.add(goldAccentLight);

  // Root compass group
  const root = new THREE.Group();
  scene.add(root);

  // Floating 3D Orbital Star/Light Particles around the compass
  const particleCount = 72;
  const pPositions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const r = 2.0 + Math.random() * 1.45;
    const theta = Math.random() * Math.PI * 2;
    const phi = (Math.random() - 0.5) * Math.PI * 0.85;
    pPositions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
    pPositions[i * 3 + 1] = Math.sin(phi) * r * 0.78;
    pPositions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r * 0.65;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  const particleMat = new THREE.PointsMaterial({
    color: 0xd97706,
    size: 0.055,
    transparent: true,
    opacity: 0.65,
    sizeAttenuation: true,
  });
  const particleCloud = new THREE.Points(particleGeo, particleMat);
  root.add(particleCloud);

  // Compass body group (floats gently in space)
  const compassGroup = new THREE.Group();
  compassGroup.position.set(0, 0.05, 0);
  root.add(compassGroup);

  // Outer Royal Sapphire Brushed Metallic Bezel
  const outerRingGeo = new THREE.TorusGeometry(1.58, 0.21, 36, 96);
  const outerRingMat = new THREE.MeshStandardMaterial({
    color: 0x162b66,
    roughness: 0.2,
    metalness: 0.78,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  compassGroup.add(outerRing);

  // Luxury Champagne Gold Inner Trim Ring
  const trimGeo = new THREE.TorusGeometry(1.37, 0.06, 24, 84);
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe6b84c,
    roughness: 0.16,
    metalness: 0.9,
    emissive: 0x92400e,
    emissiveIntensity: 0.12,
  });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.z = 0.11;
  compassGroup.add(trim);

  // Outer Golden Astrolabe Gimbal Ring (slowly precessing in 3D!)
  const gimbalGeo = new THREE.TorusGeometry(2.02, 0.025, 16, 96);
  const gimbalMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.2,
    metalness: 0.88,
    transparent: true,
    opacity: 0.72,
  });
  const gimbalRing = new THREE.Mesh(gimbalGeo, gimbalMat);
  gimbalRing.rotation.x = Math.PI * 0.36;
  gimbalRing.rotation.y = Math.PI * 0.15;
  compassGroup.add(gimbalRing);

  // Recessed Ivory/Pearl Luxury Dial Plate
  const dialGeo = new THREE.CylinderGeometry(1.42, 1.42, 0.16, 64);
  const dialMat = new THREE.MeshStandardMaterial({
    color: 0xfefcf7,
    roughness: 0.25,
    metalness: 0.08,
  });
  const dial = new THREE.Mesh(dialGeo, dialMat);
  dial.rotation.x = Math.PI / 2;
  dial.position.z = -0.04;
  compassGroup.add(dial);

  // 24 radial tick marks (4 cardinal gold + 20 sapphire/slate)
  for (let i = 0; i < 24; i++) {
    const isCardinal = i % 6 === 0;
    const tickGeo = new THREE.BoxGeometry(isCardinal ? 0.065 : 0.022, isCardinal ? 0.24 : 0.1, 0.035);
    const tickMat = new THREE.MeshStandardMaterial({
      color: isCardinal ? 0xd97706 : 0x3b82f6,
      roughness: 0.22,
      metalness: isCardinal ? 0.85 : 0.35,
    });
    const tick = new THREE.Mesh(tickGeo, tickMat);
    const angle = (i / 24) * Math.PI * 2;
    const r = isCardinal ? 1.13 : 1.21;
    tick.position.set(Math.sin(angle) * r, Math.cos(angle) * r, 0.06);
    tick.rotation.z = -angle;
    compassGroup.add(tick);
  }

  // Sculpted 4-point compass rose relief on dial
  const roseMat = new THREE.MeshStandardMaterial({
    color: 0xe2ecfa,
    roughness: 0.28,
    metalness: 0.18,
  });
  for (let i = 0; i < 4; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.92, 4), roseMat);
    const angle = (i * Math.PI) / 2;
    cone.position.set(Math.sin(angle) * 0.44, Math.cos(angle) * 0.44, 0.07);
    cone.rotation.z = -angle;
    compassGroup.add(cone);
  }

  // Two-tone iconic Compass Needle (Cobalt North + Luminous Teal South)
  const needleGroup = new THREE.Group();
  needleGroup.position.z = 0.17;
  compassGroup.add(needleGroup);

  const northGeo = new THREE.ConeGeometry(0.17, 1.15, 4);
  const northMat = new THREE.MeshStandardMaterial({
    color: 0x2553eb,
    roughness: 0.18,
    metalness: 0.35,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.12,
  });
  const northNeedle = new THREE.Mesh(northGeo, northMat);
  northNeedle.position.y = 0.56;
  needleGroup.add(northNeedle);

  const southGeo = new THREE.ConeGeometry(0.17, 1.15, 4);
  const southMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    roughness: 0.18,
    metalness: 0.32,
    emissive: 0x0f766e,
    emissiveIntensity: 0.12,
  });
  const southNeedle = new THREE.Mesh(southGeo, southMat);
  southNeedle.position.y = -0.56;
  southNeedle.rotation.z = Math.PI;
  needleGroup.add(southNeedle);

  // Center metallic brushed gold cap
  const capGeo = new THREE.CylinderGeometry(0.23, 0.26, 0.15, 32);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xf0c250,
    roughness: 0.14,
    metalness: 0.92,
  });
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.rotation.x = Math.PI / 2;
  cap.position.z = 0.08;
  needleGroup.add(cap);

  // Custom GLSL Animated Aurora Energy Halo Ring
  const shaderUniforms = {
    uTime: { value: 0 },
  };
  const haloGeo = new THREE.RingGeometry(1.76, 1.94, 96);
  const haloMat = new THREE.ShaderMaterial({
    uniforms: shaderUniforms,
    transparent: true,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vPos;
      void main() {
        float angle = atan(vPos.y, vPos.x);
        float wave = 0.5 + 0.5 * sin(angle * 3.0 - uTime * 2.1);
        float goldPulse = 0.5 + 0.5 * cos(angle * 2.0 + uTime * 1.4);
        vec3 cobalt = vec3(0.145, 0.325, 0.922);
        vec3 teal = vec3(0.051, 0.580, 0.533);
        vec3 gold = vec3(0.961, 0.620, 0.043);
        vec3 col = mix(cobalt, teal, wave);
        col = mix(col, gold, goldPulse * 0.42);
        float alpha = 0.35 + 0.45 * wave;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.z = -0.22;
  compassGroup.add(halo);

  let visible = true;
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  visibility.observe(container);
  let animId = 0;
  let currentNeedleZ = targetAngleRef.current;
  const clock = new THREE.Clock();

  const animate = () => {
    animId = requestAnimationFrame(animate);
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    shaderUniforms.uTime.value = t;

    // Smooth damped needle rotation toward active station
    const targetZ = targetAngleRef.current;
    currentNeedleZ += (targetZ - currentNeedleZ) * 0.085;
    needleGroup.rotation.z = currentNeedleZ + Math.sin(t * 2.2) * 0.025;

    // Gentle levitation + responsive 3D mouse/touch parallax tilt
    compassGroup.position.y = 0.05 + Math.sin(t * 1.4) * 0.075;
    compassGroup.rotation.y += (pointerRef.current.x * 0.32 - compassGroup.rotation.y) * 0.07;
    compassGroup.rotation.x += (-pointerRef.current.y * 0.24 - compassGroup.rotation.x) * 0.07;

    // Astrolabe gimbal & 3D particle cloud orbit
    gimbalRing.rotation.z = t * 0.35;
    gimbalRing.rotation.y = Math.PI * 0.15 + Math.sin(t * 0.55) * 0.25;
    particleCloud.rotation.y = t * 0.12;
    particleCloud.rotation.x = Math.sin(t * 0.3) * 0.08;

    renderer.render(scene, camera);
  };
  animate();

  const handleResize = () => {
    if (!container) return;
    const w = container.clientWidth || 380;
    const h = container.clientHeight || 380;
    frameCompass(w / h);
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', handleResize);

  return () => {
    cancelAnimationFrame(animId);
    window.removeEventListener('resize', handleResize);
    visibility.disconnect();
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => material.dispose());
      }
    });
    renderer.dispose();
    renderer.domElement.remove();
  };
}
