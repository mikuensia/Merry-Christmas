import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ==========================================================================
   1. CONFIGURATION (Easy to adjust!)
   ========================================================================== */

const ADMIN_NAME = 'MJ';

/**
 * Audio source for the experience (looped strictly on Page 2 & Page 4).
 * Relative path points directly to the existing asset inside assets/audio/.
 */
const AUDIO_CONFIG = {
  src: './assets/audio/merry-christmas-please-dont-call.mp3',
  page2TargetVolume: 0.85,
  page4TargetVolume: 1.0,
  fadeInDuration: 2.5,
  fadeOutDuration: 1.0
};

/**
 * Four prepared photostrip templates (600 x 1800 px RGBA PNGs with
 * transparent photo slot cutouts inside ./assets/images/).
 * Adjust image paths or slot coordinates here anytime.
 */
const PHOTOSTRIP_TEMPLATES = [
  {
    id: 'template-1',
    name: 'Template 1',
    src: './assets/images/photostrip-1.png',
    canvasWidth: 600,
    canvasHeight: 1800,
    slots: [
      { x: 74, y: 235, width: 441, height: 345 },
      { x: 74, y: 624, width: 441, height: 349 },
      { x: 74, y: 1012, width: 441, height: 349 }
    ]
  },
  {
    id: 'template-2',
    name: 'Template 2',
    src: './assets/images/photostrip-2.png',
    canvasWidth: 600,
    canvasHeight: 1800,
    slots: [
      { x: 94, y: 530, width: 412, height: 306 },
      { x: 94, y: 900, width: 412, height: 306 },
      { x: 94, y: 1270, width: 412, height: 306 }
    ]
  },
  {
    id: 'template-3',
    name: 'Template 3',
    src: './assets/images/photostrip-3.png',
    canvasWidth: 600,
    canvasHeight: 1800,
    slots: [
      { x: 73, y: 237, width: 442, height: 344 },
      { x: 73, y: 622, width: 442, height: 350 },
      { x: 73, y: 1006, width: 442, height: 351 }
    ]
  },
  {
    id: 'template-4',
    name: 'Template 4',
    src: './assets/images/photostrip-4.png',
    canvasWidth: 600,
    canvasHeight: 1800,
    slots: [
      { x: 94, y: 529, width: 412, height: 306 },
      { x: 94, y: 901, width: 412, height: 305 },
      { x: 95, y: 1272, width: 412, height: 306 }
    ]
  }
];

const CAMERA_PRESETS = {
  HERO_CAM: {
    position: new THREE.Vector3(0.3, 2.55, 7.65),
    target: new THREE.Vector3(0, 2.65, 0)
  },
  STAR_ZOOM_CAM: {
    position: new THREE.Vector3(0.08, 5.26, 1.55),
    target: new THREE.Vector3(0, 5.2, 0)
  }
};

/* ==========================================================================
   2. APPLICATION STATE & HANDLES
   ========================================================================== */

const appState = {
  currentPage: 'login', // 'login' | 'tree' | 'booth' | 'secret'
  userName: '',
  isTransitioning: false,
  prefersReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  isLowPower: false,

  audio: {
    element: null,
    isMuted: false,
    fadeTween: null
  },

  booth: {
    selectedTemplateId: PHOTOSTRIP_TEMPLATES[0].id,
    templateImages: new Map(), // id -> HTMLImageElement
    stream: null,
    captures: [], // HTMLCanvasElement[]
    isCapturing: false,
    cameraUnavailable: false,
    sessionToken: 0
  },

  secret: {
    wishSubmitted: false
  }
};

const dom = {};

const threeCtx = {
  available: false,
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  composer: null,
  bloomPass: null,
  useBloom: true,
  raycaster: new THREE.Raycaster(),
  pointer: new THREE.Vector2(),
  clock: new THREE.Clock(),
  rafId: null,
  isRendering: false,
  treeGroup: null,
  hitTargets: [],
  topperStarGroup: null,
  topperStarMesh: null,
  topperStarMat: null,
  starHaloLight: null,
  starSpriteHalo: null,
  ornamentGroups: [],
  fairyInstanced: null,
  fairyMeta: [],
  snowPoints: null,
  snowData: null,
  skyStarsPoints: null,
  isHoveringStar: false,
  isUserDragging: false,
  autoRotateResumeTimer: null,
  pointerDown: { x: 0, y: 0, time: 0 }
};

const animHandles = {
  cameraTween: null,
  starTweens: [],
  countdownTimeline: null,
  flashTween: null,
  planeTimeline: null
};

/* ==========================================================================
   3. HELPERS
   ========================================================================== */

function getGsap() {
  return window.gsap || null;
}

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function detectLowPowerDevice() {
  const width = window.innerWidth;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  return width <= 820 || cores <= 4 || memory <= 3;
}

function sanitizeFilenamePart(value) {
  const cleaned = String(value || 'guest')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'guest';
}

function getSelectedTemplate() {
  return (
    PHOTOSTRIP_TEMPLATES.find((tpl) => tpl.id === appState.booth.selectedTemplateId) ||
    PHOTOSTRIP_TEMPLATES[0]
  );
}

function cacheDomElements() {
  const ids = [
    'canvas-container',
    'mute-btn',
    'mute-wave-inner',
    'mute-wave-outer',
    'mute-slash',
    'webgl-fallback',
    'webgl-continue',
    'page-login',
    'login-form',
    'visitor-name',
    'visitor-passcode',
    'login-microcopy',
    'login-error',
    'login-submit',
    'page-tree',
    'tree-user-name',
    'page-booth',
    'template-picker',
    'booth-video',
    'booth-countdown',
    'booth-countdown-number',
    'booth-shot-badge',
    'booth-shot-index',
    'booth-shot-total',
    'booth-flash',
    'booth-fallback',
    'booth-fallback-copy',
    'booth-retry-camera',
    'booth-status',
    'booth-error',
    'photostrip-canvas',
    'selected-template-label',
    'booth-start',
    'booth-retake',
    'booth-download',
    'booth-continue',
    'page-secret',
    'secret-content',
    'admin-letter',
    'secret-name',
    'secret-sender',
    'wish-form',
    'wish-text',
    'wish-error',
    'wish-submit',
    'paper-plane',
    'plane-sparkles',
    'closing-screen',
    'closing-copy'
  ];

  for (const id of ids) {
    dom[id] = document.getElementById(id);
  }
}

/* ==========================================================================
   4. AUDIO CONTROLLER (STRICT PAGE 2 & PAGE 4 LIFECYCLE)
   ========================================================================== */

function initAudio() {
  if (appState.audio.element) return;

  const audio = new Audio(AUDIO_CONFIG.src);
  audio.loop = true;
  audio.preload = 'auto';
  audio.volume = 0;
  audio.muted = appState.audio.isMuted;

  appState.audio.element = audio;
  updateMuteButtonUI();
}

function killAudioFade() {
  if (appState.audio.fadeTween) {
    appState.audio.fadeTween.kill();
    appState.audio.fadeTween = null;
  }
}

function fadeInMusic(targetVolume, durationSec = AUDIO_CONFIG.fadeInDuration) {
  initAudio();
  const audio = appState.audio.element;
  if (!audio) return;

  killAudioFade();
  audio.muted = appState.audio.isMuted;

  if (audio.paused) {
    audio.volume = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay policy rejected silently; clicking mute/unmute will retry.
      });
    }
  }

  const gsap = getGsap();
  if (gsap) {
    appState.audio.fadeTween = gsap.to(audio, {
      volume: targetVolume,
      duration: durationSec,
      ease: 'power2.out',
      onComplete: () => {
        appState.audio.fadeTween = null;
      }
    });
  } else {
    audio.volume = targetVolume;
  }
}

function fadeOutAndPauseMusic(durationSec = AUDIO_CONFIG.fadeOutDuration) {
  const audio = appState.audio.element;
  if (!audio || audio.paused) return;

  killAudioFade();
  const gsap = getGsap();

  if (gsap) {
    appState.audio.fadeTween = gsap.to(audio, {
      volume: 0,
      duration: durationSec,
      ease: 'power2.inOut',
      onComplete: () => {
        audio.pause();
        appState.audio.fadeTween = null;
      }
    });
  } else {
    audio.volume = 0;
    audio.pause();
  }
}

function updateMuteButtonUI() {
  const btn = dom['mute-btn'];
  const waveInner = dom['mute-wave-inner'];
  const waveOuter = dom['mute-wave-outer'];
  const slash = dom['mute-slash'];

  if (!btn) return;

  const showButton = appState.currentPage === 'tree' || appState.currentPage === 'secret';
  btn.classList.toggle('is-hidden', !showButton);
  btn.setAttribute('aria-pressed', String(appState.audio.isMuted));
  btn.setAttribute('aria-label', appState.audio.isMuted ? 'Nyalakan musik' : 'Bisukan musik');

  if (waveInner) waveInner.style.display = appState.audio.isMuted ? 'none' : '';
  if (waveOuter) waveOuter.style.display = appState.audio.isMuted ? 'none' : '';
  if (slash) slash.hidden = !appState.audio.isMuted;
}

