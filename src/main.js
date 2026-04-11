import "./styles.css";

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

const CAPY_ASSET = "/capy2-fixed.glb";
const DRACO_DECODER_PATH = "/draco/gltf/";
const BASIS_TRANSCODER_PATH = "/basis/";
const REFERENCE_CAMERA_POSITION = new THREE.Vector3(-4.9, 5.4, 7.5);
const REFERENCE_CAMERA_TARGET = new THREE.Vector3(1.6, 2.4, 0.9);
const REFERENCE_CAMERA_FOCAL_LENGTH = 52;
const MAP_CONFIGS = {
  station: {
    id: "station",
    label: "Station",
    asset: "/capy-blade2-baked-look_no-sky_compressed.glb",
    skyAsset: "/black-skybox.png",
    skyRepeat: new THREE.Vector2(2.67, 2.67),
    skyClampY: false,
    spawnObjectName: "ttrain001",
    exposure: 0.62,
    bloomStrength: 0.08,
    bloomRadius: 0.2,
    bloomThreshold: 0.92,
    useImportedLights: true,
    useBakedUnlit: false,
    hideCapy: false,
    fog: {
      enabled: false,
      color: "#000000",
      near: 8,
      far: 40,
    },
    fillLights: {
      hemi: 0,
      key: 0,
      front: 0,
    },
    lightOverrides: {},
    defaultWorldScale: 1.18,
    cameraPitch: 0.16,
    cameraDistance: 1.8,
    cameraYawOffset: 0,
    cameraLookHeight: 0.22,
    cameraMinDistance: 0.7,
    cameraMaxDistance: 6.2,
  },
  town: {
    id: "town",
    label: "Town",
    asset: "/capytown_compressed.glb",
    skyAsset: "/capy_sky.png",
    skyRepeat: new THREE.Vector2(1.4, 1),
    skyClampY: true,
    hiddenObjectNames: ["Town_EmbeddedSkyDome"],
    useBakedUnlit: false,
    hideCapy: false,
    defaultWorldScale: 1.18,
    spawnObjectName: "statue-capy",
    exposure: 1.8,
    bloomStrength: 0.0,
    bloomRadius: 0.12,
    bloomThreshold: 0.985,
    useImportedLights: false,
    customLightRig: "capytown",
    preserveImportedLightDefaults: false,
    useToonWorld: false,
    colorGrade: null,
    fog: {
      enabled: false,
      color: "#dff4ff",
      near: 10,
      far: 72,
    },
    fillLights: {
      hemi: 0,
      key: 0,
      front: 0,
    },
    lightOverrides: {},
    cameraPitch: 0.3,
    cameraDistance: 10.3,
    cameraYawOffset: -1.35,
    cameraLookHeight: 0.18,
    cameraTargetObjectName: "statue-capy",
    cameraTargetOffset: new THREE.Vector3(-0.42, 0.0, -0.66),
    focalLength: 50,
    capyOffset: new THREE.Vector3(-0.04, 0.03, 0.27),
    capyRotationOffset: new THREE.Vector3(0, 90 * (Math.PI / 180), -16 * (Math.PI / 180)),
    capyScale: 1.5,
    cameraMinDistance: 1.6,
    cameraMaxDistance: 16,
  },
};

