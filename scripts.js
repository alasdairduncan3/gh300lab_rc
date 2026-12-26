import * as THREE from "three";

const container = document.querySelector("#scene-container");
const loading = document.querySelector("#loading");
const scrambleButton = document.querySelector("#scramble-button");
const solveButton = document.querySelector("#solve-button");
const playButton = document.querySelector("#play-button");
const pauseButton = document.querySelector("#pause-button");
const stepButton = document.querySelector("#step-button");
const controlPanel = document.querySelector(".control-panel");
const reorientButton = document.querySelector("#reorient-button");
const labelsButton = document.querySelector("#labels-button");
const fullscreenButton = document.querySelector("#fullscreen-button");
const moveCount = document.querySelector("#move-count");
const moveCaption = document.querySelector("#move-caption");
const progressBar = document.querySelector("#progress-bar");
const moveList = document.querySelector("#move-list");
const sequenceLength = document.querySelector("#sequence-length");
const stageState = document.querySelector("#stage-state");
const faceTurnButtons = [...document.querySelectorAll(".face-turn-button")];

const CUBE_SIZE = 0.94;
const SPACING = 1;
const SCRAMBLE_ANIMATION_MS = 100;
const SCRAMBLE_MOVE_DELAY_MS = 25;
const SOLVE_ANIMATION_MS = 900;
const SOLVE_MOVE_DELAY_MS = 500;
const MANUAL_ANIMATION_MS = 340;
const CENTER_CLICK_DELAY_MS = 260;
const DRAG_ROTATION_SPEED = 0.008;
const DRAG_THRESHOLD = 8;
const INITIAL_CAMERA_POSITION = new THREE.Vector3(5.2, 4.7, 6.3);
const FACE_COLORS = {
  right: 0xe8393b,
  left: 0xff7533,
  top: 0xfff6df,
  bottom: 0xffc928,
  front: 0x00b976,
  back: 0x2864eb,
};
const DARK_COLOR = 0x18202d;
const FACE_DEFINITIONS = {
  R: { axis: "x", layer: 1, angle: -Math.PI / 2 },
  L: { axis: "x", layer: -1, angle: Math.PI / 2 },
  U: { axis: "y", layer: 1, angle: -Math.PI / 2 },
  D: { axis: "y", layer: -1, angle: Math.PI / 2 },
  F: { axis: "z", layer: 1, angle: -Math.PI / 2 },
  B: { axis: "z", layer: -1, angle: Math.PI / 2 },
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101621);
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.copy(INITIAL_CAMERA_POSITION);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
container.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xc9dcff, 0x273044, 2.1));
const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
keyLight.position.set(5, 8, 6);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x8db6ff, 1.4);
fillLight.position.set(-5, 2, -4);
scene.add(fillLight);

const cubeGroup = new THREE.Group();
scene.add(cubeGroup);
const cubelets = [];
const cubeletGeometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
const faceLabelGeometry = new THREE.PlaneGeometry(0.8, 0.8);
const faceLabels = [];
const cubeletMaterials = [
  new THREE.MeshStandardMaterial({ color: FACE_COLORS.right, roughness: 0.28, metalness: 0.02 }),
  new THREE.MeshStandardMaterial({ color: FACE_COLORS.left, roughness: 0.28, metalness: 0.02 }),
  new THREE.MeshStandardMaterial({ color: FACE_COLORS.top, roughness: 0.28, metalness: 0.02 }),
  new THREE.MeshStandardMaterial({ color: FACE_COLORS.bottom, roughness: 0.28, metalness: 0.02 }),
  new THREE.MeshStandardMaterial({ color: FACE_COLORS.front, roughness: 0.28, metalness: 0.02 }),
  new THREE.MeshStandardMaterial({ color: FACE_COLORS.back, roughness: 0.28, metalness: 0.02 }),
];
const darkMaterial = new THREE.MeshStandardMaterial({ color: DARK_COLOR, roughness: 0.4 });
const raycaster = new THREE.Raycaster();
const pointerVector = new THREE.Vector2();
const cameraRight = new THREE.Vector3();
const cameraUp = new THREE.Vector3(0, 1, 0);
const yawRotation = new THREE.Quaternion();
const pitchRotation = new THREE.Quaternion();
camera.updateMatrixWorld();
cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
const pivot = new THREE.Group();
scene.add(pivot);
const moveHistory = [];