function handleMuteToggle() {
  initAudio();
  appState.audio.isMuted = !appState.audio.isMuted;
  const audio = appState.audio.element;
  if (audio) {
    audio.muted = appState.audio.isMuted;
    // If browser previously blocked playback on Page 2/4, retry on user click
    if (!appState.audio.isMuted && audio.paused && (appState.currentPage === 'tree' || appState.currentPage === 'secret')) {
      const target =
        appState.currentPage === 'secret'
          ? AUDIO_CONFIG.page4TargetVolume
          : AUDIO_CONFIG.page2TargetVolume;
      fadeInMusic(target, 1.2);
    }
  }
  updateMuteButtonUI();
}

/* ==========================================================================
   5. PAGE SWITCHING & TRANSITIONS
   ========================================================================== */

function setActivePageUI(pageName) {
  const pages = {
    login: dom['page-login'],
    tree: dom['page-tree'],
    booth: dom['page-booth'],
    secret: dom['page-secret']
  };

  for (const [key, el] of Object.entries(pages)) {
    if (!el) continue;
    const isActive = key === pageName;
    el.classList.toggle('is-active', isActive);
    if (isActive) {
      el.scrollTop = 0;
    }
  }

  appState.currentPage = pageName;
  updateMuteButtonUI();

  // Show/hide 3D canvas strictly for Page 2 and pause loop when offscreen
  const showThree = pageName === 'tree' && threeCtx.available;
  dom['canvas-container']?.classList.toggle('is-visible', showThree);
  if (showThree) {
    startRenderLoop();
  } else {
    stopRenderLoop();
  }
}

function fadeOutElement(el, duration = 0.55, onComplete = null) {
  const gsap = getGsap();
  if (!gsap || !el || appState.prefersReducedMotion) {
    if (onComplete) onComplete();
    return;
  }

  gsap.to(el, {
    opacity: 0,
    duration,
    ease: 'power2.inOut',
    onComplete: () => {
      el.style.opacity = '';
      if (onComplete) onComplete();
    }
  });
}

function fadeInElement(el, duration = 0.75, onComplete = null) {
  const gsap = getGsap();
  if (!gsap || !el || appState.prefersReducedMotion) {
    if (onComplete) onComplete();
    return;
  }

  gsap.fromTo(
    el,
    { opacity: 0 },
    {
      opacity: 1,
      duration,
      ease: 'power2.out',
      onComplete: () => {
        el.style.opacity = '';
        if (onComplete) onComplete();
      }
    }
  );
}

/* ==========================================================================
   6. PAGE 1 — LOGIN SCREEN
   ========================================================================== */

function setupLoginHandlers() {
  const form = dom['login-form'];
  const nameInput = dom['visitor-name'];
  const passInput = dom['visitor-passcode'];
  const microcopy = dom['login-microcopy'];
  const errorEl = dom['login-error'];

  if (nameInput && microcopy) {
    nameInput.addEventListener('input', () => {
      const value = nameInput.value.trim();
      microcopy.textContent = value
        ? `Malam bersalju ini disimpan khusus untukmu, ${value}.`
        : 'Malam bersalju ini disimpan khusus untukmu.';
      if (errorEl) errorEl.textContent = '';
    });
  }

  if (passInput && errorEl) {
    passInput.addEventListener('input', () => {
      errorEl.textContent = '';
    });
  }

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (appState.isTransitioning) return;

    const name = (nameInput?.value || '').trim();
    const passcode = (passInput?.value || '').trim();

    if (!name) {
      if (errorEl) errorEl.textContent = 'Mohon tulis namamu terlebih dahulu.';
      nameInput?.focus();
      return;
    }

    if (!passcode) {
      if (errorEl) errorEl.textContent = 'Mohon masukkan kode masuk untuk membuka pintu.';
      passInput?.focus();
      return;
    }

    if (errorEl) errorEl.textContent = '';
    appState.userName = name;
    enterTreePage();
  });

  // Subtle entrance animation for Login card
  const gsap = getGsap();
  const hero = dom['page-login']?.querySelector('.login-hero');
  if (gsap && hero && !appState.prefersReducedMotion) {
    gsap.fromTo(
      hero,
      { opacity: 0, y: 20 },
      { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }
    );
  }
}

/* ==========================================================================
   7. PAGE 2 — 3D ANIME TWILIGHT CHRISTMAS TREE
   ========================================================================== */

function createCanvasBarkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#201510';
  ctx.fillRect(0, 0, 256, 256);

  const rand = createSeededRandom(918273);
  for (let i = 0; i < 420; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const h = 14 + rand() * 44;
    const w = 1 + rand() * 3.2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(62, 42, 30, 0.52)' : 'rgba(12, 8, 6, 0.6)';
    ctx.fillRect(x, y, w, h);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 4);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSoftGlowTexture(innerRgba, midRgba) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.4, midRgba);
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(256, 256, 18, 256, 256, 252);
  grad.addColorStop(0, '#3a4668');
  grad.addColorStop(0.32, '#2d3a5c');
  grad.addColorStop(0.68, '#1d2b49');
  grad.addColorStop(1, '#131d37');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Warm golden pool reflecting off fresh snow beneath the tree
  const warmPool = ctx.createRadialGradient(256, 256, 8, 256, 256, 120);
  warmPool.addColorStop(0, 'rgba(242, 201, 125, 0.28)');
  warmPool.addColorStop(0.55, 'rgba(242, 201, 125, 0.08)');
  warmPool.addColorStop(1, 'rgba(242, 201, 125, 0)');
  ctx.fillStyle = warmPool;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle snow sparkle specks
  const rand = createSeededRandom(44021);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 0.7 + rand() * 1.6;
    ctx.fillStyle = `rgba(246, 244, 239, ${0.12 + rand() * 0.22})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAnimeSkyDome() {
  const skyGeo = new THREE.SphereGeometry(42, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#0c142d') },
      midColor: { value: new THREE.Color('#203361') },
      horizonColor: { value: new THREE.Color('#d2b4b2') },
      bottomColor: { value: new THREE.Color('#192542') }
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.2, 0.82, h);
          vec3 lowMix = mix(horizonColor, midColor, t1);
          col = mix(lowMix, topColor, t2);
        } else {
          col = mix(horizonColor * 0.65, bottomColor, smoothstep(0.0, -0.35, h));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  threeCtx.scene.add(skyDome);

  // Soft Anime Moon & Atmospheric Halo
  const moonGroup = new THREE.Group();
  moonGroup.position.set(11.5, 11.2, -24);

  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 24, 24),
    new THREE.MeshBasicMaterial({ color: '#fff9ed', fog: false })
  );
  moonGroup.add(moonDisc);

  const moonHaloTex = createSoftGlowTexture('rgba(255, 248, 224, 0.85)', 'rgba(242, 201, 125, 0.3)');
  const moonHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: moonHaloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    })
  );
  moonHalo.scale.set(13, 13, 1);
  moonGroup.add(moonHalo);
  threeCtx.scene.add(moonGroup);

  // Distant Starfield
  const starCount = appState.isLowPower ? 320 : 650;
  const starPos = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const rand = createSeededRandom(12252026);
  const cIvory = new THREE.Color('#f6f4ef');
  const cGold = new THREE.Color('#f2c97d');
  const cBlue = new THREE.Color('#cfe0ff');

  for (let i = 0; i < starCount; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(0.15 + rand() * 0.84); // upper hemisphere
    const r = 30 + rand() * 8;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const pick = rand();
    const chosen = pick < 0.65 ? cIvory : pick < 0.86 ? cGold : cBlue;
    starColors[i * 3] = chosen.r;
    starColors[i * 3 + 1] = chosen.g;
    starColors[i * 3 + 2] = chosen.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

  const starTex = createSoftGlowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.45)');
  const starMat = new THREE.PointsMaterial({
    map: starTex,
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    fog: false
  });

  const skyStars = new THREE.Points(starGeo, starMat);
  threeCtx.skyStarsPoints = skyStars;
  threeCtx.scene.add(skyStars);
}

function createNeedleSprigGeometry() {
  const positions = [];
  const normals = [];

  const addBlade = (angleY, tiltX, length, width) => {
    const hw = width * 0.5;
    const baseVerts = [
      new THREE.Vector3(-hw, 0, 0),
      new THREE.Vector3(hw, 0, 0),
      new THREE.Vector3(0, length, hw * 0.25)
    ];

    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, angleY, 0, 'YXZ'));
    for (const v of baseVerts) v.applyQuaternion(q);

    const e1 = new THREE.Vector3().subVectors(baseVerts[1], baseVerts[0]);
    const e2 = new THREE.Vector3().subVectors(baseVerts[2], baseVerts[0]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();

    for (const v of baseVerts) {
      positions.push(v.x, v.y, v.z);
      normals.push(n.x, n.y, n.z);
    }
  };

  addBlade(0, 0.45, 0.21, 0.044);
  addBlade(Math.PI * 0.42, 0.62, 0.19, 0.04);
  addBlade(-Math.PI * 0.42, 0.58, 0.18, 0.04);
  addBlade(Math.PI * 0.95, 0.35, 0.17, 0.036);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function createStarGeometry(outerR = 0.29, innerR = 0.125, depth = 0.092) {
  const vertices = [];
  const pts = [];

  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r));
  }

  const frontApex = [0, 0, depth];
  const backApex = [0, 0, -depth];

  for (let i = 0; i < 10; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 10];
    vertices.push(frontApex[0], frontApex[1], frontApex[2], a.x, a.y, 0, b.x, b.y, 0);
    vertices.push(backApex[0], backApex[1], backApex[2], b.x, b.y, 0, a.x, a.y, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

function createDecorativeOrnaments(treeGroup, rand) {
  const palette = [
    { color: '#f2c97d', emissive: '#a8772e', metalness: 0.86, roughness: 0.18 }, // Amber gold
    { color: '#c46b7a', emissive: '#752d3c', metalness: 0.42, roughness: 0.2 },  // Berry rose
    { color: '#f6f4ef', emissive: '#7b8098', metalness: 0.25, roughness: 0.16 }, // Snow pearl
    { color: '#5878ad', emissive: '#283d6a', metalness: 0.55, roughness: 0.22 }, // Twilight indigo
    { color: '#d9a45b', emissive: '#8f5f22', metalness: 0.8, roughness: 0.24 }   // Warm champagne
  ];

  const baubleGeo = new THREE.SphereGeometry(0.11, 20, 16);
  const capGeo = new THREE.CylinderGeometry(0.025, 0.03, 0.034, 10);
  const capMat = new THREE.MeshStandardMaterial({
    color: '#e5c176',
    metalness: 0.9,
    roughness: 0.2
  });

  const materials = palette.map(
    (p) =>
      new THREE.MeshStandardMaterial({
        color: p.color,
        emissive: p.emissive,
        emissiveIntensity: 0.26,
        metalness: p.metalness,
        roughness: p.roughness
      })
  );

  // Place ornaments evenly around the full 360° silhouette
  const ringSpecs = [
    { y: 1.35, r: 1.56, count: 7 },
    { y: 2.02, r: 1.31, count: 6 },
    { y: 2.72, r: 1.03, count: 5 },
    { y: 3.42, r: 0.74, count: 4 },
    { y: 4.02, r: 0.48, count: 3 }
  ];

  ringSpecs.forEach((ring, rIdx) => {
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 + rIdx * 0.58 + (rand() - 0.5) * 0.2;
      const radius = ring.r * (0.95 + rand() * 0.12);
      const y = ring.y + (rand() - 0.5) * 0.16;

      const group = new THREE.Group();
      group.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

      const scale = 0.85 + rand() * 0.45;
      group.scale.setScalar(scale);

      const mat = materials[(i + rIdx * 2) % materials.length];
      const bauble = new THREE.Mesh(baubleGeo, mat);
      bauble.castShadow = !appState.isLowPower;
      group.add(bauble);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.11;
      group.add(cap);

      treeGroup.add(group);
      threeCtx.ornamentGroups.push({ group, baseY: y, phase: rand() * Math.PI * 2 });
    }
  });
}

function createChristmasTree() {
  const rand = createSeededRandom(20261225);
  const treeGroup = new THREE.Group();
  threeCtx.treeGroup = treeGroup;

  // 1. Sculpted Trunk
  const barkTex = createCanvasBarkTexture();
  const trunkGeo = new THREE.CylinderGeometry(0.065, 0.24, 4.7, 14, 18);
  const posAttr = trunkGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const normY = (y + 2.35) / 4.7;
    const flare = normY < 0.12 ? 1.0 + (0.12 - normY) * 2.4 : 1.0;
    const wobble = 1.0 + Math.sin(y * 5.2 + x * 4.0) * 0.08;
    const bendX = Math.sin(normY * Math.PI) * 0.045;
    posAttr.setXYZ(i, x * flare * wobble + bendX, y, z * flare * wobble);
  }
  trunkGeo.computeVertexNormals();

  const trunkMesh = new THREE.Mesh(
    trunkGeo,
    new THREE.MeshStandardMaterial({
      map: barkTex,
      color: '#342318',
      roughness: 0.92,
      metalness: 0.02
    })
  );
  trunkMesh.position.y = 2.35;
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  treeGroup.add(trunkMesh);

  // 2. Curved Branches
  const branchMat = new THREE.MeshStandardMaterial({
    color: '#241812',
    roughness: 0.9,
    metalness: 0.02
  });

  const branchSamples = [];
  const tierCount = 11;

  for (let t = 0; t < tierCount; t++) {
    const progress = t / (tierCount - 1);
    const baseY = 0.85 + progress * 3.85;
    const maxRadius = THREE.MathUtils.lerp(1.94, 0.26, Math.pow(progress, 0.86));
    const branchesInTier = Math.max(4, Math.round(THREE.MathUtils.lerp(8, 4, progress)));
    const tierOffset = t * 0.68 + (rand() - 0.5) * 0.35;

    for (let b = 0; b < branchesInTier; b++) {
      const angle = tierOffset + (b / branchesInTier) * Math.PI * 2 + (rand() - 0.5) * 0.34;
      const length = maxRadius * (0.84 + rand() * 0.28);
      const droop = THREE.MathUtils.lerp(0.32, 0.06, progress) * (0.85 + rand() * 0.3);
      const tipLift = 0.06 + (1 - progress) * 0.09;
      const lateralTwist = (rand() - 0.5) * 0.22;

      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);
      const perpX = -dirZ;
      const perpZ = dirX;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(dirX * 0.05, baseY, dirZ * 0.05),
        new THREE.Vector3(
          dirX * length * 0.38 + perpX * lateralTwist * 0.3,
          baseY - droop * 0.55,
          dirZ * length * 0.38 + perpZ * lateralTwist * 0.3
        ),
        new THREE.Vector3(
          dirX * length * 0.76 + perpX * lateralTwist,
          baseY - droop * 0.95,
          dirZ * length * 0.76 + perpZ * lateralTwist
        ),
        new THREE.Vector3(
          dirX * length + perpX * lateralTwist * 0.7,
          baseY - droop * 0.65 + tipLift,
          dirZ * length + perpZ * lateralTwist * 0.7
        )
      ]);

      const tubeGeo = new THREE.TubeGeometry(curve, 8, THREE.MathUtils.lerp(0.036, 0.011, progress), 5, false);
      const branchMesh = new THREE.Mesh(tubeGeo, branchMat);
      branchMesh.castShadow = !appState.isLowPower;
      treeGroup.add(branchMesh);

      branchSamples.push({ curve, progress });
    }
  }

  // 3. Instanced Pine Needles (with subtle winter snow-dusted tips)
  const needleGeo = createNeedleSprigGeometry();
  const needleMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.74,
    metalness: 0.05,
    side: THREE.DoubleSide
  });

  const targetNeedles = appState.isLowPower ? 1850 : 3850;
  const instancedNeedles = new THREE.InstancedMesh(needleGeo, needleMat, targetNeedles);
  instancedNeedles.castShadow = !appState.isLowPower;
  instancedNeedles.receiveShadow = true;

  const shades = [
    new THREE.Color('#0c2620'),
    new THREE.Color('#133a30'),
    new THREE.Color('#1d4f40'),
    new THREE.Color('#275f4d')
  ];
  const snowTip = new THREE.Color('#b8c7d9');

  const dummy = new THREE.Object3D();
  const tempPoint = new THREE.Vector3();
  const tempTangent = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  let idx = 0;
  const crownNeedles = Math.floor(targetNeedles * 0.08);
  const branchNeedles = targetNeedles - crownNeedles;

  for (let i = 0; i < branchNeedles; i++) {
    const sample = branchSamples[i % branchSamples.length];
    const u = 0.16 + rand() * 0.84;
    sample.curve.getPointAt(u, tempPoint);
    sample.curve.getTangentAt(u, tempTangent);

    const spread = THREE.MathUtils.lerp(0.16, 0.045, sample.progress) * (0.5 + u * 0.7);
    tempPoint.x += (rand() - 0.5) * spread * 2.1;
    tempPoint.y += (rand() - 0.5) * spread * 1.1;
    tempPoint.z += (rand() - 0.5) * spread * 2.1;

    dummy.position.copy(tempPoint);
    dummy.quaternion.setFromUnitVectors(upVec, tempTangent);
    dummy.rotateY(rand() * Math.PI * 2);
    dummy.rotateX((rand() - 0.35) * 1.15);
    dummy.rotateZ((rand() - 0.5) * 0.8);

    const scale = THREE.MathUtils.lerp(1.36, 0.68, sample.progress) * (0.75 + rand() * 0.55);
    dummy.scale.set(scale, scale * (0.85 + rand() * 0.35), scale);
    dummy.updateMatrix();

    instancedNeedles.setMatrixAt(idx, dummy.matrix);
    // Light touch of moonlight frost on outer branch tips
    const useFrost = u > 0.84 && rand() < 0.2;
    instancedNeedles.setColorAt(
      idx,
      useFrost ? snowTip : shades[Math.floor(rand() * shades.length)]
    );
    idx++;
  }

  while (idx < targetNeedles) {
    const h = 4.45 + rand() * 0.58;
    const r = (5.05 - h) * 0.36 * rand();
    const ang = rand() * Math.PI * 2;
    dummy.position.set(Math.cos(ang) * r, h, Math.sin(ang) * r);
    dummy.rotation.set((rand() - 0.5) * 0.9, ang, (rand() - 0.5) * 0.9);
    dummy.scale.setScalar(0.65 + rand() * 0.35);
    dummy.updateMatrix();
    instancedNeedles.setMatrixAt(idx, dummy.matrix);
    instancedNeedles.setColorAt(idx, shades[Math.floor(rand() * shades.length)]);
    idx++;
  }

  instancedNeedles.instanceMatrix.needsUpdate = true;
  if (instancedNeedles.instanceColor) instancedNeedles.instanceColor.needsUpdate = true;
  treeGroup.add(instancedNeedles);

  // 4. Spiral Golden Garland & Twinkling Fairy Lights
  const garlandPoints = [];
  const turns = 5.4;
  const steps = 95;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = THREE.MathUtils.lerp(0.95, 4.55, t);
    const envelopeR = THREE.MathUtils.lerp(1.96, 0.32, Math.pow(t, 0.86));
    const sag = Math.sin(t * turns * Math.PI * 2 * 2) * 0.04;
    const angle = t * turns * Math.PI * 2;
    garlandPoints.push(
      new THREE.Vector3(Math.cos(angle) * (envelopeR + 0.03), y + sag, Math.sin(angle) * (envelopeR + 0.03))
    );
  }

  const garlandCurve = new THREE.CatmullRomCurve3(garlandPoints);
  const garlandMesh = new THREE.Mesh(
    new THREE.TubeGeometry(garlandCurve, 130, 0.011, 5, false),
    new THREE.MeshStandardMaterial({ color: '#d6b16a', metalness: 0.78, roughness: 0.28 })
  );
  treeGroup.add(garlandMesh);

  const bulbCount = appState.isLowPower ? 64 : 96;
  const bulbInstanced = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.032, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    bulbCount
  );

  const bulbPalette = [
    new THREE.Color('#ffe6b5'),
    new THREE.Color('#f2c97d'),
    new THREE.Color('#fff7e8'),
    new THREE.Color('#ffb973'),
    new THREE.Color('#f4b6c2') // soft berry-rose twinkle accent
  ];

  const pt = new THREE.Vector3();
  const meta = [];
  for (let i = 0; i < bulbCount; i++) {
    const u = (i + 0.3) / bulbCount;
    garlandCurve.getPointAt(u, pt);
    pt.x += (rand() - 0.5) * 0.05;
    pt.y -= 0.015 + rand() * 0.025;
    pt.z += (rand() - 0.5) * 0.05;
    dummy.position.copy(pt);
    dummy.scale.setScalar(0.8 + rand() * 0.52);
    dummy.updateMatrix();
    bulbInstanced.setMatrixAt(i, dummy.matrix);

    const baseColor = bulbPalette[Math.floor(rand() * bulbPalette.length)].clone();
    meta.push({
      baseColor,
      phase: rand() * Math.PI * 2,
      speed: 1.3 + rand() * 2.1,
      minIntensity: 0.48,
      maxIntensity: 1.48
    });
    bulbInstanced.setColorAt(i, baseColor);
  }
  bulbInstanced.instanceMatrix.needsUpdate = true;
  if (bulbInstanced.instanceColor) bulbInstanced.instanceColor.needsUpdate = true;
  threeCtx.fairyInstanced = bulbInstanced;
  threeCtx.fairyMeta = meta;
  treeGroup.add(bulbInstanced);

  // 5. Creative Decorative Ornaments
  createDecorativeOrnaments(treeGroup, rand);

  // 6. Interactive Glowing Topper Star
  createTopperStar(treeGroup);

  threeCtx.scene.add(treeGroup);
}

function createTopperStar(treeGroup) {
  const starGroup = new THREE.Group();
  starGroup.position.set(0, 5.2, 0);

  const starMat = new THREE.MeshStandardMaterial({
    color: '#f2c97d',
    metalness: 0.85,
    roughness: 0.16,
    emissive: '#f2c97d',
    emissiveIntensity: 1.05
  });

  const starMesh = new THREE.Mesh(createStarGeometry(0.32, 0.138, 0.1), starMat);
  starGroup.add(starMesh);

  const stemMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.25, 10), starMat);
  stemMesh.position.y = -0.24;
  starGroup.add(stemMesh);

  const haloTex = createSoftGlowTexture('rgba(255, 245, 210, 0.92)', 'rgba(242, 201, 125, 0.38)');
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  haloSprite.scale.set(1.35, 1.35, 1);
  starGroup.add(haloSprite);

  const starLight = new THREE.PointLight('#ffe4a8', 2.8, 5.5, 1.5);
  starLight.position.set(0, 0, 0.15);
  starGroup.add(starLight);

  // Generous invisible hit sphere for reliable mouse click & mobile tap
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 12, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.userData = { type: 'star' };
  starGroup.add(hitMesh);

  treeGroup.add(starGroup);
  threeCtx.hitTargets.push(hitMesh);
  threeCtx.topperStarGroup = starGroup;
  threeCtx.topperStarMesh = starMesh;
  threeCtx.topperStarMat = starMat;
  threeCtx.starHaloLight = starLight;
  threeCtx.starSpriteHalo = haloSprite;

  const gsap = getGsap();
  if (gsap && !appState.prefersReducedMotion) {
    animHandles.starTweens.push(
      gsap.to(starMesh.rotation, {
        y: Math.PI * 2,
        duration: 12,
        repeat: -1,
        ease: 'none'
      }),
      gsap.to(starGroup.scale, {
        x: 1.09,
        y: 1.09,
        z: 1.09,
        duration: 1.6,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut'
      }),
      gsap.to(starMat, {
        emissiveIntensity: 1.48,
        duration: 1.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut'
      })
    );
  }
}

function createFloor() {
  const floorTex = createSnowGroundTexture();
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(22, 64),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      color: '#cfd8eb',
      roughness: 0.72,
      metalness: 0.06
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  threeCtx.scene.add(floor);

  // Subtle decorative wrapped gift silhouettes nestled under the tree
  const giftSpecs = [
    { pos: [0.85, 0.22, 0.68], size: [0.46, 0.44, 0.42], rot: 0.35, color: '#8d4454', ribbon: '#f2c97d' },
    { pos: [-0.72, 0.19, 0.76], size: [0.4, 0.38, 0.38], rot: -0.42, color: '#29406e', ribbon: '#f6f4ef' },
    { pos: [0.22, 0.15, -0.95], size: [0.36, 0.3, 0.34], rot: 0.8, color: '#f6f4ef', ribbon: '#c46b7a' },
    { pos: [-0.95, 0.16, -0.45], size: [0.34, 0.32, 0.34], rot: -0.18, color: '#d8a653', ribbon: '#8d4454' }
  ];

  for (const g of giftSpecs) {
    const gift = new THREE.Group();
    gift.position.set(...g.pos);
    gift.rotation.y = g.rot;

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(...g.size),
      new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.55, metalness: 0.08 })
    );
    box.castShadow = !appState.isLowPower;
    box.receiveShadow = true;
    gift.add(box);

    const ribbonMat = new THREE.MeshStandardMaterial({ color: g.ribbon, roughness: 0.35, metalness: 0.4 });
    const ribA = new THREE.Mesh(new THREE.BoxGeometry(g.size[0] + 0.015, g.size[1] + 0.015, 0.055), ribbonMat);
    const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.055, g.size[1] + 0.015, g.size[2] + 0.015), ribbonMat);
    gift.add(ribA, ribB);

    threeCtx.scene.add(gift);
  }
}

function createSnowfall() {
  const count = appState.isLowPower ? 460 : 1150;
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const drifts = new Float32Array(count);
  const phases = new Float32Array(count);

  const rand = createSeededRandom(55109);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rand() - 0.5) * 20;
    positions[i * 3 + 1] = rand() * 11;
    positions[i * 3 + 2] = (rand() - 0.5) * 20;
    speeds[i] = 0.32 + rand() * 0.62;
    drifts[i] = 0.14 + rand() * 0.28;
    phases[i] = rand() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const tex = createSoftGlowTexture('rgba(246, 244, 239, 1)', 'rgba(220, 232, 255, 0.68)');
  const mat = new THREE.PointsMaterial({
    map: tex,
    color: '#f6f4ef',
    size: appState.isLowPower ? 0.12 : 0.095,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const snow = new THREE.Points(geo, mat);
  threeCtx.scene.add(snow);
  threeCtx.snowPoints = snow;
  threeCtx.snowData = { count, speeds, drifts, phases };
}

function getResponsivePreset(presetName) {
  const base = CAMERA_PRESETS[presetName] || CAMERA_PRESETS.HERO_CAM;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const pos = base.position.clone();
  const target = base.target.clone();

  if (aspect < 0.85) {
    const pullFactor = presetName === 'STAR_ZOOM_CAM' ? 1.25 : 1.0 + (0.85 - aspect) * 0.92;
    const offset = pos.clone().sub(target).multiplyScalar(pullFactor);
    pos.copy(target).add(offset);
  }
  return { position: pos, target };
}

function setCameraPreset(presetName) {
  if (!threeCtx.available) return;
  const { position, target } = getResponsivePreset(presetName);
  threeCtx.camera.position.copy(position);
  threeCtx.controls.target.copy(target);
  threeCtx.camera.lookAt(target);
  threeCtx.controls.update();
}

function enableOrbitControls() {
  if (!threeCtx.controls) return;
  const active = appState.currentPage === 'tree' && !appState.isTransitioning;
  threeCtx.controls.enabled = active;
  threeCtx.controls.autoRotate = active && !appState.prefersReducedMotion && !threeCtx.isUserDragging;
}

function disableOrbitControls() {
  if (threeCtx.autoRotateResumeTimer) {
    clearTimeout(threeCtx.autoRotateResumeTimer);
    threeCtx.autoRotateResumeTimer = null;
  }
  if (threeCtx.controls) {
    threeCtx.controls.autoRotate = false;
    threeCtx.controls.enabled = false;
  }
}

function initThreeEnvironment() {
  try {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, appState.isLowPower ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    dom['canvas-container'].appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#131d38');
    scene.fog = new THREE.FogExp2('#1c2a4f', 0.022);

    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(aspect < 0.75 ? 50 : 44, aspect, 0.1, 90);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.enableRotate = true;
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 13.5;
    controls.minPolarAngle = 0.3;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.55;
    controls.enabled = false;

    controls.addEventListener('start', () => {
      threeCtx.isUserDragging = true;
      controls.autoRotate = false;
      if (threeCtx.autoRotateResumeTimer) {
        clearTimeout(threeCtx.autoRotateResumeTimer);
        threeCtx.autoRotateResumeTimer = null;
      }
    });

    controls.addEventListener('end', () => {
      threeCtx.isUserDragging = false;
      if (threeCtx.autoRotateResumeTimer) clearTimeout(threeCtx.autoRotateResumeTimer);
      threeCtx.autoRotateResumeTimer = setTimeout(() => {
        threeCtx.autoRotateResumeTimer = null;
        if (threeCtx.controls?.enabled && !appState.isTransitioning && !appState.prefersReducedMotion) {
          threeCtx.controls.autoRotate = true;
        }
      }, 2000);
    });

    // Lighting — warm amber tree core + cool twilight moonlight rim
    scene.add(new THREE.AmbientLight('#465a85', 0.85));
    scene.add(new THREE.HemisphereLight('#7a92c4', '#1d2740', 0.85));

    const warmCore = new THREE.PointLight('#ffbb66', 3.6, 8.8, 1.5);
    warmCore.position.set(0, 2.5, 0.25);
    scene.add(warmCore);

    const warmLower = new THREE.PointLight('#f2c97d', 2.0, 6.2, 1.7);
    warmLower.position.set(0.35, 1.25, 0.8);
    scene.add(warmLower);

    const moonlight = new THREE.DirectionalLight('#dfeaff', 1.45);
    moonlight.position.set(5.5, 8.2, -5.5);
    moonlight.castShadow = true;
    const shadowSize = appState.isLowPower ? 512 : 1024;
    moonlight.shadow.mapSize.set(shadowSize, shadowSize);
    moonlight.shadow.camera.near = 1;
    moonlight.shadow.camera.far = 22;
    moonlight.shadow.camera.left = -4.5;
    moonlight.shadow.camera.right = 4.5;
    moonlight.shadow.camera.top = 7;
    moonlight.shadow.camera.bottom = -1;
    moonlight.shadow.bias = -0.0005;
    scene.add(moonlight);

    const frontFill = new THREE.DirectionalLight('#f8e8d4', 0.65);
    frontFill.position.set(-2.5, 3.4, 6.5);
    scene.add(frontFill);

    threeCtx.renderer = renderer;
    threeCtx.scene = scene;
    threeCtx.camera = camera;
    threeCtx.controls = controls;

    createAnimeSkyDome();
    createFloor();
    createChristmasTree();
    createSnowfall();

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.56, 0.38, 0.8);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    threeCtx.composer = composer;
    threeCtx.bloomPass = bloomPass;
    threeCtx.useBloom = !appState.isLowPower || width >= 480;

    setCameraPreset('HERO_CAM');
    threeCtx.available = true;

    renderer.domElement.addEventListener('pointermove', handleCanvasPointerMove);
    renderer.domElement.addEventListener('pointerdown', handleCanvasPointerDown);
    renderer.domElement.addEventListener('pointerup', handleCanvasPointerUp);
  } catch {
    threeCtx.available = false;
  }
}

const tempBulbColor = new THREE.Color();

function startRenderLoop() {
  if (threeCtx.isRendering || !threeCtx.available) return;
  threeCtx.isRendering = true;
  threeCtx.clock.getDelta(); // reset delta spike after pause

  const tick = () => {
    if (!threeCtx.isRendering) return;
    threeCtx.rafId = requestAnimationFrame(tick);

    const delta = Math.min(threeCtx.clock.getDelta(), 0.05);
    const elapsed = threeCtx.clock.elapsedTime;

    // Gentle snow fall
    if (threeCtx.snowPoints && threeCtx.snowData && !appState.prefersReducedMotion) {
      const posAttr = threeCtx.snowPoints.geometry.attributes.position;
      const arr = posAttr.array;
      const { count, speeds, drifts, phases } = threeCtx.snowData;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        arr[i3 + 1] -= speeds[i] * delta;
        arr[i3] += Math.sin(elapsed * 0.65 + phases[i]) * drifts[i] * delta;
        if (arr[i3 + 1] < 0.05) arr[i3 + 1] = 10.8;
      }
      posAttr.needsUpdate = true;
    }

    // Fairy light twinkle
    if (threeCtx.fairyInstanced && threeCtx.fairyMeta.length > 0 && !appState.prefersReducedMotion) {
      for (let i = 0; i < threeCtx.fairyMeta.length; i++) {
        const item = threeCtx.fairyMeta[i];
        const wave = 0.5 + 0.5 * Math.sin(elapsed * item.speed + item.phase);
        const factor = THREE.MathUtils.lerp(item.minIntensity, item.maxIntensity, wave);
        tempBulbColor.copy(item.baseColor).multiplyScalar(factor);
        threeCtx.fairyInstanced.setColorAt(i, tempBulbColor);
      }
      if (threeCtx.fairyInstanced.instanceColor) {
        threeCtx.fairyInstanced.instanceColor.needsUpdate = true;
      }
    }

    // Gentle ornament sway
    if (!appState.prefersReducedMotion) {
      for (let i = 0; i < threeCtx.ornamentGroups.length; i++) {
        const o = threeCtx.ornamentGroups[i];
        o.group.position.y = o.baseY + Math.sin(elapsed * 1.5 + o.phase) * 0.012;
      }
    }

    // Subtle star halo pulse when hovering
    if (threeCtx.starSpriteHalo) {
      const baseHalo = threeCtx.isHoveringStar ? 1.85 : 1.32;
      const next = threeCtx.starSpriteHalo.scale.x + (baseHalo - threeCtx.starSpriteHalo.scale.x) * 0.14;
      threeCtx.starSpriteHalo.scale.set(next, next, 1);
    }

    if (threeCtx.controls?.enabled) {
      threeCtx.controls.update();
    }

    if (threeCtx.useBloom && threeCtx.composer) {
      threeCtx.composer.render();
    } else {
      threeCtx.renderer.render(threeCtx.scene, threeCtx.camera);
    }
  };

  tick();
}

function stopRenderLoop() {
  threeCtx.isRendering = false;
  if (threeCtx.rafId !== null) {
    cancelAnimationFrame(threeCtx.rafId);
    threeCtx.rafId = null;
  }
}

function raycastStar(clientX, clientY) {
  if (!threeCtx.renderer || threeCtx.hitTargets.length === 0) return null;
  const rect = threeCtx.renderer.domElement.getBoundingClientRect();
  threeCtx.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  threeCtx.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  threeCtx.raycaster.setFromCamera(threeCtx.pointer, threeCtx.camera);
  const hits = threeCtx.raycaster.intersectObjects(threeCtx.hitTargets, false);
  return hits.length > 0 ? hits[0].object : null;
}

function handleCanvasPointerMove(event) {
  if (appState.currentPage !== 'tree' || appState.isTransitioning) {
    threeCtx.isHoveringStar = false;
    return;
  }
  const hit = raycastStar(event.clientX, event.clientY);
  threeCtx.isHoveringStar = Boolean(hit);
  const cursor = hit ? 'pointer' : threeCtx.isUserDragging ? 'grabbing' : 'grab';
  threeCtx.renderer.domElement.style.cursor = cursor;
}

function handleCanvasPointerDown(event) {
  threeCtx.pointerDown = { x: event.clientX, y: event.clientY, time: performance.now() };
}

function handleCanvasPointerUp(event) {
  if (appState.currentPage !== 'tree' || appState.isTransitioning) return;

  const dx = event.clientX - threeCtx.pointerDown.x;
  const dy = event.clientY - threeCtx.pointerDown.y;
  const elapsed = performance.now() - threeCtx.pointerDown.time;
  if (Math.hypot(dx, dy) > 10 || elapsed > 450) return;

  const hit = raycastStar(event.clientX, event.clientY);
  if (hit && hit.userData.type === 'star') {
    handleStarClick();
  }
}

function enterTreePage() {
  if (appState.isTransitioning) return;
  appState.isTransitioning = true;

  if (dom['tree-user-name']) {
    dom['tree-user-name'].textContent = appState.userName || 'Kamu';
  }

  // Trigger Page 2 audio fade-in immediately inside user gesture
  fadeInMusic(AUDIO_CONFIG.page2TargetVolume, AUDIO_CONFIG.fadeInDuration);

  fadeOutElement(dom['page-login'], 0.55, () => {
    setActivePageUI('tree');
    setCameraPreset('HERO_CAM');
    dom['webgl-fallback']?.classList.toggle('is-hidden', threeCtx.available);

    fadeInElement(dom['page-tree'], 0.75, () => {
      appState.isTransitioning = false;
      enableOrbitControls();
    });
  });
}

function handleStarClick() {
  if (appState.isTransitioning || appState.currentPage !== 'tree') return;
  appState.isTransitioning = true;
  threeCtx.isHoveringStar = false;
  disableOrbitControls();

  // Pause & fade music down over 1.0s as user enters the Photobooth
  fadeOutAndPauseMusic(AUDIO_CONFIG.fadeOutDuration);

  const gsap = getGsap();
  const { position, target } = getResponsivePreset('STAR_ZOOM_CAM');

  if (!threeCtx.available || !gsap || appState.prefersReducedMotion) {
    enterBoothPage();
    return;
  }

  if (animHandles.cameraTween) animHandles.cameraTween.kill();

  const proxy = {
    px: threeCtx.camera.position.x,
    py: threeCtx.camera.position.y,
    pz: threeCtx.camera.position.z,
    tx: threeCtx.controls.target.x,
    ty: threeCtx.controls.target.y,
    tz: threeCtx.controls.target.z
  };

  animHandles.cameraTween = gsap.to(proxy, {
    px: position.x,
    py: position.y,
    pz: position.z,
    tx: target.x,
    ty: target.y,
    tz: target.z,
    duration: 1.55,
    ease: 'power3.inOut',
    onUpdate: () => {
      threeCtx.camera.position.set(proxy.px, proxy.py, proxy.pz);
      threeCtx.controls.target.set(proxy.tx, proxy.ty, proxy.tz);
      threeCtx.camera.lookAt(threeCtx.controls.target);
    },
    onComplete: () => {
      animHandles.cameraTween = null;
      enterBoothPage();
    }
  });
}

/* ==========================================================================
   8. PAGE 3 — DEDICATED PHOTOSTRIP BOOTH (4 Templates)
   ========================================================================== */

function loadTemplateImage(template) {
  const cached = appState.booth.templateImages.get(template.id);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      appState.booth.templateImages.set(template.id, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Gagal memuat ${template.src}`));
    img.src = template.src;
  });
}