const canvas = document.querySelector(".scene");
const loadingEl = document.querySelector(".loading");
const controlPanel = document.querySelector(".control-panel");
const lightPanel = document.querySelector(".light-panel");
const mapButtons = [...document.querySelectorAll(".map-button")];
const lightDebugRefreshButton = document.getElementById("light-debug-refresh");
const lightDebugSectionElements = {
  render: document.getElementById("light-debug-render"),
  grade: document.getElementById("light-debug-grade"),
  fog: document.getElementById("light-debug-fog"),
  sky: document.getElementById("light-debug-sky"),
  fill: document.getElementById("light-debug-fill"),
  imported: document.getElementById("light-debug-imported"),
};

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
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, new THREE.PerspectiveCamera()));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.08,
  0.2,
  0.92,
);
composer.addPass(bloomPass);
const townGradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTintColor: { value: new THREE.Color(0xe6f6ff) },
    uTintAmount: { value: 0.0 },
    uSaturation: { value: 0.0 },
    uLift: { value: 0.0 },
    uContrast: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 uTintColor;
    uniform float uTintAmount;
    uniform float uSaturation;
    uniform float uLift;
    uniform float uContrast;
    varying vec2 vUv;

    vec3 applySaturation(vec3 color, float saturation) {
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      return mix(vec3(luma), color, 1.0 + saturation);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb;
      color = applySaturation(color, uSaturation);
      color = mix(color, uTintColor, uTintAmount);
      color += uLift;
      color = (color - 0.5) * (1.0 + uContrast) + 0.5;
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), texel.a);
    }
  `,
});
townGradePass.enabled = false;
composer.addPass(townGradePass);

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
const tempQuaternionA = new THREE.Quaternion();
let worldRoot = null;
let skyDomeMesh = null;
let cameraLockedToMap = false;
const hologramEffects = [];
const skyTextureCache = new Map();
const mapFillLights = [];
const fillLightRegistry = {
  hemi: null,
  key: null,
  front: null,
};
const importedLightRegistry = new Map();
const lightDebugElements = new Map();
let capyState = null;
let activeMapId = "station";
let mapLoadToken = 0;
let capyPromise = null;
const capyFacingOffset = -Math.PI / 2;
const capyFollowHeight = 0.48;
const capyLookHeight = 0.22;
let toonGradientTexture = null;
let worldToonGradientTexture = null;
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

function ensureColorGrade(mapConfig) {
  if (!mapConfig.colorGrade) {
    mapConfig.colorGrade = {
      tintColor: new THREE.Color(0xe6f6ff),
      tintAmount: 0,
      saturation: 0,
      lift: 0,
      contrast: 0,
    };
  }

  return mapConfig.colorGrade;
}

function ensureFogConfig(mapConfig) {
  if (!mapConfig.fog) {
    mapConfig.fog = {
      enabled: false,
      color: "#000000",
      near: 8,
      far: 40,
    };
  }

  return mapConfig.fog;
}

function ensureFillLightsConfig(mapConfig) {
  if (!mapConfig.fillLights) {
    mapConfig.fillLights = {
      hemi: 0,
      key: 0,
      front: 0,
    };
  }

  return mapConfig.fillLights;
}

const lightDebugBindings = {
  render: [
    { key: "exposure", label: "Exposure", min: 0, max: 3, step: 0.01, precision: 2 },
    { key: "bloomStrength", label: "Bloom Str", min: 0, max: 2, step: 0.01, precision: 2 },
    { key: "bloomRadius", label: "Bloom Radius", min: 0, max: 2, step: 0.01, precision: 2 },
    { key: "bloomThreshold", label: "Bloom Threshold", min: 0, max: 2, step: 0.01, precision: 2 },
  ],
  grade: [
    { key: "tintAmount", label: "Tint Amount", min: 0, max: 1, step: 0.01, precision: 2 },
    { key: "saturation", label: "Saturation", min: -1, max: 1, step: 0.01, precision: 2 },
    { key: "lift", label: "Lift", min: -0.2, max: 0.2, step: 0.001, precision: 3 },
    { key: "contrast", label: "Contrast", min: -1, max: 1, step: 0.01, precision: 2 },
    { key: "tintColor", label: "Tint Color", type: "color" },
  ],
  fog: [
    { key: "fogEnabled", label: "Fog On", type: "checkbox" },
    { key: "fogNear", label: "Fog Near", min: 0, max: 120, step: 0.1, precision: 1 },
    { key: "fogFar", label: "Fog Far", min: 1, max: 200, step: 0.1, precision: 1 },
    { key: "fogColor", label: "Fog Color", type: "color" },
  ],
  sky: [
    { key: "skyRepeatX", label: "Sky Repeat X", min: 0.1, max: 8, step: 0.01, precision: 2 },
    { key: "skyRepeatY", label: "Sky Repeat Y", min: 0.1, max: 8, step: 0.01, precision: 2 },
  ],
  fill: [
    { key: "fillHemi", label: "Hemi Fill", min: 0, max: 4, step: 0.01, precision: 2 },
    { key: "fillKey", label: "Key Fill", min: 0, max: 4, step: 0.01, precision: 2 },
    { key: "fillFront", label: "Front Fill", min: 0, max: 4, step: 0.01, precision: 2 },
  ],
};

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

function applyFixedCameraPose(pose) {
  if (!pose) {
    return;
  }

  syncCameraAspect();
  camera.setFocalLength(pose.focalLength ?? REFERENCE_CAMERA_FOCAL_LENGTH);
  camera.position.copy(pose.position);
  camera.lookAt(pose.target);
  camera.updateProjectionMatrix();
}

function applyFixedMapCamera(root, mapConfig) {
  if (mapConfig.fixedCameraName) {
    const exportedCamera = root.getObjectByName(mapConfig.fixedCameraName);
    if (exportedCamera?.isPerspectiveCamera) {
      exportedCamera.updateWorldMatrix(true, false);
      camera.position.copy(exportedCamera.getWorldPosition(tempVectorA));
      camera.quaternion.copy(exportedCamera.getWorldQuaternion(tempQuaternionA));
      camera.fov = exportedCamera.fov;
      camera.near = exportedCamera.near;
      camera.far = exportedCamera.far;
      syncCameraAspect();
      camera.updateProjectionMatrix();
      return true;
    }
  }

  if (mapConfig.fixedCameraPose) {
    applyFixedCameraPose(mapConfig.fixedCameraPose);
    return true;
  }

  return false;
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
      activeMapId,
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

function normalizeHexColor(value, fallback = "#ffffff") {
  if (typeof value !== "string") {
    return fallback;
  }

  const normalized = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(normalized) ? normalized : fallback;
}

function getBaseImportedLightSettings(lightName) {
  if (lightName.includes("NeonKey")) {
    return { intensity: 110, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("CyanRim")) {
    return { intensity: 180, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("MagentaFill")) {
    return { intensity: 14, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("CoreGlow")) {
    return { intensity: 55, distance: 80, decay: 1.5 };
  }
  if (lightName.includes("Town_SkyKey")) {
    return { intensity: 0.75, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("Town_CyanFill")) {
    return { intensity: 0.32, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("Town_BackRim")) {
    return { intensity: 0.18, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("Town_TorchWarm")) {
    return { intensity: 2.2, distance: 80, decay: 1.5 };
  }
  if (lightName.includes("Town_FrontLift")) {
    return { intensity: 3.2, distance: 80, decay: 1.2 };
  }
  if (lightName.includes("Town_OvercastLift")) {
    return { intensity: 1.2, distance: 80, decay: 1.2 };
  }

  return {
    intensity: undefined,
    distance: 80,
    decay: 1.5,
  };
}

function getImportedLightOverride(mapConfig, lightName) {
  mapConfig.lightOverrides ??= {};
  mapConfig.lightOverrides[lightName] ??= {};
  return mapConfig.lightOverrides[lightName];
}

function getLightDebugValue(mapConfig, key) {
  const grade = ensureColorGrade(mapConfig);
  const fog = ensureFogConfig(mapConfig);
  const fillLights = ensureFillLightsConfig(mapConfig);

  switch (key) {
    case "exposure":
      return mapConfig.exposure ?? 1;
    case "bloomStrength":
      return mapConfig.bloomStrength ?? 0;
    case "bloomRadius":
      return mapConfig.bloomRadius ?? 0;
    case "bloomThreshold":
      return mapConfig.bloomThreshold ?? 1;
    case "tintAmount":
      return grade.tintAmount ?? 0;
    case "saturation":
      return grade.saturation ?? 0;
    case "lift":
      return grade.lift ?? 0;
    case "contrast":
      return grade.contrast ?? 0;
    case "tintColor":
      return `#${grade.tintColor.getHexString()}`;
    case "fogEnabled":
      return !!fog.enabled;
    case "fogNear":
      return fog.near ?? 8;
    case "fogFar":
      return fog.far ?? 40;
    case "fogColor":
      return normalizeHexColor(fog.color, "#000000");
    case "skyRepeatX":
      return mapConfig.skyRepeat?.x ?? 1;
    case "skyRepeatY":
      return mapConfig.skyRepeat?.y ?? 1;
    case "fillHemi":
      return fillLights.hemi ?? 0;
    case "fillKey":
      return fillLights.key ?? 0;
    case "fillFront":
      return fillLights.front ?? 0;
    default:
      return 0;
  }
}