let renderFrame = 0;
let moveQueue = [];
let currentMove = -1;
let completedMoves = 0;
let isAnimating = false;
let playbackState = "idle";
let activeAction = "scramble";
let pointerDown = null;
let isReorienting = false;
let solveMode = false;
let faceLabelsVisible = false;
let cssFullscreen = false;
let centerClickTimer = 0;
let pendingCenterClickFace = "";

function addFaceLabel(cubelet, text, normal, up) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create the face-label canvas context.");
  context.fillStyle = "rgba(12, 17, 26, 0.42)";
  context.font = "600 100px monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 64, 66);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const label = new THREE.Mesh(faceLabelGeometry, material);
  label.position.copy(normal).multiplyScalar(CUBE_SIZE / 2 + 0.008);
  const yAxis = up.clone().addScaledVector(normal, -up.dot(normal)).normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, normal).normalize();
  label.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, normal));
  label.visible = faceLabelsVisible;
  cubelet.add(label);
  faceLabels.push(label);
}

function makeCubelet(x, y, z) {
  const materials = [
    x === 1 ? cubeletMaterials[0] : darkMaterial,
    x === -1 ? cubeletMaterials[1] : darkMaterial,
    y === 1 ? cubeletMaterials[2] : darkMaterial,
    y === -1 ? cubeletMaterials[3] : darkMaterial,
    z === 1 ? cubeletMaterials[4] : darkMaterial,
    z === -1 ? cubeletMaterials[5] : darkMaterial,
  ];
  const mesh = new THREE.Mesh(cubeletGeometry, materials);
  mesh.position.set(x * SPACING, y * SPACING, z * SPACING);
  mesh.userData.grid = { x, y, z };
  cubeGroup.add(mesh);
  cubelets.push(mesh);
  if (x === 1 && y === 0 && z === 0) addFaceLabel(mesh, "R", new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
  if (x === -1 && y === 0 && z === 0) addFaceLabel(mesh, "L", new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0));
  if (y === 1 && x === 0 && z === 0) addFaceLabel(mesh, "U", new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  if (y === -1 && x === 0 && z === 0) addFaceLabel(mesh, "D", new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1));
  if (z === 1 && x === 0 && y === 0) addFaceLabel(mesh, "F", new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
  if (z === -1 && x === 0 && y === 0) addFaceLabel(mesh, "B", new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0));
}

for (let x = -1; x <= 1; x += 1) {
  for (let y = -1; y <= 1; y += 1) {
    for (let z = -1; z <= 1; z += 1) makeCubelet(x, y, z);
  }
}

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(3.35, 64),
  new THREE.MeshBasicMaterial({ color: 0x171f2b, transparent: true, opacity: 0.8 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -2.35;
scene.add(floor);

function requestRender() {
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    renderer.render(scene, camera);
  });
}

function resize() {
  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  requestRender();
}

const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(container);
resize();
loading.classList.add("is-hidden");
window.setTimeout(() => loading.remove(), 350);
requestRender();

function parseNotation(move) {
  const face = move[0];
  const definition = FACE_DEFINITIONS[face];
  const turns = move.endsWith("2") ? 2 : move.endsWith("'") ? -1 : 1;
  return { face, turns, definition };
}

function formatMove(face, turns) {
  if (turns === 2 || turns === -2) return `${face}2`;
  return turns === -1 ? `${face}'` : face;
}

