import "./styles.css";

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const WORLD_ASSET = "/capy-blade2-baked-look_no-sky.glb";
const CAPY_ASSET = "/capy2-fixed.glb";
const SKYBOX_ASSET = "/black-skybox.png";
const DRACO_DECODER_PATH = "/draco/gltf/";
const REFERENCE_CAMERA_POSITION = new THREE.Vector3(-4.9, 5.4, 7.5);
const REFERENCE_CAMERA_TARGET = new THREE.Vector3(1.6, 2.4, 0.9);
const REFERENCE_CAMERA_FOCAL_LENGTH = 52;
const SKY_REPEAT = new THREE.Vector2(2.67, 2.67);

const canvas = document.querySelector(".scene");
const loadingEl = document.querySelector(".loading");
const controlPanel = document.querySelector(".control-panel");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.62;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, new THREE.PerspectiveCamera()));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.08,
  0.2,
  0.92,
);
composer.addPass(bloomPass);

let camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(13.364178, 4.916938, 13.810448);
composer.passes[0].camera = camera;

const clock = new THREE.Clock();
const tempBox = new THREE.Box3();
const tempVectorA = new THREE.Vector3();
const tempVectorB = new THREE.Vector3();
const tempVectorC = new THREE.Vector3();
let worldRoot = null;
let skyDomeMesh = null;
const hologramEffects = [];
let capyState = null;
const capyFacingOffset = -Math.PI / 2;
const capyFollowHeight = 0.48;
const capyLookHeight = 0.22;
let toonGradientTexture = null;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const DEFAULT_WORLD_SCALE = 1.18;
const DEFAULT_CAPY_OFFSET = new THREE.Vector3(0, -0.03, 0.55);
const cameraState = {
  yaw: 0,
  pitch: 0.16,
  distance: 1.8,
  minDistance: 0.7,
  maxDistance: 6.2,
};
const worldState = {
  scale: DEFAULT_WORLD_SCALE,
};
const pointerState = {
  dragging: false,
  pointerId: null,
};
const controlBindings = [
  { key: "scale", number: "scale-number", range: "scale-range", step: 0.01, precision: 2 },
  { key: "y", number: "y-number", range: "y-range", step: 0.01, precision: 2 },
  { key: "x", number: "x-number", range: "x-range", step: 0.01, precision: 2 },
  { key: "z", number: "z-number", range: "z-range", step: 0.01, precision: 2 },
  { key: "rotX", number: "rot-x-number", range: "rot-x-range", step: 1, precision: 0 },
  { key: "rotY", number: "rot-y-number", range: "rot-y-range", step: 1, precision: 0 },
  { key: "rotZ", number: "rot-z-number", range: "rot-z-range", step: 1, precision: 0 },
];
const controlElements = Object.fromEntries(
  controlBindings.map((binding) => [
    binding.key,
    {
      ...binding,
      numberInput: document.getElementById(binding.number),
      rangeInput: document.getElementById(binding.range),
    },
  ]),
);

function syncCameraAspect() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

function resetToReferenceCamera() {
  const nextCamera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    0.1,
    1000,
  );
  nextCamera.position.copy(REFERENCE_CAMERA_POSITION);
  nextCamera.setFocalLength(REFERENCE_CAMERA_FOCAL_LENGTH);
  nextCamera.lookAt(REFERENCE_CAMERA_TARGET);
  nextCamera.updateProjectionMatrix();

  camera = nextCamera;
  composer.passes[0].camera = camera;
}

window.__capyViewer = {
  getCameraState() {
    return {
      position: camera.position.toArray(),
      quaternion: camera.quaternion.toArray(),
      focalLength: camera.getFocalLength(),
    };
  },
  getSceneState() {
    return {
      camera: {
        position: camera.position.toArray(),
        quaternion: camera.quaternion.toArray(),
      },
      capy: capyState
        ? {
            position: capyState.root.position.toArray(),
            rotation: capyState.root.rotation.toArray(),
          }
        : null,
      train: worldRoot?.getObjectByName("ttrain001")
        ? {
            position: worldRoot.getObjectByName("ttrain001").position.toArray(),
            rotationY: worldRoot.getObjectByName("ttrain001").rotation.y,
          }
        : null,
    };
  },
  setCameraPose({ position, target, focalLength }) {
    if (position) {
      camera.position.fromArray(position);
    }
    if (target) {
      camera.lookAt(...target);
    }
    if (focalLength) {
      camera.setFocalLength(focalLength);
    }
    camera.updateProjectionMatrix();
  },
};