function preloadAllTemplates() {
  for (const tpl of PHOTOSTRIP_TEMPLATES) {
    loadTemplateImage(tpl).catch(() => {
      // Handled gracefully if missing
    });
  }
}

function renderTemplatePicker() {
  const picker = dom['template-picker'];
  if (!picker) return;
  picker.innerHTML = '';

  for (const tpl of PHOTOSTRIP_TEMPLATES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-option';
    btn.setAttribute('role', 'radio');
    btn.dataset.templateId = tpl.id;
    const isSelected = tpl.id === appState.booth.selectedTemplateId;
    btn.classList.toggle('is-selected', isSelected);
    btn.setAttribute('aria-checked', String(isSelected));
    btn.disabled = appState.booth.isCapturing;

    const thumb = document.createElement('div');
    thumb.className = 'template-thumb';
    const img = document.createElement('img');
    img.src = tpl.src;
    img.alt = tpl.name;
    img.loading = 'eager';
    thumb.appendChild(img);

    const label = document.createElement('span');
    label.textContent = tpl.name;

    btn.append(thumb, label);
    btn.addEventListener('click', () => handleSelectTemplate(tpl.id));
    picker.appendChild(btn);
  }
}

async function handleSelectTemplate(templateId) {
  if (appState.booth.isCapturing || appState.booth.selectedTemplateId === templateId) return;
  appState.booth.selectedTemplateId = templateId;
  const tpl = getSelectedTemplate();

  const buttons = dom['template-picker']?.querySelectorAll('.template-option') || [];
  buttons.forEach((btn) => {
    const selected = btn.dataset.templateId === templateId;
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-checked', String(selected));
  });

  if (dom['selected-template-label']) {
    dom['selected-template-label'].textContent = tpl.name;
  }
  if (dom['booth-shot-total']) {
    dom['booth-shot-total'].textContent = String(tpl.slots.length);
  }

  // Keep only as many captures as fit the new template if slot count changed
  if (appState.booth.captures.length > tpl.slots.length) {
    appState.booth.captures = appState.booth.captures.slice(0, tpl.slots.length);
  }

  await loadTemplateImage(tpl).catch(() => {});
  renderPhotostripPreview();
  updateBoothControls();
}