function invertMove(move) {
  const parsed = parseNotation(move);
  return formatMove(parsed.face, parsed.turns === 2 ? 2 : -parsed.turns);
}

function makeScramble(length = 25) {
  const faces = Object.keys(FACE_DEFINITIONS);
  const moves = [];
  let previousFace = "";
  for (let index = 0; index < length; index += 1) {
    let face = faces[Math.floor(Math.random() * faces.length)];
    while (face === previousFace) face = faces[Math.floor(Math.random() * faces.length)];
    previousFace = face;
    const turns = [1, -1, 2][Math.floor(Math.random() * 3)];
    moves.push(formatMove(face, turns));
  }
  return moves;
}

function setStageStatus(text, className = "") {
  stageState.classList.remove("is-scrambled", "is-moving");
  if (className) stageState.classList.add(className);
  stageState.lastChild.textContent = ` ${text}`;
}

function renderMoveList() {
  moveList.replaceChildren();
  if (moveQueue.length === 0) {
    moveList.innerHTML = '<span class="empty-sequence">Your move history will appear here.</span>';
    return;
  }
  moveQueue.forEach((move, index) => {
    const token = document.createElement("span");
    token.className = "move-token";
    if (index < completedMoves) token.classList.add("is-done");
    if (index === currentMove) token.classList.add("is-current");
    token.textContent = move;
    moveList.appendChild(token);
  });
  const currentToken = moveList.querySelector(".is-current");
  currentToken?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function updatePlaybackUI() {
  const total = moveQueue.length;
  const isPlaying = playbackState === "playing";
  const controlsBusy = isPlaying || isAnimating;
  moveCount.innerHTML = `${String(completedMoves).padStart(2, "0")} <span>/ ${String(total).padStart(2, "0")}</span>`;
  sequenceLength.textContent = `${total} ${total === 1 ? "MOVE" : "MOVES"}`;
  progressBar.style.width = total ? `${Math.min((completedMoves / total) * 100, 100)}%` : "0%";
  scrambleButton.disabled = controlsBusy;
  solveButton.disabled = controlsBusy || (!solveMode && moveHistory.length === 0);
  solveButton.classList.toggle("is-active", solveMode);
  solveButton.setAttribute("aria-pressed", String(solveMode));
  solveButton.innerHTML = solveMode
    ? '<span class="button-icon" aria-hidden="true">↶</span> Exit solve mode'
    : '<span class="button-icon" aria-hidden="true">↶</span> Solve mode';
  controlPanel.classList.toggle("solve-mode", solveMode);
  playButton.disabled = !solveMode || moveQueue.length === 0 || completedMoves >= total || isPlaying || isAnimating;
  pauseButton.disabled = !isPlaying;
  stepButton.disabled = !solveMode || moveQueue.length === 0 || completedMoves >= total || isPlaying || isAnimating;
  faceTurnButtons.forEach((button) => { button.disabled = solveMode || controlsBusy; });
  playButton.innerHTML = '<span aria-hidden="true">▶</span> Play';
  pauseButton.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pause';
  if (solveMode) renderMoveList();
  else if (moveList.childElementCount) moveList.replaceChildren();
}

function getLayerCubelets(axis, layer) {
  return cubelets.filter((cubelet) => Math.round(cubelet.position[axis]) === layer);
}

function snapCubelet(cubelet) {
  cubelet.position.set(
    Math.round(cubelet.position.x),
    Math.round(cubelet.position.y),
    Math.round(cubelet.position.z),
  );
  const q = cubelet.quaternion;
  const components = [q.x, q.y, q.z, q.w].map((value) => Math.round(value * 1000) / 1000);
  cubelet.quaternion.set(...components).normalize();
}

function animateMove(notation) {
  return new Promise((resolve) => {
    const { face, turns, definition } = parseNotation(notation);
    const selected = getLayerCubelets(definition.axis, definition.layer);
    pivot.rotation.set(0, 0, 0);
    cubeGroup.add(pivot);
    selected.forEach((cubelet) => pivot.attach(cubelet));

    const targetAngle = definition.angle * turns;
    const start = performance.now();
    const duration = activeAction === "scramble"
      ? SCRAMBLE_ANIMATION_MS
      : activeAction === "solve" ? SOLVE_ANIMATION_MS : MANUAL_ANIMATION_MS;
    isAnimating = true;
    setStageStatus(`TURNING ${face}`, "is-moving");
    updatePlaybackUI();

    function animate(now) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      pivot.rotation[definition.axis] = targetAngle * eased;
      requestRender();
      if (progress < 1) {
        requestAnimationFrame(animate);
        return;
      }

      pivot.rotation[definition.axis] = targetAngle;
      selected.forEach((cubelet) => {
        cubeGroup.attach(cubelet);
        snapCubelet(cubelet);
        const grid = cubelet.userData.grid;
        grid.x = Math.round(cubelet.position.x);
        grid.y = Math.round(cubelet.position.y);
        grid.z = Math.round(cubelet.position.z);
      });
      cubeGroup.remove(pivot);
      pivot.rotation.set(0, 0, 0);
      isAnimating = false;
      if (activeAction === "solve") moveHistory.pop();
      else moveHistory.push(notation);
      completedMoves += 1;
      moveCaption.textContent = activeAction === "solve"
        ? `Undoing ${notation} · step ${completedMoves} of ${moveQueue.length}`
        : activeAction === "manual"
          ? `Manual move ${notation}.`
          : `Turn ${notation} · step ${completedMoves} of ${moveQueue.length}`;
      setStageStatus(moveHistory.length ? "SCRAMBLED" : "SOLVED", moveHistory.length ? "is-scrambled" : "");
      updatePlaybackUI();
      requestRender();
      resolve();
    }

    requestAnimationFrame(animate);
  });
}