function roundToStep(value, step) {
  return Math.round(value / step) * step;
}

function formatValue(value, precision) {
  return precision === 0 ? String(Math.round(value)) : value.toFixed(precision);
}

function syncControlsFromState() {
  if (!capyState) {
    return;
  }

  const values = {
    scale: worldState.scale,
    x: capyState.offset.x,
    y: capyState.offset.y,
    z: capyState.offset.z,
    rotX: capyState.rotationOffset.x * RAD2DEG,
    rotY: capyState.rotationOffset.y * RAD2DEG,
    rotZ: capyState.rotationOffset.z * RAD2DEG,
  };

  for (const binding of controlBindings) {
    const value = values[binding.key];
    const formatted = formatValue(value, binding.precision);
    controlElements[binding.key].numberInput.value = formatted;
    controlElements[binding.key].rangeInput.value = String(value);
  }
}

function applyCapyTransform() {
  if (!capyState) {
    return;
  }

  capyState.root.position.copy(capyState.anchorPosition).add(capyState.offset);
  capyState.root.rotation.set(
    capyState.baseRotation.x + capyState.rotationOffset.x,
    capyState.baseRotation.y + capyState.rotationOffset.y,
    capyState.baseRotation.z + capyState.rotationOffset.z,
  );
  capyState.scene.scale.setScalar(capyState.baseSceneScale * capyState.scale);
}

function applyWorldTransform() {
  if (!worldRoot) {
    return;
  }

  worldRoot.scale.setScalar(worldState.scale);
  worldRoot.updateMatrixWorld(true);

  const train = worldRoot.getObjectByName("ttrain001");
  if (capyState && train) {
    capyState.anchorPosition.copy(getTrainAnchorPosition(train));
    capyState.baseRotation.set(0, train.rotation.y + capyFacingOffset, 0);
    applyCapyTransform();
    updateCapyCamera();
  }
}

function setCapyControlValue(key, rawValue, source) {
  if (!capyState || !controlElements[key]) {
    return;
  }

  const binding = controlElements[key];
  const min = Number(binding.rangeInput.min);
  const max = Number(binding.rangeInput.max);
  const nextValue = THREE.MathUtils.clamp(
    roundToStep(Number(rawValue) || 0, binding.step),
    min,
    max,
  );

  switch (key) {
    case "scale":
      worldState.scale = nextValue;
      applyWorldTransform();
      break;
    case "x":
      capyState.offset.x = nextValue;
      break;
    case "y":
      capyState.offset.y = nextValue;
      break;
    case "z":
      capyState.offset.z = nextValue;
      break;
    case "rotX":
      capyState.rotationOffset.x = nextValue * DEG2RAD;
      break;
    case "rotY":
      capyState.rotationOffset.y = nextValue * DEG2RAD;
      break;
    case "rotZ":
      capyState.rotationOffset.z = nextValue * DEG2RAD;
      break;
    default:
      return;
  }

  applyCapyTransform();

  const formatted = formatValue(nextValue, binding.precision);
  if (source !== "number") {
    binding.numberInput.value = formatted;
  }
  if (source !== "range") {
    binding.rangeInput.value = String(nextValue);
  }
}

function attachControlEvents() {
  for (const binding of controlBindings) {
    const control = controlElements[binding.key];
    control.rangeInput.addEventListener("input", (event) => {
      setCapyControlValue(binding.key, event.currentTarget.value, "range");
    });
    control.numberInput.addEventListener("input", (event) => {
      setCapyControlValue(binding.key, event.currentTarget.value, "number");
    });
    control.numberInput.addEventListener("change", () => {
      syncControlsFromState();
    });
  }
}

attachControlEvents();

function preserveMaterials(root) {
  root.traverse((child) => {
    if (!child.isMesh) {
      return;
    }

    child.frustumCulled = false;

    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];

    for (const material of materials) {
      if (!material) {
        continue;
      }

      material.needsUpdate = true;

      if ("map" in material && material.map) {
        material.map.colorSpace = THREE.SRGBColorSpace;
      }

      if ("emissiveMap" in material && material.emissiveMap) {
        material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        material.emissiveIntensity = material.name === "Codex_SkyDome_Mat" ? 0.22 : 0.9;
      }

      if ("envMapIntensity" in material) {
        material.envMapIntensity = 0.0;
      }
    }
  });
}

