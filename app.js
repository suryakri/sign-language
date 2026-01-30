import vision from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const { FilesetResolver, HandLandmarker, DrawingUtils } = vision;

// ---------- SETTINGS ----------
let MODE = "NORMAL"; // NORMAL / EMERGENCY
let RUNNING = true;

const USER_EMERGENCY_PROFILE = {
  name: "Anandu",
  phone: "8134674290",
  allergies: "No allergies",
  address: "Trivandrum",
};

const EMERGENCY_OUTPUT = {
  OPEN_PALM: "I NEED HELP",
  FIST: "CALL AMBULANCE",
  POINT_UP: "I AM IN DANGER",
  PEACE: "NEED POLICE",
  THUMB_UP: "I AM OK / SAFE",
  OK_SIGN: "I NEED WATER",
};

const NORMAL_OUTPUT = {
  OPEN_PALM: "HELLO",
  FIST: "YES",
  POINT_UP: "ONE / ATTENTION",
  PEACE: "TWO / V SIGN",
  THUMB_UP: "GOOD / OK",
  OK_SIGN: "OK",
};

// ---------- CANVAS + VIDEO ----------
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const errBox = document.getElementById("err");

function resizeCanvas() {
  canvas.width = Math.floor(window.innerWidth * devicePixelRatio);
  canvas.height = Math.floor(window.innerHeight * devicePixelRatio);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function showError(msg) {
  errBox.style.display = "block";
  errBox.textContent = msg;
  console.error(msg);
}

function showStatus(msg) {
  // show status in err box but not red
  errBox.style.display = "block";
  errBox.style.background = "rgba(0,0,0,0.55)";
  errBox.style.color = "#fff";
  errBox.textContent = msg;
  console.log(msg);
}

function clearStatus() {
  errBox.style.display = "none";
  errBox.textContent = "";
}

const video = document.createElement("video");
video.autoplay = true;
video.playsInline = true;
video.muted = true;

// ---------- TEXT HELPERS ----------
function putTextShadow(text, x, y, sizePx, color, weight = 800) {
  ctx.font = `${weight} ${sizePx}px Arial`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(0,0,0,0.85)";
  ctx.fillText(text, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function fitTextSize(text, maxWidth, startPx, minPx, weight = 900) {
  let size = startPx;
  while (size > minPx) {
    ctx.font = `${weight} ${size}px Arial`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function drawTopBanner(w, h, text, isEmergency) {
  const barH = Math.round(h * 0.09);
  ctx.fillStyle = isEmergency ? "rgb(255,0,0)" : "rgb(0,150,0)";
  ctx.fillRect(0, 0, w, barH);

  const pad = Math.round(w * 0.02);
  const maxW = w - 2 * pad;
  const startPx = Math.round(barH * 0.55);
  const size = fitTextSize(text, maxW, startPx, 16, 900);

  const y = Math.round(barH * 0.68);
  putTextShadow(text, pad, y, size, "white", 900);
}

function drawBottomBanner(w, h, leftText, rightText) {
  const barH = Math.round(h * 0.08);
  const y1 = h - barH;
  ctx.fillStyle = "black";
  ctx.fillRect(0, y1, w, barH);

  const pad = Math.round(w * 0.02);
  const startPx = Math.round(barH * 0.46);
  const minPx = 14;

  let size = startPx;
  while (size > minPx) {
    ctx.font = `800 ${size}px Arial`;
    const lw = ctx.measureText(leftText).width;
    const rw = rightText ? ctx.measureText(rightText).width : 0;
    if (lw + rw + pad * 3 <= w) break;
    size -= 2;
  }

  const y = y1 + Math.round(barH * 0.65);
  putTextShadow(leftText, pad, y, size, "white", 800);

  if (rightText) {
    ctx.font = `800 ${size}px Arial`;
    const rw = ctx.measureText(rightText).width;
    putTextShadow(rightText, w - rw - pad, y, size, "white", 800);
  }
}

function drawEmergencyInfoPanel(w, h) {
  const x = Math.round(w * 0.02);
  const y = Math.round(h * 0.12);
  const pw = Math.round(w * 0.28);
  const ph = Math.round(h * 0.16);

  ctx.fillStyle = "black";
  ctx.fillRect(x, y, pw, ph);
  ctx.strokeStyle = "red";
  ctx.lineWidth = Math.max(2, Math.round(h * 0.003));
  ctx.strokeRect(x, y, pw, ph);

  const pad = Math.round(w * 0.01);
  const title = "EMERGENCY INFO";
  const titleSize = fitTextSize(title, pw - pad * 2, Math.round(ph * 0.22), 14, 900);
  putTextShadow(title, x + pad, y + Math.round(ph * 0.24), titleSize, "rgb(255,255,0)", 900);

  const lines = [
    `Name: ${USER_EMERGENCY_PROFILE.name}`,
    `Emergency: ${USER_EMERGENCY_PROFILE.phone}`,
    `Allergies: ${USER_EMERGENCY_PROFILE.allergies}`,
    `Address: ${USER_EMERGENCY_PROFILE.address}`,
  ];

  const lineSize = Math.max(12, Math.min(18, Math.round(ph * 0.14)));
  let yy = y + Math.round(ph * 0.50);
  const step = Math.round(ph * 0.18);

  for (let line of lines) {
    const maxChars = 34;
    if (line.length > maxChars) line = line.slice(0, maxChars - 3) + "...";
    putTextShadow(line, x + pad, yy, lineSize, "white", 800);
    yy += step;
  }
}

// ---------- GESTURE ----------
function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function fingerIsUp(lm, tipIdx, pipIdx) {
  return lm[tipIdx].y < lm[pipIdx].y;
}

function classifyGesture(lm) {
  const indexUp  = fingerIsUp(lm, 8, 6);
  const middleUp = fingerIsUp(lm, 12, 10);
  const ringUp   = fingerIsUp(lm, 16, 14);
  const pinkyUp  = fingerIsUp(lm, 20, 18);

  const thumbTip = lm[4], thumbIp = lm[3], thumbMcp = lm[2];
  const thumbExt = Math.abs(thumbTip.x - thumbMcp.x) > 0.10 && Math.abs(thumbTip.x - thumbIp.x) > 0.06;

  const pinch = dist2(lm[4], lm[8]);
  if (pinch < 0.05) return "OK_SIGN";

  if (indexUp && middleUp && !ringUp && !pinkyUp) return "PEACE";
  if (indexUp && !middleUp && !ringUp && !pinkyUp) return "POINT_UP";
  if (thumbExt && !indexUp && !middleUp && !ringUp && !pinkyUp) return "THUMB_UP";

  const upCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;
  if (upCount >= 3) return "OPEN_PALM";
  if (!indexUp && !middleUp && !ringUp && !pinkyUp && !thumbExt) return "FIST";

  return "UNKNOWN";
}

let stableGesture = "NONE";
let stableCount = 0;
const STABLE_FRAMES = 2;

function stabilizeGesture(raw) {
  if (raw === stableGesture) stableCount = Math.min(STABLE_FRAMES, stableCount + 1);
  else { stableGesture = raw; stableCount = 1; }
  return stableCount >= STABLE_FRAMES ? stableGesture : "NONE";
}

// ---------- MAIN ----------
let handLandmarker = null;
let drawingUtils = null;

async function init() {
  try {
    showStatus("Requesting camera permission...");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
    showStatus("Camera OK. Loading MediaPipe model...");
  } catch (e) {
    showError("Camera permission blocked. Allow camera and refresh.\n" + e);
    return;
  }

  try {
    const fileset = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );

    handLandmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numHands: 1
    });

    drawingUtils = new DrawingUtils(ctx);
    clearStatus();
  } catch (e) {
    showError("Failed to load MediaPipe model.\n" + e);
    return;
  }

  requestAnimationFrame(loop);
}

let lastT = performance.now();
let fps = 0;

function loop(t) {
  if (!RUNNING) return;

  const dt = t - lastT;
  lastT = t;
  fps = dt > 0 ? (1000 / dt) : fps;

  const cw = canvas.width;
  const ch = canvas.height;

  // If video has not initialized dimensions yet, show loading
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) {
    ctx.clearRect(0,0,cw,ch);
    putTextShadow("Loading camera...", 30, 80, 36, "white", 900);
    requestAnimationFrame(loop);
    return;
  }

  // Cover
  const scale = Math.max(cw / vw, ch / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;

  // Draw mirrored video
  ctx.save();
  ctx.clearRect(0, 0, cw, ch);
  ctx.translate(cw, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, dx, dy, dw, dh);
  ctx.restore();

  let gesture = "NONE";
  let phrase = "SHOW A HAND GESTURE";

  try {
    const now = performance.now();
    const results = handLandmarker.detectForVideo(video, now);

    if (results.landmarks && results.landmarks.length > 0) {
      const lm = results.landmarks[0];
      const raw = classifyGesture(lm);
      gesture = stabilizeGesture(raw);

      const dict = MODE === "EMERGENCY" ? EMERGENCY_OUTPUT : NORMAL_OUTPUT;
      phrase = dict[gesture] || "TRY: OPEN / FIST / POINT / PEACE / THUMB / OK";

      // Mirror landmarks to match mirrored video
      const mirrored = lm.map(p => ({ x: 1 - p.x, y: p.y, z: p.z }));
      drawingUtils.drawConnectors(mirrored, HandLandmarker.HAND_CONNECTIONS, { lineWidth: 3 });
      drawingUtils.drawLandmarks(mirrored, { radius: 4 });
    }
  } catch (e) {
    showError("Detection loop crashed:\n" + e);
    return;
  }

  // UI
  const isEmergency = MODE === "EMERGENCY";
  drawTopBanner(cw, ch, `${MODE} MODE | E=Emergency  N=Normal  Q=Quit  F=Fullscreen`, isEmergency);
  if (isEmergency) drawEmergencyInfoPanel(cw, ch);

  drawBottomBanner(
    cw,
    ch,
    `Gesture: ${gesture} | Output: ${phrase}`,
    `FPS: ${fps.toFixed(1)}`
  );

  requestAnimationFrame(loop);
}

// KEYS
document.addEventListener("keydown", async (e) => {
  const k = e.key.toLowerCase();
  if (k === "e") MODE = "EMERGENCY";
  if (k === "n") MODE = "NORMAL";
  if (k === "q") {
    RUNNING = false;
    const s = video.srcObject;
    if (s) s.getTracks().forEach(tr => tr.stop());
  }
  if (k === "f") {
    const el = document.documentElement;
    if (!document.fullscreenElement) await el.requestFullscreen();
    else await document.exitFullscreen();
  }
});

// Catch any silent JS errors
window.addEventListener("error", (e) => showError("JS Error: " + e.message));
window.addEventListener("unhandledrejection", (e) => showError("Promise Error: " + e.reason));

init();