async function runNextMove() {
  if (isAnimating || playbackState !== "playing" || completedMoves >= moveQueue.length) return;
  currentMove = completedMoves;
  await animateMove(moveQueue[currentMove]);
  if (playbackState !== "playing") return;
  if (completedMoves >= moveQueue.length) {
    finishPlayback();
    return;
  }
  window.setTimeout(() => {
    if (playbackState === "playing") runNextMove();
  }, activeAction === "scramble" ? SCRAMBLE_MOVE_DELAY_MS : SOLVE_MOVE_DELAY_MS);
}

function finishPlayback() {
  playbackState = "idle";
  currentMove = -1;
  moveCaption.textContent = activeAction === "solve"
    ? "Puzzle solved. Nice work."
    : activeAction === "manual"
      ? "Move complete. Keep experimenting or solve the cube."
      : "Scramble complete. Ready to solve?";
  setStageStatus(moveHistory.length ? "SCRAMBLED" : "SOLVED", moveHistory.length ? "is-scrambled" : "");
  updatePlaybackUI();
}

function startSequence(moves, action, play = true) {
  if (isAnimating || playbackState === "playing") return;
  moveQueue = [...moves];
  completedMoves = 0;
  currentMove = !play && moves.length > 0 ? 0 : -1;
  activeAction = action;
  playbackState = play ? "playing" : "paused";
  moveCaption.textContent = action === "solve"
    ? "Solution ready. Press Play to watch."
    : action === "manual"
      ? "Making your manual face turn."
      : "Scrambling the cube...";
  updatePlaybackUI();
  if (play) runNextMove();
}

function scramble() {
  if (playbackState === "playing" || isAnimating) return;
  solveMode = false;
  startSequence(makeScramble(25), "scramble");
}