function enterBoothPage() {
  appState.isTransitioning = true;
  dom['webgl-fallback']?.classList.add('is-hidden');
  renderTemplatePicker();

  const tpl = getSelectedTemplate();
  if (dom['selected-template-label']) dom['selected-template-label'].textContent = tpl.name;
  if (dom['booth-shot-total']) dom['booth-shot-total'].textContent = String(tpl.slots.length);

  fadeOutElement(dom['page-tree'], 0.45, async () => {
    setActivePageUI('booth');
    await loadTemplateImage(tpl).catch(() => {});
    renderPhotostripPreview();
    updateBoothControls();

    fadeInElement(dom['page-booth'], 0.65, () => {
      appState.isTransitioning = false;
      startBoothWebcam();
    });
  });
}

async function startBoothWebcam() {
  stopBoothWebcam();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showBoothCameraFallback(
      'Browser atau koneksi ini tidak mendukung akses kamera (gunakan localhost atau HTTPS). Kamu tetap bisa lanjut ke halaman rahasia.'
    );
    return;
  }

  if (dom['booth-status']) dom['booth-status'].textContent = 'Meminta izin akses kamera…';
  if (dom['booth-error']) dom['booth-error'].textContent = '';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user'
      },
      audio: false
    });

    // If user navigated away while permission prompt was open, stop tracks immediately
    if (appState.currentPage !== 'booth') {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    appState.booth.stream = stream;
    appState.booth.cameraUnavailable = false;
    dom['booth-fallback']?.classList.add('is-hidden');

    const video = dom['booth-video'];
    video.srcObject = stream;
    await video.play();

    const total = getSelectedTemplate().slots.length;
    if (dom['booth-status']) {
      dom['booth-status'].textContent =
        appState.booth.captures.length >= total
          ? 'Photostrip kamu sudah siap! Kamu bisa unduh atau foto ulang.'
          : `Kamera siap! Klik "Mulai Sesi Foto" untuk ${total} pose otomatis.`;
    }
    updateBoothControls();
  } catch (err) {
    const message =
      err && err.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Aktifkan izin kamera untuk memotret, atau lanjut langsung ke halaman rahasia.'
        : 'Kamera tidak terdeteksi pada perangkat ini. Kamu tetap bisa lanjut ke halaman rahasia.';
    showBoothCameraFallback(message);
  }
}