function getToonGradientTexture() {
  if (toonGradientTexture) {
    return toonGradientTexture;
  }

  const colors = new Uint8Array([
    30, 30, 36, 255,
    92, 84, 110, 255,
    176, 160, 196, 255,
    255, 242, 255, 255,
  ]);
  toonGradientTexture = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
  toonGradientTexture.colorSpace = THREE.SRGBColorSpace;
  toonGradientTexture.magFilter = THREE.NearestFilter;
  toonGradientTexture.minFilter = THREE.NearestFilter;
  toonGradientTexture.wrapS = THREE.ClampToEdgeWrapping;
  toonGradientTexture.wrapT = THREE.ClampToEdgeWrapping;
  toonGradientTexture.generateMipmaps = false;
  toonGradientTexture.needsUpdate = true;
  return toonGradientTexture;
}

function stylizeCapy(root) {
  const pendingOutlines = [];

  root.traverse((child) => {
    if (!child.isMesh) {
      return;
    }

    const baseMaterial = Array.isArray(child.material)
      ? child.material[0]
      : child.material;

    const toonMaterial = new THREE.MeshToonMaterial({
      color: baseMaterial?.color?.clone() ?? new THREE.Color(0xffffff),
      map: baseMaterial?.map ?? null,
      gradientMap: getToonGradientTexture(),
      skinning: child.isSkinnedMesh,
      transparent: !!baseMaterial?.transparent,
      opacity: baseMaterial?.opacity ?? 1,
    });
    toonMaterial.needsUpdate = true;
    child.material = toonMaterial;
    child.castShadow = false;
    child.receiveShadow = false;
    child.frustumCulled = false;

    const outlineMaterial = new THREE.MeshBasicMaterial({
      color: 0x050505,
      side: THREE.BackSide,
      skinning: child.isSkinnedMesh,
    });

    const outlineMesh = child.clone();
    outlineMesh.material = outlineMaterial;
    outlineMesh.name = `${child.name || "capy"}_outline`;
    outlineMesh.renderOrder = child.renderOrder - 1;
    outlineMesh.frustumCulled = false;
    outlineMesh.scale.multiplyScalar(1.035);
    outlineMesh.userData.isCapyOutline = true;
    pendingOutlines.push({ parent: child.parent, outlineMesh });
  });

  for (const { parent, outlineMesh } of pendingOutlines) {
    parent.add(outlineMesh);
  }
}

function extractYawFromQuaternion(quaternion) {
  const forwardVector = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
  return Math.atan2(forwardVector.x, forwardVector.z);
}