async function applyLightDebugValue(key, rawValue) {
  const mapConfig = MAP_CONFIGS[activeMapId];
  const grade = ensureColorGrade(mapConfig);
  const fog = ensureFogConfig(mapConfig);
  const fillLights = ensureFillLightsConfig(mapConfig);
  let nextValue = rawValue;

  switch (key) {
    case "exposure":
    case "bloomStrength":
    case "bloomRadius":
    case "bloomThreshold":
      mapConfig[key] = Number(rawValue);
      break;
    case "tintAmount":
      grade.tintAmount = Number(rawValue);
      break;
    case "saturation":
      grade.saturation = Number(rawValue);
      break;
    case "lift":
      grade.lift = Number(rawValue);
      break;
    case "contrast":
      grade.contrast = Number(rawValue);
      break;
    case "tintColor":
      nextValue = normalizeHexColor(rawValue, "#e6f6ff");
      grade.tintColor = new THREE.Color(nextValue);
      break;
    case "fogEnabled":
      fog.enabled = !!rawValue;
      break;
    case "fogNear":
      fog.near = Number(rawValue);
      break;
    case "fogFar":
      fog.far = Number(rawValue);
      break;
    case "fogColor":
      nextValue = normalizeHexColor(rawValue, "#000000");
      fog.color = nextValue;
      break;
    case "skyRepeatX":
      mapConfig.skyRepeat.x = Number(rawValue);
      await setSkyTexture(mapConfig.skyAsset, mapConfig.skyRepeat);
      break;
    case "skyRepeatY":
      mapConfig.skyRepeat.y = Number(rawValue);
      await setSkyTexture(mapConfig.skyAsset, mapConfig.skyRepeat);
      break;
    case "fillHemi":
      fillLights.hemi = Number(rawValue);
      break;
    case "fillKey":
      fillLights.key = Number(rawValue);
      break;
    case "fillFront":
      fillLights.front = Number(rawValue);
      break;
    default:
      return;
  }

  applyMapLook(mapConfig);
  syncLightDebugControls();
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

function createDebugNumberRow(binding, container) {
  const row = document.createElement("label");
  row.className = "debug-row";

  const label = document.createElement("span");
  label.className = "debug-label";
  label.textContent = binding.label;

  const numberInput = document.createElement("input");
  numberInput.className = "debug-number";
  numberInput.type = "number";
  numberInput.step = String(binding.step);
  numberInput.min = String(binding.min);
  numberInput.max = String(binding.max);

  const rangeInput = document.createElement("input");
  rangeInput.className = "debug-range";
  rangeInput.type = "range";
  rangeInput.step = String(binding.step);
  rangeInput.min = String(binding.min);
  rangeInput.max = String(binding.max);

  row.append(label, numberInput, rangeInput);
  container.append(row);

  const syncValue = (value, source) => {
    const nextValue = THREE.MathUtils.clamp(
      roundToStep(Number(value) || 0, binding.step),
      binding.min,
      binding.max,
    );
    void applyLightDebugValue(binding.key, nextValue);
    const formatted = formatValue(nextValue, binding.precision);
    if (source !== "number") {
      numberInput.value = formatted;
    }
    if (source !== "range") {
      rangeInput.value = String(nextValue);
    }
  };

  rangeInput.addEventListener("input", (event) => {
    syncValue(event.currentTarget.value, "range");
  });
  numberInput.addEventListener("input", (event) => {
    syncValue(event.currentTarget.value, "number");
  });
  numberInput.addEventListener("change", () => {
    syncLightDebugControls();
  });

  lightDebugElements.set(binding.key, { binding, numberInput, rangeInput, type: "number" });
}

function createDebugColorRow(binding, container) {
  const row = document.createElement("label");
  row.className = "debug-row";

  const label = document.createElement("span");
  label.className = "debug-label";
  label.textContent = binding.label;

  const colorInput = document.createElement("input");
  colorInput.className = "debug-color";
  colorInput.type = "color";

  row.append(label, colorInput);
  container.append(row);

  colorInput.addEventListener("input", (event) => {
    void applyLightDebugValue(binding.key, event.currentTarget.value);
  });

  lightDebugElements.set(binding.key, { binding, colorInput, type: "color" });
}

function createDebugCheckboxRow(binding, container) {
  const row = document.createElement("label");
  row.className = "debug-row";

  const label = document.createElement("span");
  label.className = "debug-label";
  label.textContent = binding.label;

  const checkbox = document.createElement("input");
  checkbox.className = "debug-checkbox";
  checkbox.type = "checkbox";

  row.append(label, checkbox);
  container.append(row);

  checkbox.addEventListener("input", (event) => {
    void applyLightDebugValue(binding.key, event.currentTarget.checked);
  });

  lightDebugElements.set(binding.key, { binding, checkbox, type: "checkbox" });
}

function buildLightDebugControls() {
  for (const [sectionKey, bindings] of Object.entries(lightDebugBindings)) {
    const container = lightDebugSectionElements[sectionKey];
    if (!container) {
      continue;
    }

    for (const binding of bindings) {
      if (binding.type === "color") {
        createDebugColorRow(binding, container);
      } else if (binding.type === "checkbox") {
        createDebugCheckboxRow(binding, container);
      } else {
        createDebugNumberRow(binding, container);
      }
    }
  }
}

function syncLightDebugControls() {
  const mapConfig = MAP_CONFIGS[activeMapId];

  for (const [key, entry] of lightDebugElements.entries()) {
    const value = getLightDebugValue(mapConfig, key);
    if (entry.type === "number") {
      const formatted = formatValue(Number(value), entry.binding.precision);
      entry.numberInput.value = formatted;
      entry.rangeInput.value = String(value);
    } else if (entry.type === "color") {
      entry.colorInput.value = value;
    } else if (entry.type === "checkbox") {
      entry.checkbox.checked = !!value;
    }
  }
}

function applyImportedLightDebugValue(lightName, key, rawValue) {
  const mapConfig = MAP_CONFIGS[activeMapId];
  const light = importedLightRegistry.get(lightName);
  const override = getImportedLightOverride(mapConfig, lightName);

  if (key === "visible") {
    override.visible = !!rawValue;
    if (light) {
      light.visible = override.visible;
    }
    return;
  }

  const nextValue = Number(rawValue);
  override[key] = nextValue;

  if (!light) {
    return;
  }

  if (key === "intensity") {
    light.intensity = nextValue;
  } else if (key === "distance") {
    light.distance = nextValue;
  } else if (key === "decay") {
    light.decay = nextValue;
  } else if (key === "angle" && light.isSpotLight) {
    light.angle = nextValue;
  } else if (key === "penumbra" && light.isSpotLight) {
    light.penumbra = nextValue;
  }
}

function renderImportedLightDebugControls() {
  const container = lightDebugSectionElements.imported;
  if (!container) {
    return;
  }
  container.innerHTML = "";

  if (importedLightRegistry.size === 0) {
    const hint = document.createElement("p");
    hint.className = "debug-hint";
    hint.textContent = "No imported lights in the active map.";
    container.append(hint);
    return;
  }

  const mapConfig = MAP_CONFIGS[activeMapId];
  const sortedLights = [...importedLightRegistry.values()].sort((a, b) => a.name.localeCompare(b.name));

  for (const light of sortedLights) {
    const override = getImportedLightOverride(mapConfig, light.name);
    const block = document.createElement("div");
    block.className = "debug-section";

    const title = document.createElement("div");
    title.className = "debug-section-title";
    title.textContent = light.name;
    block.append(title);

    const visibleRow = document.createElement("label");
    visibleRow.className = "debug-row";
    const visibleLabel = document.createElement("span");
    visibleLabel.className = "debug-label";
    visibleLabel.textContent = "Visible";
    const visibleInput = document.createElement("input");
    visibleInput.className = "debug-checkbox";
    visibleInput.type = "checkbox";
    visibleInput.checked = override.visible ?? light.visible;
    visibleInput.addEventListener("input", (event) => {
      applyImportedLightDebugValue(light.name, "visible", event.currentTarget.checked);
    });
    visibleRow.append(visibleLabel, visibleInput);
    block.append(visibleRow);

    const entries = [
      { key: "intensity", label: "Intensity", min: 0, max: 300, step: 0.01, precision: 2, value: override.intensity ?? light.intensity },
      { key: "distance", label: "Distance", min: 0, max: 200, step: 0.1, precision: 1, value: override.distance ?? light.distance ?? 0 },
      { key: "decay", label: "Decay", min: 0, max: 4, step: 0.01, precision: 2, value: override.decay ?? light.decay ?? 1 },
    ];

    if (light.isSpotLight) {
      entries.push(
        { key: "angle", label: "Angle", min: 0, max: 1.57, step: 0.01, precision: 2, value: override.angle ?? light.angle },
        { key: "penumbra", label: "Penumbra", min: 0, max: 1, step: 0.01, precision: 2, value: override.penumbra ?? light.penumbra },
      );
    }

    for (const entry of entries) {
      const row = document.createElement("label");
      row.className = "debug-row";

      const label = document.createElement("span");
      label.className = "debug-label";
      label.textContent = entry.label;

      const numberInput = document.createElement("input");
      numberInput.className = "debug-number";
      numberInput.type = "number";
      numberInput.min = String(entry.min);
      numberInput.max = String(entry.max);
      numberInput.step = String(entry.step);

      const rangeInput = document.createElement("input");
      rangeInput.className = "debug-range";
      rangeInput.type = "range";
      rangeInput.min = String(entry.min);
      rangeInput.max = String(entry.max);
      rangeInput.step = String(entry.step);

      const syncValue = (value, source) => {
        const nextValue = THREE.MathUtils.clamp(
          roundToStep(Number(value) || 0, entry.step),
          entry.min,
          entry.max,
        );
        applyImportedLightDebugValue(light.name, entry.key, nextValue);
        const formatted = formatValue(nextValue, entry.precision);
        if (source !== "number") {
          numberInput.value = formatted;
        }
        if (source !== "range") {
          rangeInput.value = String(nextValue);
        }
      };

      numberInput.addEventListener("input", (event) => {
        syncValue(event.currentTarget.value, "number");
      });
      rangeInput.addEventListener("input", (event) => {
        syncValue(event.currentTarget.value, "range");
      });

      const formatted = formatValue(entry.value, entry.precision);
      numberInput.value = formatted;
      rangeInput.value = String(entry.value);

      row.append(label, numberInput, rangeInput);
      block.append(row);
    }

    container.append(block);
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

  if (capyState) {
    placeCapyOnActiveMap();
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
buildLightDebugControls();
syncLightDebugControls();
renderImportedLightDebugControls();

lightDebugRefreshButton?.addEventListener("click", () => {
  syncLightDebugControls();
  renderImportedLightDebugControls();
});

function setLoadingState(isLoading, message = "Loading world...") {
  loadingEl.textContent = message;
  loadingEl.classList.toggle("is-hidden", !isLoading);
}

function setActiveMapButton() {
  for (const button of mapButtons) {
    button.classList.toggle("is-active", button.dataset.mapId === activeMapId);
  }
}

function clearMapFillLights() {
  while (mapFillLights.length > 0) {
    const light = mapFillLights.pop();
    scene.remove(light);
  }
  fillLightRegistry.hemi = null;
  fillLightRegistry.key = null;
  fillLightRegistry.front = null;
}

function addMapFillLight(light) {
  mapFillLights.push(light);
  scene.add(light);
}

function addTownViewportFillLights(mapConfig) {
  const fillLights = ensureFillLightsConfig(mapConfig);

  if ((fillLights.hemi ?? 0) <= 0 && (fillLights.key ?? 0) <= 0 && (fillLights.front ?? 0) <= 0) {
    return;
  }

  const hemi = new THREE.HemisphereLight(0xd8f1ff, 0xe6ecd2, fillLights.hemi ?? 0);
  addMapFillLight(hemi);
  fillLightRegistry.hemi = hemi;

  const keyFill = new THREE.DirectionalLight(0xddefff, fillLights.key ?? 0);
  keyFill.position.set(-6, 10, 7);
  addMapFillLight(keyFill);
  fillLightRegistry.key = keyFill;

  const coolFront = new THREE.DirectionalLight(0xcfe8ff, fillLights.front ?? 0);
  coolFront.position.set(4, 7, 8);
  addMapFillLight(coolFront);
  fillLightRegistry.front = coolFront;
}

function setDirFromBlender(light, rx, ry, rz) {
  const dir = new THREE.Vector3(0, 0, -1);
  dir.applyEuler(new THREE.Euler(rx, ry, rz, "XYZ"));
  const threeDir = new THREE.Vector3(dir.x, dir.z, -dir.y);
  light.position.copy(threeDir.multiplyScalar(-20));
  light.target.position.set(0, 0, 0);
  addMapFillLight(light.target);
}

function addCapytownLightRig() {
  const ambient = new THREE.AmbientLight(0xc0d4e8, 0.45);
  addMapFillLight(ambient);

  const hemi = new THREE.HemisphereLight(0x9cc5e0, 0x8a8a70, 0.3);
  addMapFillLight(hemi);

  const skyKey = new THREE.DirectionalLight(new THREE.Color(0.88, 0.95, 1.0), 1.1);
  setDirFromBlender(skyKey, 0.92, 0.0, 1.05);
  skyKey.castShadow = true;
  skyKey.shadow.mapSize.set(2048, 2048);
  skyKey.shadow.camera.left = -15;
  skyKey.shadow.camera.right = 15;
  skyKey.shadow.camera.top = 15;
  skyKey.shadow.camera.bottom = -15;
  skyKey.shadow.camera.near = 0.5;
  skyKey.shadow.camera.far = 50;
  skyKey.shadow.bias = -0.0005;
  skyKey.shadow.normalBias = 0.04;
  addMapFillLight(skyKey);

  const cyanFill = new THREE.DirectionalLight(new THREE.Color(0.62, 0.82, 1.0), 0.45);
  setDirFromBlender(cyanFill, 1.18, 0.0, -0.9);
  addMapFillLight(cyanFill);

  const backRim = new THREE.DirectionalLight(new THREE.Color(1.0, 0.97, 0.99), 0.25);
  setDirFromBlender(backRim, 0.56, 0.0, 2.8);
  addMapFillLight(backRim);

  const torchWarm = new THREE.PointLight(new THREE.Color(1.0, 0.77, 0.46), 4.0, 20);
  torchWarm.position.set(0.04, 2.5, -0.58);
  torchWarm.castShadow = true;
  torchWarm.shadow.mapSize.set(512, 512);
  addMapFillLight(torchWarm);

  const frontLift = new THREE.DirectionalLight(new THREE.Color(0.82, 0.9, 1.0), 0.35);
  setDirFromBlender(frontLift, 1.45, 0.0, 2.25);
  addMapFillLight(frontLift);

  const overcastLift = new THREE.DirectionalLight(new THREE.Color(0.92, 0.96, 1.0), 0.18);
  setDirFromBlender(overcastLift, 0.15, 0.0, -Math.PI);
  addMapFillLight(overcastLift);
}

function applyMapLook(mapConfig) {
  renderer.toneMappingExposure = mapConfig.exposure;
  bloomPass.strength = mapConfig.bloomStrength;
  bloomPass.radius = mapConfig.bloomRadius;
  bloomPass.threshold = mapConfig.bloomThreshold;

  clearMapFillLights();
  scene.fog = null;

  const fog = ensureFogConfig(mapConfig);
  if (mapConfig.id === "town") {
    if (mapConfig.customLightRig === "capytown") {
      addCapytownLightRig();
    } else {
      addTownViewportFillLights(mapConfig);
    }
  }
  if (fog.enabled) {
    scene.fog = new THREE.Fog(normalizeHexColor(fog.color, "#000000"), fog.near, fog.far);
  }

  const grade = mapConfig.colorGrade;
  townGradePass.enabled = !!grade;
  if (grade) {
    townGradePass.uniforms.uTintColor.value.copy(grade.tintColor);
    townGradePass.uniforms.uTintAmount.value = grade.tintAmount;
    townGradePass.uniforms.uSaturation.value = grade.saturation;
    townGradePass.uniforms.uLift.value = grade.lift;
    townGradePass.uniforms.uContrast.value = grade.contrast;
  }
}


function applyBakedUnlitMaterials(root) {
  root.traverse((child) => {
    if (!child.isMesh) {
      return;
    }

    const materials = Array.isArray(child.material) ? child.material : [child.material];
    const nextMaterials = materials.map((material) => {
      const map = material?.map ?? material?.emissiveMap ?? null;
      if (map) {
        map.colorSpace = THREE.SRGBColorSpace;
      }

      return new THREE.MeshBasicMaterial({
        map,
        color: 0xffffff,
        transparent: !!material?.transparent,
        opacity: material?.opacity ?? 1,
        alphaTest: material?.alphaTest ?? 0,
        side: material?.side ?? THREE.FrontSide,
        fog: false,
        toneMapped: false,
      });
    });

    child.material = Array.isArray(child.material) ? nextMaterials : nextMaterials[0];
  });
}

function ensureSkyDome() {
  if (skyDomeMesh) {
    return skyDomeMesh;
  }

  const skyGeometry = new THREE.SphereGeometry(450, 64, 32);
  skyGeometry.scale(-1, 1, 1);

  const skyMaterial = new THREE.MeshBasicMaterial({
    toneMapped: false,
    fog: false,
  });

  skyDomeMesh = new THREE.Mesh(skyGeometry, skyMaterial);
  skyDomeMesh.renderOrder = -1000;
  scene.add(skyDomeMesh);
  return skyDomeMesh;
}

function getSkyTexture(asset) {
  if (skyTextureCache.has(asset)) {
    return Promise.resolve(skyTextureCache.get(asset));
  }

  return new Promise((resolve, reject) => {
    textureLoader.load(
      asset,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.offset.set(0, 0);
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        skyTextureCache.set(asset, texture);
        resolve(texture);
      },
      undefined,
      reject,
    );
  });
}

async function setSkyTexture(asset, repeat, clampY = false) {
  const sky = ensureSkyDome();
  if (!asset) {
    sky.visible = false;
    sky.material.map = null;
    sky.material.needsUpdate = true;
    return;
  }

  const texture = await getSkyTexture(asset);
  texture.wrapS = repeat.x > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = clampY ? THREE.ClampToEdgeWrapping : (repeat.y > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping);
  texture.repeat.set(repeat.x, clampY ? 1 : repeat.y);
  sky.material.map = texture;
  sky.visible = true;
  sky.material.needsUpdate = true;
}

function getSpawnAnchorPosition(object3D) {
  tempBox.setFromObject(object3D);
  const center = tempBox.getCenter(tempVectorA);
  if (/statue-capy/i.test(object3D.name)) {
    const size = tempBox.getSize(tempVectorB);
    return tempVectorC.set(center.x, tempBox.max.y - size.y * 0.24, center.z).clone();
  }
  return tempVectorC.set(center.x, tempBox.max.y + 0.005, center.z).clone();
}

function placeCapyOnActiveMap() {
  if (!capyState || !worldRoot) {
    return;
  }

  const mapConfig = MAP_CONFIGS[activeMapId];
  capyState.offset.copy(mapConfig.capyOffset ?? DEFAULT_CAPY_OFFSET);
  capyState.rotationOffset.copy(mapConfig.capyRotationOffset ?? tempVectorC.set(0, 0, 0));
  capyState.scale = mapConfig.capyScale ?? 1;
  const spawnObject = worldRoot.getObjectByName(mapConfig.spawnObjectName);

  if (spawnObject) {
    capyState.anchorPosition.copy(getSpawnAnchorPosition(spawnObject));
    capyState.baseRotation.set(0, spawnObject.rotation.y + capyFacingOffset, 0);
    cameraState.yaw = spawnObject.rotation.y + (mapConfig.cameraYawOffset ?? 0);
  } else {
    capyState.anchorPosition.set(0.63, 1.9, 0.1);
    capyState.baseRotation.set(0, capyFacingOffset, 0);
    cameraState.yaw = mapConfig.cameraYawOffset ?? 0;
  }

  cameraState.pitch = mapConfig.cameraPitch ?? 0.16;
  cameraState.minDistance = mapConfig.cameraMinDistance ?? 0.7;
  cameraState.maxDistance = mapConfig.cameraMaxDistance ?? 6.2;
  cameraState.distance = THREE.MathUtils.clamp(
    mapConfig.cameraDistance ?? 1.8,
    cameraState.minDistance,
    cameraState.maxDistance,
  );
  camera.setFocalLength(mapConfig.focalLength ?? REFERENCE_CAMERA_FOCAL_LENGTH);
  camera.updateProjectionMatrix();
  applyCapyTransform();
  syncControlsFromState();
  updateCapyCamera();
}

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

function getWorldToonGradientTexture() {
  if (worldToonGradientTexture) {
    return worldToonGradientTexture;
  }

  const colors = new Uint8Array([
    96, 112, 118, 255,
    154, 172, 178, 255,
    204, 220, 226, 255,
    249, 250, 246, 255,
  ]);
  worldToonGradientTexture = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
  worldToonGradientTexture.colorSpace = THREE.SRGBColorSpace;
  worldToonGradientTexture.magFilter = THREE.NearestFilter;
  worldToonGradientTexture.minFilter = THREE.NearestFilter;
  worldToonGradientTexture.wrapS = THREE.ClampToEdgeWrapping;
  worldToonGradientTexture.wrapT = THREE.ClampToEdgeWrapping;
  worldToonGradientTexture.generateMipmaps = false;
  worldToonGradientTexture.needsUpdate = true;
  return worldToonGradientTexture;
}

function stylizeTownWorld(root) {
  root.traverse((child) => {
    if (!child.isMesh || child.userData.isTownToonStylized) {
      return;
    }

    if (/Town_EmbeddedSkyDome/i.test(child.name)) {
      return;
    }

    const materials = Array.isArray(child.material) ? child.material : [child.material];
    const nextMaterials = materials.map((baseMaterial) => {
      if (!baseMaterial) {
        return baseMaterial;
      }

      const toonMaterial = new THREE.MeshToonMaterial({
        color: baseMaterial.color?.clone?.() ?? new THREE.Color(0xffffff),
        map: baseMaterial.map ?? null,
        gradientMap: getWorldToonGradientTexture(),
        transparent: !!baseMaterial.transparent,
        opacity: baseMaterial.opacity ?? 1,
        alphaTest: baseMaterial.alphaTest ?? 0,
        side: baseMaterial.side ?? THREE.FrontSide,
        emissive: baseMaterial.emissive?.clone?.() ?? new THREE.Color(0x111417),
        emissiveMap: baseMaterial.emissiveMap ?? null,
        emissiveIntensity: baseMaterial.emissiveMap ? (baseMaterial.emissiveIntensity ?? 0.2) * 0.45 : 0.08,
        fog: true,
      });

      if (toonMaterial.map) {
        toonMaterial.map.colorSpace = THREE.SRGBColorSpace;
      }
      if (toonMaterial.emissiveMap) {
        toonMaterial.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      }
      toonMaterial.needsUpdate = true;
      return toonMaterial;
    });

    child.material = Array.isArray(child.material) ? nextMaterials : nextMaterials[0];
    child.userData.isTownToonStylized = true;
    child.castShadow = false;
    child.receiveShadow = false;
  });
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
  const mapConfig = MAP_CONFIGS[activeMapId];
  const defaults = mapConfig.preserveImportedLightDefaults
    ? {
        intensity: light.intensity,
        distance: light.distance ?? 0,
        decay: light.decay ?? (light.isPointLight ? 2 : 1),
      }
    : getBaseImportedLightSettings(light.name);
  const override = getImportedLightOverride(mapConfig, light.name);

  if (override.intensity != null || defaults.intensity != null) {
    light.intensity = override.intensity ?? defaults.intensity;
  }

  light.distance = override.distance ?? defaults.distance ?? 80;
  light.decay = override.decay ?? defaults.decay ?? (light.isPointLight ? 1.5 : 1.2);

  if (light.isSpotLight) {
    light.angle = override.angle ?? 0.95;
    light.penumbra = override.penumbra ?? 0.75;
  }

  light.visible = override.visible ?? true;
}

function getCameraLookTarget(mapConfig) {
  if (mapConfig?.cameraTargetObjectName && worldRoot) {
    const targetObject = worldRoot.getObjectByName(mapConfig.cameraTargetObjectName);
    if (targetObject) {
      tempBox.setFromObject(targetObject);
      const center = tempBox.getCenter(tempVectorA);
      if (mapConfig.cameraTargetOffset) {
        center.add(mapConfig.cameraTargetOffset);
      }
      return center;
    }
  }

  const lookHeight = mapConfig?.cameraLookHeight ?? capyLookHeight;
  return tempVectorA.copy(capyState.root.position).setY(capyState.root.position.y + lookHeight);
}

function updateCapyCamera() {
  if (!capyState) {
    return;
  }

  const mapConfig = MAP_CONFIGS[activeMapId];
  const lookTarget = getCameraLookTarget(mapConfig);

  const horizontalDistance = cameraState.distance * Math.cos(cameraState.pitch);
  const desiredPosition = tempVectorB.set(
    lookTarget.x - Math.sin(cameraState.yaw) * horizontalDistance,
    lookTarget.y + Math.sin(cameraState.pitch) * cameraState.distance + capyFollowHeight * 0.18,
    lookTarget.z - Math.cos(cameraState.yaw) * horizontalDistance,
  );

  camera.position.copy(desiredPosition);
  camera.lookAt(lookTarget);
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

  capyState = {
    root: capyRoot,
    scene: capyScene,
    anchorPosition: new THREE.Vector3(0.63, 1.9, 0.1),
    offset: DEFAULT_CAPY_OFFSET.clone(),
    baseRotation: new THREE.Euler(0, capyFacingOffset, 0),
    rotationOffset: new THREE.Vector3(0, 0, 0),
    baseSceneScale: scale,
    scale: 1,
  };

  placeCapyOnActiveMap();
}

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
dracoLoader.preload();

const ktx2Loader = new KTX2Loader();
ktx2Loader.setTranscoderPath(BASIS_TRANSCODER_PATH);
ktx2Loader.detectSupport(renderer);

const textureLoader = new THREE.TextureLoader();
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);
loader.setKTX2Loader(ktx2Loader);

function loadGltf(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

async function ensureCapyLoaded() {
  if (capyState) {
    return capyState;
  }

  if (!capyPromise) {
    capyPromise = loadGltf(CAPY_ASSET).then((gltf) => {
      setupCapy(gltf);
      return capyState;
    });
  }

  return capyPromise;
}

async function loadWorldMap(mapId) {
  const mapConfig = MAP_CONFIGS[mapId];
  const token = ++mapLoadToken;
  activeMapId = mapId;
  setActiveMapButton();
  setLoadingState(true, `Loading ${mapConfig.label}...`);

  try {
    const gltf = await loadGltf(mapConfig.asset);
    await setSkyTexture(mapConfig.skyAsset, mapConfig.skyRepeat, mapConfig.skyClampY ?? false);
    scene.environment = null;

    if (token !== mapLoadToken) {
      return;
    }

    if (worldRoot) {
      scene.remove(worldRoot);
    }

    worldRoot = gltf.scene;
    importedLightRegistry.clear();
    hologramEffects.length = 0;
    preserveMaterials(worldRoot);
    for (const objectName of mapConfig.hiddenObjectNames ?? []) {
      const hiddenObject = worldRoot.getObjectByName(objectName);
      if (hiddenObject) {
        hiddenObject.visible = false;
      }
    }
    if (mapConfig.useBakedUnlit) {
      applyBakedUnlitMaterials(worldRoot);
    }
    if (mapConfig.useToonWorld) {
      stylizeTownWorld(worldRoot);
    }
    scene.add(worldRoot);
    worldState.scale = mapConfig.defaultWorldScale ?? DEFAULT_WORLD_SCALE;
    applyWorldTransform();
    applyHologramEffect(worldRoot);
    applyMapLook(mapConfig);

    worldRoot.traverse((child) => {
      if (!child.isLight) {
        return;
      }

      if (mapConfig.useImportedLights) {
        tuneImportedLight(child);
        importedLightRegistry.set(child.name, child);
      } else {
        child.visible = false;
      }
      child.castShadow = false;
    });

    await ensureCapyLoaded();
    placeCapyOnActiveMap();
    cameraLockedToMap = !!(mapConfig.fixedCameraName || mapConfig.fixedCameraPose);
    if (cameraLockedToMap) {
      applyFixedMapCamera(worldRoot, mapConfig);
    } else {
      resetToReferenceCamera();
      camera.setFocalLength(mapConfig.focalLength ?? REFERENCE_CAMERA_FOCAL_LENGTH);
      camera.updateProjectionMatrix();
      updateCapyCamera();
    }
    if (capyState) {
      capyState.root.visible = !mapConfig.hideCapy;
      syncControlsFromState();
    }
    syncLightDebugControls();
    renderImportedLightDebugControls();
    setLoadingState(false);
  } catch (error) {
    console.error(error);
    setLoadingState(true, `Failed to load ${mapConfig.label}.`);
  }
}

loadWorldMap(activeMapId);

window.__capyDebug = {
  THREE,
  renderer,
  scene,
  composer,
  bloomPass,
  townGradePass,
  MAP_CONFIGS,
  cameraState,
  worldState,
  get camera() {
    return camera;
  },
  get worldRoot() {
    return worldRoot;
  },
  get capyState() {
    return capyState;
  },
  updateCapyCamera,
  applyMapLook,
  async reloadMap(mapId = activeMapId) {
    await loadWorldMap(mapId);
  },
};

window.addEventListener("keydown", (event) => {
  if (event.code === "Digit0") {
    const mapConfig = MAP_CONFIGS[activeMapId];
    if (cameraLockedToMap && mapConfig && (mapConfig.fixedCameraName || mapConfig.fixedCameraPose)) {
      applyFixedMapCamera(worldRoot, mapConfig);
      return;
    }
    if (capyState && worldRoot) {
      placeCapyOnActiveMap();
      return;
    }
    resetToReferenceCamera();
  }
});

for (const button of mapButtons) {
  button.addEventListener("click", () => {
    const nextMapId = button.dataset.mapId;
    if (!nextMapId || nextMapId === activeMapId || !MAP_CONFIGS[nextMapId]) {
      return;
    }
    loadWorldMap(nextMapId);
  });
}

canvas.addEventListener("wheel", (event) => {
  if (!capyState || cameraLockedToMap) {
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
  if (!capyState || cameraLockedToMap || event.button !== 0) {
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

lightPanel?.addEventListener("pointerdown", (event) => {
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
  if (capyState && !cameraLockedToMap) {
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
  ktx2Loader.dispose();
  dracoLoader.dispose();
});