function showBoothCameraFallback(message) {
  stopBoothWebcam();
  appState.booth.cameraUnavailable = true;
  if (dom['booth-fallback-copy']) dom['booth-fallback-copy'].textContent = message;
  dom['booth-fallback']?.classList.remove('is-hidden');
  if (dom['booth-status']) {
    dom['booth-status'].textContent = 'Kamera tidak tersedia — lanjut ke halaman rahasia tetap bisa.';
  }
  updateBoothControls();
}

function stopBoothWebcam() {
  appState.booth.sessionToken += 1;
  appState.booth.isCapturing = false;

  if (animHandles.countdownTimeline) {
    animHandles.countdownTimeline.kill();
    animHandles.countdownTimeline = null;
  }
  if (animHandles.flashTween) {
    animHandles.flashTween.kill();
    animHandles.flashTween = null;
  }

  dom['booth-countdown']?.classList.add('is-hidden');
  dom['booth-shot-badge']?.classList.add('is-hidden');
  if (dom['booth-flash']) dom['booth-flash'].style.opacity = '0';

  if (appState.booth.stream) {
    appState.booth.stream.getTracks().forEach((track) => track.stop());
    appState.booth.stream = null;
  }

  if (dom['booth-video']) {
    dom['booth-video'].pause();
    dom['booth-video'].srcObject = null;
  }
}