function applyHologramEffect(root) {
  const hologramNode = root.getObjectByName("hologram");
  if (!hologramNode) {
    return;
  }

  hologramNode.traverse((child) => {
    if (!child.isMesh || child.userData.hologramOverlayApplied) {
      return;
    }

    const overlayMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uTime: { value: 0 },
        uLineColor: { value: new THREE.Color(0xb14dff) },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPosition;
        varying float vBandNoise;

        float hash(float n) {
          return fract(sin(n) * 43758.5453123);
        }

        void main() {
          vec3 transformed = position + normal * 0.028;
          float bandId = floor(position.y * 14.0 - uTime * 10.0);
          float glitchGate = step(0.88, hash(bandId));
          transformed.x += glitchGate * (hash(position.y + uTime) - 0.5) * 0.08;
          transformed.z += glitchGate * sin(uTime * 18.0 + position.y * 20.0) * 0.025;
          vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
          vWorldPosition = worldPosition.xyz;
          vBandNoise = glitchGate;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uLineColor;
        varying vec3 vWorldPosition;
        varying float vBandNoise;

        void main() {
          float bandField = fract(vWorldPosition.y * 3.12 - uTime * 0.55);
          float ring = smoothstep(0.0, 0.03, bandField) * (1.0 - smoothstep(0.11, 0.15, bandField));
          float core = smoothstep(0.03, 0.055, bandField) * (1.0 - smoothstep(0.075, 0.11, bandField));
          float pulseField = fract(vWorldPosition.y * 0.85 - uTime * 0.22);
          float pulse = smoothstep(0.0, 0.04, pulseField) * (1.0 - smoothstep(0.04, 0.12, pulseField));
          float alpha = ring * (0.24 + core * 0.16 + pulse * 0.22 + vBandNoise * 0.08);
          if (alpha < 0.01) discard;
          vec3 color = uLineColor * (0.88 + core * 0.2 + pulse * 0.2);
          gl_FragColor = vec4(color, min(alpha, 1.0));
        }
      `,
    });

    const overlayMesh = new THREE.Mesh(child.geometry, overlayMaterial);
    overlayMesh.name = `${child.name || "hologram"}_overlay`;
    overlayMesh.position.copy(child.position);
    overlayMesh.quaternion.copy(child.quaternion);
    overlayMesh.scale.copy(child.scale);
    overlayMesh.renderOrder = child.renderOrder + 1;
    overlayMesh.frustumCulled = false;

    child.parent.add(overlayMesh);
    child.userData.hologramOverlayApplied = true;
    hologramEffects.push(overlayMaterial);
  });
}

function tuneImportedLight(light) {
  if (light.name.includes("NeonKey")) {
    light.intensity = 110;
  } else if (light.name.includes("CyanRim")) {
    light.intensity = 180;
  } else if (light.name.includes("MagentaFill")) {
    light.intensity = 14;
  } else if (light.name.includes("CoreGlow")) {
    light.intensity = 55;
  }

  light.distance = 80;
  light.decay = light.isPointLight ? 1.5 : 1.2;

  if (light.isSpotLight) {
    light.angle = 0.95;
    light.penumbra = 0.75;
  }
}

function updateCapyCamera() {
  if (!capyState) {
    return;
  }

  const lookTarget = tempVectorA.copy(capyState.root.position);
  lookTarget.y += capyLookHeight;

  const horizontalDistance = cameraState.distance * Math.cos(cameraState.pitch);
  const desiredPosition = tempVectorB.set(
    lookTarget.x - Math.sin(cameraState.yaw) * horizontalDistance,
    lookTarget.y + Math.sin(cameraState.pitch) * cameraState.distance + capyFollowHeight * 0.18,
    lookTarget.z - Math.cos(cameraState.yaw) * horizontalDistance,
  );

  camera.position.copy(desiredPosition);
  camera.lookAt(lookTarget);
}

function getTrainAnchorPosition(train) {
  tempBox.setFromObject(train);
  const trainTopCenter = tempBox.getCenter(tempVectorA);
  const roofY = tempBox.max.y;

  return tempVectorC.set(trainTopCenter.x, roofY + 0.005, trainTopCenter.z).clone();
}

function placeCapyOnTrain(capyRoot, train) {
  const anchorPosition = getTrainAnchorPosition(train);
  capyRoot.position.copy(anchorPosition);
  return anchorPosition;
}

function setupCapy(gltf) {
  const capyRoot = new THREE.Group();
  capyRoot.name = "CapyPlayer";

  const capyScene = gltf.scene;
  preserveMaterials(capyScene);
  stylizeCapy(capyScene);
  capyRoot.add(capyScene);
  scene.add(capyRoot);

  tempBox.setFromObject(capyScene);
  const size = tempBox.getSize(tempVectorA);
  const desiredHeight = 0.152;
  const scale = desiredHeight / Math.max(size.y, 0.001);
  capyScene.scale.setScalar(scale);

  tempBox.setFromObject(capyScene);
  capyScene.position.y -= tempBox.min.y;

  const train = worldRoot?.getObjectByName("ttrain001");
  let anchorPosition;
  if (train) {
    anchorPosition = placeCapyOnTrain(capyRoot, train);
    capyRoot.rotation.y = train.rotation.y + capyFacingOffset;
  } else {
    capyRoot.position.set(0.63, 1.9, 0.1);
    anchorPosition = capyRoot.position.clone();
  }

  capyState = {
    root: capyRoot,
    scene: capyScene,
    anchorPosition,
    offset: DEFAULT_CAPY_OFFSET.clone(),
    baseRotation: capyRoot.rotation.clone(),
    rotationOffset: new THREE.Vector3(0, 0, 0),
    baseSceneScale: scale,
    scale: 1,
  };

  cameraState.yaw = extractYawFromQuaternion(capyRoot.quaternion) - capyFacingOffset;
  cameraState.pitch = 0.16;
  cameraState.distance = 1.8;
  applyCapyTransform();
  syncControlsFromState();
  updateCapyCamera();
}

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
dracoLoader.preload();

const textureLoader = new THREE.TextureLoader();
textureLoader.load(SKYBOX_ASSET, (texture) => {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.copy(SKY_REPEAT);
  texture.offset.set(0, 0);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const skyGeometry = new THREE.SphereGeometry(450, 64, 32);
  skyGeometry.scale(-1, 1, 1);

  const skyMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
    fog: false,
  });

  skyDomeMesh = new THREE.Mesh(skyGeometry, skyMaterial);
  skyDomeMesh.renderOrder = -1000;
  scene.add(skyDomeMesh);
});

const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);
loader.load(
  WORLD_ASSET,
  (gltf) => {
    worldRoot = gltf.scene;
    preserveMaterials(worldRoot);
    scene.add(worldRoot);
    applyWorldTransform();

    applyHologramEffect(worldRoot);

    resetToReferenceCamera();

    worldRoot.traverse((child) => {
      if (child.isLight) {
        tuneImportedLight(child);
        child.castShadow = false;
      }
    });

    loadingEl.classList.add("is-hidden");

    loader.load(
      CAPY_ASSET,
      (capyGltf) => {
        setupCapy(capyGltf);
      },
      undefined,
      (error) => {
        console.error(error);
      },
    );
  },
  undefined,
  (error) => {
    console.error(error);
    loadingEl.textContent = "Failed to load world.";
  },
);

window.addEventListener("keydown", (event) => {
  if (event.code === "Digit0") {
    const train = worldRoot?.getObjectByName("ttrain001");
    if (capyState && train) {
      capyState.anchorPosition.copy(placeCapyOnTrain(capyState.root, train));
      capyState.baseRotation.set(0, train.rotation.y + capyFacingOffset, 0);
      cameraState.yaw = train.rotation.y;
      cameraState.pitch = 0.16;
      cameraState.distance = 1.8;
      applyCapyTransform();
      updateCapyCamera();
      return;
    }
    resetToReferenceCamera();
  }
});

canvas.addEventListener("wheel", (event) => {
  if (!capyState) {
    return;
  }
  event.preventDefault();
  cameraState.distance = THREE.MathUtils.clamp(
    cameraState.distance + event.deltaY * 0.0022,
    cameraState.minDistance,
    cameraState.maxDistance,
  );
}, { passive: false });

canvas.addEventListener("pointerdown", (event) => {
  if (!capyState || event.button !== 0) {
    return;
  }
  pointerState.dragging = true;
  pointerState.pointerId = event.pointerId;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  if (!pointerState.dragging || pointerState.pointerId !== event.pointerId) {
    return;
  }
  cameraState.yaw -= event.movementX * 0.0085;
  cameraState.pitch = THREE.MathUtils.clamp(
    cameraState.pitch - event.movementY * 0.0055,
    -0.3,
    0.62,
  );
});

function stopDragging(pointerId) {
  if (!pointerState.dragging || pointerState.pointerId !== pointerId) {
    return;
  }
  pointerState.dragging = false;
  pointerState.pointerId = null;
}

canvas.addEventListener("pointerup", (event) => {
  stopDragging(event.pointerId);
});

canvas.addEventListener("pointercancel", (event) => {
  stopDragging(event.pointerId);
});

controlPanel.addEventListener("pointerdown", (event) => {
  event.stopPropagation();
});

window.addEventListener("resize", () => {
  syncCameraAspect();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
});

function tick() {
  const delta = clock.getDelta();
  if (capyState) {
    updateCapyCamera();
  }

  if (skyDomeMesh) {
    skyDomeMesh.position.copy(camera.position);
  }

  for (const material of hologramEffects) {
    if (material.uniforms?.uTime) {
      material.uniforms.uTime.value += delta;
    }
  }

  composer.render();
  requestAnimationFrame(tick);
}

tick();

window.addEventListener("beforeunload", () => {
  dracoLoader.dispose();
});