function solve() {
  if (playbackState === "playing" || isAnimating) return;
  if (solveMode) {
    solveMode = false;
    playbackState = "idle";
    moveQueue = [];
    currentMove = -1;
    completedMoves = 0;
    activeAction = "manual";
    moveCaption.textContent = "Solve mode closed.";
    setStageStatus(moveHistory.length ? "SCRAMBLED" : "SOLVED", moveHistory.length ? "is-scrambled" : "");
    updatePlaybackUI();
    return;
  }
  if (moveHistory.length === 0) return;
  solveMode = true;
  const solution = [...moveHistory].reverse().map(invertMove);
  startSequence(solution, "solve", false);
}

function reorientCube() {
  if (isReorienting) return;
  pointerDown = null;
  isReorienting = true;
  reorientButton.disabled = true;
  const startOrientation = cubeGroup.quaternion.clone();
  const targetOrientation = new THREE.Quaternion();
  const startTime = performance.now();
  const duration = 550;

  function animateReorient(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - (1 - progress) ** 3;
    cubeGroup.quaternion.copy(startOrientation).slerp(targetOrientation, eased);
    requestRender();
    if (progress < 1) {
      requestAnimationFrame(animateReorient);
      return;
    }
    isReorienting = false;
    reorientButton.disabled = false;
  }

  requestAnimationFrame(animateReorient);
}

function toggleFaceLabels() {
  faceLabelsVisible = !faceLabelsVisible;
  faceLabels.forEach((label) => { label.visible = faceLabelsVisible; });
  labelsButton.setAttribute("aria-pressed", String(faceLabelsVisible));
  labelsButton.textContent = faceLabelsVisible ? "LABELS ON" : "LABELS OFF";
  requestRender();
}

function updateFullscreenButton() {
  const isFullscreen = document.fullscreenElement !== null || cssFullscreen;
  fullscreenButton.textContent = isFullscreen ? "EXIT FULL" : "FULLSCREEN";
  fullscreenButton.setAttribute("aria-pressed", String(isFullscreen));
  fullscreenButton.setAttribute("aria-label", isFullscreen ? "Exit fullscreen" : "Enter fullscreen");
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (cssFullscreen) {
      setCssFullscreen(false);
    } else if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    } else {
      setCssFullscreen(true);
    }
  } catch (error) {
    console.error("Unable to toggle fullscreen:", error);
    if (!document.fullscreenElement) {
      setCssFullscreen(true);
      moveCaption.textContent = "Using in-page fullscreen; browser fullscreen is unavailable.";
    } else {
      moveCaption.textContent = "Fullscreen could not be changed.";
    }
  }
}

function setCssFullscreen(enabled) {
  cssFullscreen = enabled;
  document.body.classList.toggle("fullscreen-fallback", enabled);
  updateFullscreenButton();
  resize();
}

function startManualMove(move) {
  if (isAnimating || playbackState === "playing" || playbackState === "paused") return;
  startSequence([move], "manual");
}

function handleCenterSquareClick(face) {
  if (centerClickTimer) {
    window.clearTimeout(centerClickTimer);
    centerClickTimer = 0;
    const moves = pendingCenterClickFace === face
      ? [`${face}'`]
      : [pendingCenterClickFace, face];
    pendingCenterClickFace = "";
    startSequence(moves, "manual");
    return;
  }

  pendingCenterClickFace = face;
  centerClickTimer = window.setTimeout(() => {
    centerClickTimer = 0;
    pendingCenterClickFace = "";
    startSequence([face], "manual");
  }, CENTER_CLICK_DELAY_MS);
}