function updateBoothControls() {
  const tpl = getSelectedTemplate();
  const isComplete = appState.booth.captures.length >= tpl.slots.length;
  const capturing = appState.booth.isCapturing;
  const hasStream = Boolean(appState.booth.stream);

  const startBtn = dom['booth-start'];
  const retakeBtn = dom['booth-retake'];
  const downloadBtn = dom['booth-download'];
  const continueBtn = dom['booth-continue'];

  if (startBtn) {
    const show = !isComplete && !appState.booth.cameraUnavailable;
    startBtn.classList.toggle('is-hidden', !show);
    startBtn.disabled = capturing || !hasStream;
  }

  if (retakeBtn) {
    retakeBtn.classList.toggle('is-hidden', !isComplete);
    retakeBtn.disabled = capturing || appState.booth.cameraUnavailable;
  }

  if (downloadBtn) {
    downloadBtn.classList.toggle('is-hidden', !isComplete);
    downloadBtn.disabled = capturing;
  }

  // Always allow proceeding if camera is unavailable OR capture is complete
  if (continueBtn) {
    const showContinue = isComplete || appState.booth.cameraUnavailable;
    continueBtn.classList.toggle('is-hidden', !showContinue);
    continueBtn.disabled = capturing;
  }

  // Lock template selector while actively counting down / capturing
  const pickerButtons = dom['template-picker']?.querySelectorAll('.template-option') || [];
  pickerButtons.forEach((btn) => {
    btn.disabled = capturing;
  });
}

function runCountdown(token) {
  return new Promise((resolve) => {
    const overlay = dom['booth-countdown'];
    const numEl = dom['booth-countdown-number'];
    const gsap = getGsap();

    if (!overlay || !numEl) {
      resolve(false);
      return;
    }

    overlay.classList.remove('is-hidden');
    const counts = ['3', '2', '1'];

    if (!gsap || appState.prefersReducedMotion) {
      let i = 0;
      numEl.textContent = counts[i];
      const timer = setInterval(() => {
        if (appState.booth.sessionToken !== token) {
          clearInterval(timer);
          overlay.classList.add('is-hidden');
          resolve(false);
          return;
        }
        i += 1;
        if (i >= counts.length) {
          clearInterval(timer);
          overlay.classList.add('is-hidden');
          resolve(true);
        } else {
          numEl.textContent = counts[i];
        }
      }, 950);
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        animHandles.countdownTimeline = null;
        overlay.classList.add('is-hidden');
        resolve(appState.booth.sessionToken === token);
      }
    });

    for (const label of counts) {
      tl.call(() => {
        if (appState.booth.sessionToken !== token) {
          tl.kill();
          overlay.classList.add('is-hidden');
          resolve(false);
          return;
        }
        numEl.textContent = label;
      }).fromTo(
        numEl,
        { opacity: 0, scale: 1.38 },
        { opacity: 1, scale: 1, duration: 0.92, ease: 'power2.out' }
      );
    }

    animHandles.countdownTimeline = tl;
  });
}

function triggerShutterFlash() {
  const flashEl = dom['booth-flash'];
  const gsap = getGsap();
  if (!flashEl) return;

  if (gsap && !appState.prefersReducedMotion) {
    animHandles.flashTween = gsap.fromTo(
      flashEl,
      { opacity: 0.92 },
      { opacity: 0, duration: 0.45, ease: 'power2.out' }
    );
  }
}

function captureMirroredFrame() {
  const video = dom['booth-video'];
  if (!video || !video.videoWidth || !video.videoHeight) return null;

  const w = video.videoWidth;
  const h = video.videoHeight;
  const frame = document.createElement('canvas');
  frame.width = w;
  frame.height = h;
  const ctx = frame.getContext('2d');

  // Mirror horizontally + subtle natural filter matching live CSS preview
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  if ('filter' in ctx) {
    ctx.filter = 'brightness(1.04) contrast(1.02)';
  }
  ctx.drawImage(video, 0, 0, w, h);
  ctx.restore();

  return frame;
}

async function startCaptureSequence() {
  if (appState.booth.isCapturing || !appState.booth.stream || appState.currentPage !== 'booth') {
    return;
  }

  const tpl = getSelectedTemplate();
  const totalShots = tpl.slots.length;
  const token = ++appState.booth.sessionToken;

  appState.booth.isCapturing = true;
  appState.booth.captures = [];
  if (dom['booth-error']) dom['booth-error'].textContent = '';

  renderPhotostripPreview();
  updateBoothControls();

  if (dom['booth-shot-total']) dom['booth-shot-total'].textContent = String(totalShots);
  dom['booth-shot-badge']?.classList.remove('is-hidden');

  for (let i = 0; i < totalShots; i++) {
    if (appState.booth.sessionToken !== token) return;

    if (dom['booth-shot-index']) dom['booth-shot-index'].textContent = String(i + 1);
    if (dom['booth-status']) dom['booth-status'].textContent = `Bersiap untuk pose ${i + 1} dari ${totalShots}…`;

    const ok = await runCountdown(token);
    if (!ok || appState.booth.sessionToken !== token) return;

    triggerShutterFlash();
    const frame = captureMirroredFrame();
    if (!frame) {
      if (dom['booth-error']) dom['booth-error'].textContent = 'Frame kamera belum siap. Silakan coba lagi.';
      break;
    }

    appState.booth.captures.push(frame);
    renderPhotostripPreview();

    if (i < totalShots - 1) {
      await new Promise((resolve) => setTimeout(resolve, 550));
    }
  }

  if (appState.booth.sessionToken !== token) return;

  appState.booth.isCapturing = false;
  dom['booth-shot-badge']?.classList.add('is-hidden');
  if (dom['booth-status']) {
    dom['booth-status'].textContent =
      appState.booth.captures.length >= totalShots
        ? 'Photostrip selesai! Kamu bisa ganti bingkai, unduh PNG, atau lanjut.'
        : 'Sesi foto dijeda. Tekan "Mulai Sesi Foto" untuk mengulang.';
  }
  updateBoothControls();
}

function drawCoverCrop(ctx, source, dx, dy, dWidth, dHeight) {
  const sw = source.naturalWidth || source.videoWidth || source.width;
  const sh = source.naturalHeight || source.videoHeight || source.height;
  if (!sw || !sh) return;

  const targetRatio = dWidth / dHeight;
  const sourceRatio = sw / sh;

  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (sourceRatio > targetRatio) {
    sWidth = sh * targetRatio;
    sx = (sw - sWidth) * 0.5;
  } else {
    sHeight = sw / targetRatio;
    sy = (sh - sHeight) * 0.5;
  }

  ctx.drawImage(source, sx, sy, sWidth, sHeight, dx, dy, dWidth, dHeight);
}

function composePhotostrip(targetCanvas) {
  const tpl = getSelectedTemplate();
  targetCanvas.width = tpl.canvasWidth;
  targetCanvas.height = tpl.canvasHeight;

  const ctx = targetCanvas.getContext('2d');
  ctx.clearRect(0, 0, tpl.canvasWidth, tpl.canvasHeight);
  ctx.fillStyle = '#1f2f50';
  ctx.fillRect(0, 0, tpl.canvasWidth, tpl.canvasHeight);

  // 1. Draw each captured photo with cover-crop math underneath the template PNG
  tpl.slots.forEach((slot, index) => {
    const shot = appState.booth.captures[index];
    ctx.save();
    ctx.beginPath();
    ctx.rect(slot.x, slot.y, slot.width, slot.height);
    ctx.clip();

    if (shot) {
      drawCoverCrop(ctx, shot, slot.x, slot.y, slot.width, slot.height);
    } else {
      ctx.fillStyle = '#2b3e66';
      ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
    }
    ctx.restore();
  });

  // 2. Draw selected transparent-window template PNG cleanly on top
  const templateImg = appState.booth.templateImages.get(tpl.id);
  if (templateImg) {
    ctx.drawImage(templateImg, 0, 0, tpl.canvasWidth, tpl.canvasHeight);
  }
}

function renderPhotostripPreview() {
  const canvas = dom['photostrip-canvas'];
  if (!canvas) return;
  composePhotostrip(canvas);
}