scrambleButton.addEventListener("click", scramble);
solveButton.addEventListener("click", solve);
reorientButton.addEventListener("click", reorientCube);
labelsButton.addEventListener("click", toggleFaceLabels);
fullscreenButton.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", () => {
  cssFullscreen = false;
  document.body.classList.remove("fullscreen-fallback");
  updateFullscreenButton();
  resize();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && cssFullscreen) setCssFullscreen(false);
});
faceTurnButtons.forEach((button) => {
  button.addEventListener("click", () => startManualMove(button.dataset.move));
});
playButton.addEventListener("click", () => {
  if (playbackState === "paused") {
    playbackState = "playing";
    updatePlaybackUI();
    runNextMove();
    return;
  }
  if (moveQueue.length > 0) {
    playbackState = "playing";
    updatePlaybackUI();
    runNextMove();
  }
});
pauseButton.addEventListener("click", () => {
  if (playbackState !== "playing") return;
  playbackState = "paused";
  moveCaption.textContent = "Paused. Step through or resume when ready.";
  updatePlaybackUI();
});
stepButton.addEventListener("click", async () => {
  if (isAnimating || moveQueue.length === 0 || completedMoves >= moveQueue.length) return;
  if (playbackState === "playing") return;
  if (playbackState === "idle") playbackState = "paused";
  currentMove = completedMoves;
  await animateMove(moveQueue[currentMove]);
  playbackState = "paused";
  if (completedMoves >= moveQueue.length) finishPlayback();
  else {
    moveCaption.textContent = `Paused after ${completedMoves} of ${moveQueue.length} moves.`;
    updatePlaybackUI();
  }
});

renderer.domElement.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  pointerDown = {
    x: event.clientX,
    y: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    dragged: false,
    face: "",
    isCenterSquare: false,
  };
  renderer.domElement.setPointerCapture(event.pointerId);
  cubeGroup.updateMatrixWorld(true);
  const bounds = renderer.domElement.getBoundingClientRect();
  pointerVector.set(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointerVector, camera);
  const intersection = raycaster.intersectObjects(cubelets, false)[0];
  if (!intersection) return;
  const localNormal = intersection.face.normal.clone()
    .transformDirection(intersection.object.matrixWorld)
    .applyQuaternion(cubeGroup.quaternion.clone().invert())
    .normalize();
  const axis = ["x", "y", "z"].reduce((best, candidate) => (
    Math.abs(localNormal[candidate]) > Math.abs(localNormal[best]) ? candidate : best
  ), "x");
  const value = Math.sign(localNormal[axis]);
  pointerDown.face = axis === "x" ? (value > 0 ? "R" : "L")
    : axis === "y" ? (value > 0 ? "U" : "D")
      : (value > 0 ? "F" : "B");
  const grid = intersection.object.userData.grid;
  pointerDown.isCenterSquare = ["x", "y", "z"].every((coordinate) => coordinate === axis || grid[coordinate] === 0);
});
renderer.domElement.addEventListener("pointermove", (event) => {
  if (!pointerDown) return;
  if (!pointerDown.dragged
    && Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > DRAG_THRESHOLD) {
    pointerDown.dragged = true;
  }
  if (!pointerDown.dragged || isReorienting) return;
  const dx = event.clientX - pointerDown.lastX;
  const dy = event.clientY - pointerDown.lastY;
  pointerDown.lastX = event.clientX;
  pointerDown.lastY = event.clientY;

  yawRotation.setFromAxisAngle(cameraUp, dx * DRAG_ROTATION_SPEED);
  pitchRotation.setFromAxisAngle(cameraRight, dy * DRAG_ROTATION_SPEED);
  cubeGroup.quaternion.premultiply(yawRotation).premultiply(pitchRotation).normalize();
  requestRender();
});
renderer.domElement.addEventListener("pointerup", (event) => {
  if (!pointerDown) return;
  const start = pointerDown;
  pointerDown = null;
  if (!start.dragged && start.isCenterSquare && !solveMode
    && playbackState !== "playing" && playbackState !== "paused" && !isAnimating && !isReorienting) {
    handleCenterSquareClick(start.face);
  }
});

renderer.domElement.addEventListener("pointercancel", () => { pointerDown = null; });

moveCaption.textContent = "Ready when you are.";
updatePlaybackUI();
setStageStatus("SOLVED");
updateFullscreenButton();