async function downloadPhotostrip() {
  const tpl = getSelectedTemplate();
  if (appState.booth.captures.length < tpl.slots.length) return;

  await loadTemplateImage(tpl).catch(() => {});
  const exportCanvas = document.createElement('canvas');
  composePhotostrip(exportCanvas);

  const fileName = `malam-natal-${sanitizeFilenamePart(appState.userName)}-${tpl.id}.png`;

  if (exportCanvas.toBlob) {
    exportCanvas.toBlob((blob) => {
      if (!blob) {
        if (dom['booth-error']) dom['booth-error'].textContent = 'Gagal membuat file PNG.';
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  } else {
    const link = document.createElement('a');
    link.href = exportCanvas.toDataURL('image/png');
    link.download = fileName;
    link.click();
  }
}

function setupBoothHandlers() {
  dom['booth-start']?.addEventListener('click', startCaptureSequence);

  dom['booth-retake']?.addEventListener('click', () => {
    if (appState.booth.isCapturing) return;
    appState.booth.captures = [];
    renderPhotostripPreview();
    startCaptureSequence();
  });

  dom['booth-download']?.addEventListener('click', downloadPhotostrip);

  dom['booth-retry-camera']?.addEventListener('click', startBoothWebcam);

  dom['booth-continue']?.addEventListener('click', () => {
    if (appState.booth.isCapturing) return;
    // Always stop webcam tracks cleanly before leaving Page 3
    stopBoothWebcam();
    enterSecretPage();
  });

  dom['webgl-continue']?.addEventListener('click', () => {
    fadeOutAndPauseMusic(AUDIO_CONFIG.fadeOutDuration);
    enterBoothPage();
  });
}

/* ==========================================================================
   9. PAGE 4 — SECRET PAGE & PAPER AIRPLANE WISH FINALE
   ========================================================================== */

function enterSecretPage() {
  if (appState.isTransitioning) return;
  appState.isTransitioning = true;

  // Safety guarantee: release webcam tracks
  stopBoothWebcam();

  const visitor = appState.userName || 'you';
  if (dom['secret-name']) dom['secret-name'].textContent = visitor;
  if (dom['secret-sender']) dom['secret-sender'].textContent = ADMIN_NAME;

  // Resume/start audio smoothly (0 -> 1.0 over 2.5s)
  fadeInMusic(AUDIO_CONFIG.page4TargetVolume, AUDIO_CONFIG.fadeInDuration);

  fadeOutElement(dom['page-booth'], 0.5, () => {
    setActivePageUI('secret');

    const gsap = getGsap();
    const rises = dom['admin-letter']?.querySelectorAll('.rise') || [];
    const wishCard = dom['wish-form'];

    if (gsap && !appState.prefersReducedMotion) {
      gsap.set([...rises, wishCard], { opacity: 0, y: 20 });
    }

    fadeInElement(dom['page-secret'], 0.65, () => {
      appState.isTransitioning = false;
      if (gsap && !appState.prefersReducedMotion) {
        const tl = gsap.timeline();
        tl.to(rises, {
          opacity: 1,
          y: 0,
          duration: 0.78,
          stagger: 0.16,
          ease: 'power3.out'
        }).to(
          wishCard,
          { opacity: 1, y: 0, duration: 0.72, ease: 'power3.out' },
          '-=0.35'
        );
      }
    });
  });
}

function cubicBezier(t, p0, p1, p2, p3) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  return uu * u * p0 + 3 * uu * t * p1 + 3 * u * tt * p2 + tt * t * p3;
}

function cubicBezierTangent(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return 3 * u * u * (p1 - p0) + 6 * u * t * (p2 - p1) + 3 * t * t * (p3 - p2);
}

function emitSparkle(x, y) {
  const container = dom['plane-sparkles'];
  const gsap = getGsap();
  if (!container || !gsap) return;

  const spark = document.createElement('span');
  spark.className = 'spark';
  spark.style.left = `${x}px`;
  spark.style.top = `${y}px`;
  const size = 4 + Math.random() * 6;
  spark.style.width = `${size}px`;
  spark.style.height = `${size}px`;
  container.appendChild(spark);

  gsap.fromTo(
    spark,
    { opacity: 0.95, scale: 1 },
    {
      x: (Math.random() - 0.5) * 44,
      y: 12 + Math.random() * 32,
      opacity: 0,
      scale: 0.2,
      duration: 0.85 + Math.random() * 0.45,
      ease: 'power2.out',
      onComplete: () => spark.remove()
    }
  );
}

function revealClosingScreen() {
  const visitor = appState.userName || 'you';
  if (dom['closing-copy']) {
    dom['closing-copy'].textContent =
      `Your wishes have flown away with the snow tonight. Merry Christmas, ${visitor}.`;
  }

  dom['secret-content']?.classList.add('is-hidden');
  const closing = dom['closing-screen'];
  if (!closing) return;

  closing.hidden = false;
  const gsap = getGsap();
  if (gsap && !appState.prefersReducedMotion) {
    gsap.fromTo(
      closing,
      { opacity: 0, y: 24, scale: 0.96 },
      { opacity: 1, y: 0, scale: 1, duration: 1.05, ease: 'power3.out' }
    );
  }
}

function launchPaperPlaneWish() {
  const wishCard = dom['wish-form'];
  const letterCard = dom['admin-letter'];
  const plane = dom['paper-plane'];
  const gsap = getGsap();

  if (!wishCard || !plane || !gsap || appState.prefersReducedMotion) {
    revealClosingScreen();
    return;
  }

  const cardRect = wishCard.getBoundingClientRect();
  const startX = cardRect.left + cardRect.width * 0.5;
  const startY = cardRect.top + cardRect.height * 0.45;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Curved upward trajectory across the starry sky into the distance
  const p0 = { x: startX, y: startY };
  const p1 = { x: startX + Math.min(260, vw * 0.28), y: startY - Math.max(90, vh * 0.14) };
  const p2 = { x: Math.max(40, startX - vw * 0.24), y: vh * 0.26 };
  const p3 = { x: vw * 0.86, y: -90 };

  plane.hidden = false;
  gsap.set(plane, {
    x: startX - 54,
    y: startY - 36,
    scale: 0.25,
    rotation: -12,
    opacity: 0
  });

  let lastSparkTime = 0;
  const flight = { t: 0 };

  const tl = gsap.timeline({
    onComplete: () => {
      plane.hidden = true;
      animHandles.planeTimeline = null;
      revealClosingScreen();
    }
  });

  // Step 1: Fold & morph the wish card into the paper airplane
  tl.to(wishCard, {
    scaleX: 0.46,
    scaleY: 0.16,
    rotationX: 68,
    skewX: -24,
    duration: 0.55,
    ease: 'power2.in'
  })
    .to(
      wishCard,
      {
        scale: 0.08,
        rotationZ: -18,
        opacity: 0,
        duration: 0.35,
        ease: 'power2.in'
      },
      '+=0.02'
    )
    .to(
      plane,
      {
        opacity: 1,
        scale: 1.05,
        duration: 0.38,
        ease: 'back.out(1.6)'
      },
      '-=0.28'
    )
    // Softly dim/fade the letter card as the wish begins its journey
    .to(
      letterCard,
      {
        opacity: 0,
        y: -18,
        duration: 0.8,
        ease: 'power2.inOut'
      },
      '+=0.08'
    )
    // Step 2: Soar along graceful cubic Bezier curve into the starry sky
    .to(
      flight,
      {
        t: 1,
        duration: 2.95,
        ease: 'power1.inOut',
        onUpdate: () => {
          const t = flight.t;
          const x = cubicBezier(t, p0.x, p1.x, p2.x, p3.x);
          const y = cubicBezier(t, p0.y, p1.y, p2.y, p3.y);
          const dx = cubicBezierTangent(t, p0.x, p1.x, p2.x, p3.x);
          const dy = cubicBezierTangent(t, p0.y, p1.y, p2.y, p3.y);
          const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 14;
          const scale = THREE.MathUtils.lerp(1.05, 0.22, Math.pow(t, 0.88));
          const opacity = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;

          gsap.set(plane, {
            x: x - 54,
            y: y - 36,
            rotation: angleDeg,
            scale,
            opacity
          });

          const now = performance.now();
          if (now - lastSparkTime > 48 && t < 0.92) {
            lastSparkTime = now;
            emitSparkle(x, y);
          }
        }
      },
      '-=0.65'
    );

  animHandles.planeTimeline = tl;
}

function setupSecretHandlers() {
  const form = dom['wish-form'];
  const textarea = dom['wish-text'];
  const submitBtn = dom['wish-submit'];
  const errorEl = dom['wish-error'];

  textarea?.addEventListener('input', () => {
    if (errorEl) errorEl.textContent = '';
  });

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (appState.secret.wishSubmitted) return;

    const wish = (textarea?.value || '').trim();
    if (!wish) {
      if (errorEl) errorEl.textContent = 'Please write your wishes before launching the paper plane.';
      textarea?.focus();
      return;
    }

    if (errorEl) errorEl.textContent = '';
    appState.secret.wishSubmitted = true;
    if (textarea) textarea.disabled = true;
    if (submitBtn) submitBtn.disabled = true;

    launchPaperPlaneWish();
  });
}

/* ==========================================================================
   10. GLOBAL LIFECYCLE & RESIZE
   ========================================================================== */

function handleResize() {
  if (!threeCtx.available) return;

  const width = window.innerWidth;
  const height = Math.max(1, window.innerHeight);
  const aspect = width / height;

  threeCtx.camera.fov = aspect < 0.75 ? 50 : 44;
  threeCtx.camera.aspect = aspect;
  threeCtx.camera.updateProjectionMatrix();

  threeCtx.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, appState.isLowPower ? 1.5 : 2));
  threeCtx.renderer.setSize(width, height);
  threeCtx.composer?.setSize(width, height);
  threeCtx.bloomPass?.setSize(width, height);

  if (appState.currentPage === 'tree' && !appState.isTransitioning) {
    setCameraPreset('HERO_CAM');
  }
}

function cleanupApplication() {
  stopBoothWebcam();
  stopRenderLoop();
  killAudioFade();

  if (animHandles.cameraTween) animHandles.cameraTween.kill();
  if (animHandles.planeTimeline) animHandles.planeTimeline.kill();
  for (const tw of animHandles.starTweens) tw.kill();

  if (threeCtx.scene) {
    threeCtx.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  threeCtx.renderer?.dispose();
}

function initApplication() {
  appState.isLowPower = detectLowPowerDevice();
  cacheDomElements();

  initAudio();
  preloadAllTemplates();
  initThreeEnvironment();

  setupLoginHandlers();
  setupBoothHandlers();
  setupSecretHandlers();

  dom['mute-btn']?.addEventListener('click', handleMuteToggle);
  window.addEventListener('resize', handleResize);
  window.addEventListener('beforeunload', cleanupApplication);

  setActivePageUI('login');
}

initApplication();
