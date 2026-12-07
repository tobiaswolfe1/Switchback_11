"use strict";

const canvas = document.querySelector("#track");
const ctx = canvas.getContext("2d");
const ui = Object.fromEntries(
  [...document.querySelectorAll("[id]")].map(element => [element.id, element])
);
const colors = {
  paper: "#f1f0e8",
  acid: "#defb76",
  pink: "#ff789d",
  amber: "#ffd275",
  asphalt: "#1d2425",
  rail: "#444d47"
};
const width = 820;
const height = 480;
const lanes = 5;
const laneWidth = 108;
const trackLeft = (width - lanes * laneWidth) / 2;
const shipY = 395;
const duration = 45;
const twoPi = Math.PI * 2;
const keys = new Set();
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const levelBars = [...ui["level-bars"].children];
const shieldBars = [...ui.shields.children];

function load(key, fallback) {
  try {
    const value = localStorage.getItem("switchback11." + key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem("switchback11." + key, JSON.stringify(value));
  } catch {
    // The game also runs in embeds that block local storage.
  }
}

let muted = load("muted", false) === true;
let motionOverride = load("reduced", null);
let reduced = motionOverride ?? motionPreference.matches;
let best = Math.max(0, Math.floor(Number(load("best", 0)) || 0));
let screen = "title";
let run = newRun();
let lastFrame = 0;
let audio;
let master;

function laneX(lane) {
  return trackLeft + laneWidth * (lane + 0.5);
}

function newRun() {
  return {
    lane: 2, x: laneX(2), yaw: 0, heldDirection: 0, repeatIn: 0,
    time: 0, distance: 0, gas: 1, heat: 0, lockout: 0,
    shields: 3, score: 0, smashes: 0, cells: 0,
    invulnerable: 0, shake: 0, nextRow: 0, rows: 0, nextBeat: 0,
    beat: 0, objects: [], sparks: [], labels: []
  };
}

function level() {
  return Math.floor(run.gas);
}

function unlockAudio() {
  if (muted) return;
  if (!audio) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      audio = new Audio();
      master = audio.createGain();
      master.gain.value = 0.34;
      master.connect(audio.destination);
    } catch {
      audio = undefined;
      return;
    }
  }
  if (audio.state === "suspended") audio.resume().catch(() => {});
}

function tone(from, to, length, type, volume, delay = 0) {
  if (muted || audio?.state !== "running") return;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(envelope);
  envelope.connect(master);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
  };
  oscillator.start(start);
  oscillator.stop(start + length + 0.01);
}

function chord(notes, type = "triangle") {
  notes.forEach((note, i) => tone(note, note, 0.19, type, 0.16, i * 0.07));
}

function pumpAudio(drive) {
  if (run.time < run.nextBeat) return;
  const downbeat = run.beat % 4 === 0;
  tone(downbeat ? 115 : 79, 39, 0.13, "sine", downbeat ? 0.38 : 0.19);
  if (drive > 4) tone(drive === 11 ? 440 : 165, 85, 0.07, "triangle", 0.07, 0.095);
  if (drive === 11) tone(82, 55, 0.2, "sawtooth", 0.08);
  run.beat++;
  run.nextBeat = run.time + 60 / (82 + drive * 7);
}

function syncSettings() {
  ui.sound.textContent = muted ? "Sound off" : "Sound on";
  ui.sound.setAttribute("aria-label", "Mute sound");
  ui.sound.setAttribute("aria-pressed", String(muted));
  ui.motion.textContent = reduced ? "FX reduced" : "FX full";
  ui.motion.setAttribute("aria-label", "Reduce effects");
  ui.motion.setAttribute("aria-pressed", String(reduced));
  if (master) master.gain.value = muted ? 0 : 0.34;
  if (reduced) {
    run.shake = 0;
    run.sparks.length = 0;
  }
}

function formatScore(score) {
  return String(Math.floor(score)).padStart(5, "0");
}

function showText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function updateHUD() {
  const drive = level();
  const heat = Math.floor(run.heat);
  const shownBest = Math.max(best, Math.floor(run.score));
  showText(ui.level, String(drive).padStart(2, "0"));
  showText(ui["drive-mode"], run.lockout > 0 ? "COOLING" : drive === 11 ? "OVERDRIVE" : "CRUISE");
  ui.level.closest(".drive").classList.toggle("overdrive", drive === 11);
  levelBars.forEach((bar, index) => bar.classList.toggle("lit", index < drive));
  ui.heat.value = heat;
  showText(ui["heat-text"], heat + "%");
  if (run.lockout > 0) {
    showText(ui["drive-hint"], "Thermal trip. Release Space to cool.");
  } else if (heat >= 72) {
    showText(ui["drive-hint"], "Hot! Release Space or lose a shield.");
  } else {
    showText(ui["drive-hint"], "Hold Space to hit 11. Release to cool.");
  }
  showText(ui.score, formatScore(run.score));
  showText(ui.best, formatScore(shownBest));
  showText(ui.time, Math.max(0, duration - run.time).toFixed(1) + "s");
  shieldBars.forEach((bar, index) => bar.classList.toggle("lit", index < run.shields));
  ui.shields.setAttribute("aria-label", run.shields + (run.shields === 1 ? " shield" : " shields"));
}

function showScreen(next) {
  screen = next;
  ui["title-screen"].hidden = next !== "title";
  ui["message-screen"].hidden = next === "title" || next === "playing";
  ui.pause.disabled = next !== "playing" && next !== "paused";
  ui.pause.textContent = next === "paused" ? "Resume" : "Pause";
  ui.status.textContent = {
    title: "STANDBY", playing: "LIVE", paused: "PAUSED", won: "COMPLETE", lost: "OFFLINE"
  }[next];
  if (next === "playing") canvas.focus({ preventScroll: true });
  if (next === "paused") {
    ui["message-tag"].textContent = "RUN ON HOLD";
    ui["message-title"].textContent = "PAUSED";
    ui["message-body"].textContent = "Resume when you’re ready.";
    ui["result-numbers"].hidden = true;
    ui.again.firstChild.textContent = "RESUME ";
  }
  if (!ui["message-screen"].hidden) ui.again.focus({ preventScroll: true });
}

function startRun() {
  unlockAudio();
  keys.clear();
  run = newRun();
  showScreen("playing");
  updateHUD();
  chord([220, 294, 392]);
}

function togglePause() {
  if (screen !== "playing" && screen !== "paused") return;
  unlockAudio();
  keys.clear();
  run.heldDirection = 0;
  showScreen(screen === "playing" ? "paused" : "playing");
}

function finish(won) {
  keys.clear();
  const previousBest = best;
  if (won) run.score += 500 + run.shields * 125;
  best = Math.max(best, Math.floor(run.score));
  save("best", best);
  ui["message-tag"].textContent = best > previousBest ? "NEW PERSONAL BEST" : "RUN COMPLETE";
  ui["message-title"].textContent = won ? "RELAY CLEAR" : "DRIVE DOWN";
  const time = run.time.toFixed(1) + "s";
  ui["message-body"].textContent = time + " on track · " + run.cells + " cells · " + run.smashes + " blocks smashed";
  ui["result-numbers"].hidden = false;
  ui["final-score"].textContent = formatScore(run.score);
  ui["final-best"].textContent = formatScore(best);
  ui.again.firstChild.textContent = "RUN AGAIN ";
  showScreen(won ? "won" : "lost");
  updateHUD();
  chord(won ? [262, 330, 392, 523] : [220, 165, 98]);
}

function spawnRow() {
  const row = run.rows++;
  const options = Array.from({ length: lanes }, (_, lane) => lane);
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  function spawn(lane, kind) {
    run.objects.push({ x: laneX(lane), y: -26, kind });
  }
  if (row === 0) {
    spawn(2, "cell");
    return;
  }
  if (row === 1) {
    spawn(2, "block");
    spawn(3, "cell");
    return;
  }
  const [cell, block, barrier, extra] = options;
  spawn(cell, "cell");
  spawn(block, "block");
  if (row % 3 !== 0 || run.time > 18) spawn(barrier, "barrier");
  if (row % 4 === 0 || (run.time > 24 && row % 2 === 0)) spawn(extra, "block");
}

function burst(x, y, color, label, count) {
  run.labels.push({ x, y: y - 15, color, label, age: 0 });
  if (reduced) return;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * twoPi;
    const speed = 45 + Math.random() * 240;
    run.sparks.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      age: 0, life: 0.2 + Math.random() * 0.35, color
    });
  }
}

function damage(thermal = false) {
  if (thermal || run.invulnerable <= 0) {
    run.shields--;
    run.invulnerable = 0.95;
    if (!reduced) run.shake = 0.24;
    burst(run.x, shipY, colors.amber, thermal ? "THERMAL TRIP" : "SHIELD LOST", 24);
    tone(110, 34, 0.29, "sawtooth", 0.23);
    tone(65, 38, 0.22, "triangle", 0.38);
  }
}

function spacing() {
  return 185 + run.gas * 4 - Math.min(38, run.time * 0.84);
}

function steer(direction) {
  const nextLane = Math.max(0, Math.min(lanes - 1, run.lane + direction));
  if (nextLane === run.lane) return;
  run.lane = nextLane;
  tone(330, 180, 0.045, "sine", 0.08);
}

function update(dt) {
  run.time = Math.min(duration, run.time + dt);
  if (run.lockout > 0 && !keys.has("Space")) run.lockout = Math.max(0, run.lockout - dt);
  const cranking = keys.has("Space") && run.lockout === 0;
  const previousDrive = level();
  run.gas = cranking ? Math.min(11, run.gas + dt * 4.6) : Math.max(1, run.gas - dt * 9.5);
  let drive = level();
  run.heat = drive === 11 ? Math.min(100, run.heat + dt * 22) : Math.max(0, run.heat - dt * 32);
  if (drive === 11 && previousDrive < 11) chord([294, 392, 587], "square");
  if (run.heat === 100) {
    damage(true);
    run.gas = 1;
    run.lockout = 0.75;
    drive = 1;
  }

  const direction = Number(keys.has("ArrowRight") || keys.has("KeyD")) -
    Number(keys.has("ArrowLeft") || keys.has("KeyA"));
  if (direction !== run.heldDirection) {
    run.heldDirection = direction;
    run.repeatIn = 0.23;
    if (direction) steer(direction);
  } else if (direction) {
    run.repeatIn -= dt;
    if (run.repeatIn <= 0) {
      run.repeatIn += 0.145;
      steer(direction);
    }
  }
  const offset = laneX(run.lane) - run.x;
  run.x += offset * (1 - Math.exp(-dt * 20));
  const targetYaw = Math.max(-0.3, Math.min(0.3, offset * 0.0028));
  run.yaw += (targetYaw - run.yaw) * (1 - Math.exp(-dt * 15));
  run.invulnerable = Math.max(0, run.invulnerable - dt);
  run.shake = Math.max(0, run.shake - dt);

  const speed = 142 + run.gas * 22 + run.time * 1.4;
  if (run.distance >= run.nextRow) {
    spawnRow();
    run.nextRow += run.rows === 1 ? 365 : spacing();
  }
  run.distance += speed * dt;
  run.score += dt * (5 + drive * 1.7);
  for (const object of run.objects) {
    object.y += speed * dt;
    const reach = object.kind === "cell" ? (drive === 11 ? 43 : 29) : 36;
    if (Math.abs(object.y - shipY) > 24 || Math.abs(object.x - run.x) > reach) continue;
    if (object.kind === "cell") {
      const points = 25 + drive * 5;
      run.score += points;
      run.cells++;
      burst(object.x, shipY, colors.acid, "+" + points, 12);
      tone(520 + drive * 25, 800 + drive * 30, 0.14, "triangle", 0.24);
    } else if (object.kind === "block" && drive === 11) {
      run.score += 175;
      run.smashes++;
      burst(object.x, shipY, colors.pink, "+175 SMASH", 32);
      if (!reduced) run.shake = Math.max(run.shake, 0.11);
      tone(190, 50, 0.18, "sawtooth", 0.19);
      tone(410, 185, 0.09, "square", 0.12);
    } else {
      damage();
    }
    object.spent = true;
  }
  run.objects = run.objects.filter(object => !object.spent && object.y < height + 50);
  for (const spark of run.sparks) {
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.vy += dt * 180;
    spark.age += dt;
  }
  run.sparks = run.sparks.filter(spark => spark.age < spark.life);
  run.labels.forEach(label => { label.age += dt; });
  run.labels = run.labels.filter(label => label.age < 0.68);
  if (run.shields <= 0) finish(false);
  else if (run.time >= duration) finish(true);
  else pumpAudio(drive);
}

function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function polygon(points, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawTrack() {
  const roadWidth = laneWidth * lanes;
  const overdrive = level() === 11;
  const offset = run.distance % 64;
  rect(0, 0, width, height, "#151a1b");
  rect(trackLeft, 0, roadWidth, height, colors.asphalt);
  rect(trackLeft + run.lane * laneWidth, 0, laneWidth, height, overdrive ? "#2d242b" : "#252d2b");
  for (let lane = 0; lane <= lanes; lane++) {
    const x = trackLeft + lane * laneWidth;
    const edge = lane === 0 || lane === lanes;
    if (edge) rect(x - 2, 0, 4, height, overdrive ? "#925063" : colors.rail);
    for (let y = offset - 64; y < height; y += 64) {
      if (edge) rect(x - 3, y, 6, 14, overdrive ? colors.pink : colors.acid);
      else rect(x - 1, y, 2, 23, "#48554c");
    }
  }
  for (let y = offset - 64; y < height; y += 64) {
    rect(trackLeft - 17, y, 7, 2, colors.rail);
    rect(width - trackLeft + 10, y, 7, 2, colors.rail);
  }
  rect(trackLeft, shipY + 28, roadWidth, 1, "#515c4a");
  for (let lane = 0; lane < lanes; lane++) rect(laneX(lane) - 10, shipY + 28, 20, 2, "#788768");

  if (overdrive && !reduced) {
    for (let n = 0; n < 22; n++) {
      const x = (n * 163 + 29) % width;
      const y = (n * 131 + run.distance * (0.75 + n % 3 * 0.25)) % height;
      const color = x < trackLeft || x > width - trackLeft ? "#723d50" : "#513540";
      rect(x, y, 2, 13 + n % 4 * 7, color);
    }
  }
}

function drawObject(kind, x, y) {
  ctx.save();
  ctx.translate(x, y);
  if (kind === "cell") {
    polygon([[0, -15], [16, 0], [0, 15], [-16, 0]], "#36442b", colors.acid, 2);
    polygon([[0, -8], [8, 0], [0, 8], [-8, 0]], colors.acid);
  } else if (kind === "block") {
    polygon([[-31, -10], [-23, -18], [26, -18], [31, -12], [31, 11], [23, 18], [-25, 18], [-31, 12]], "#5b2d40", colors.pink, 2);
    polygon([[-14, -6], [-7, -1], [-15, 7], [-2, 3], [3, 10], [12, 1], [21, 3], [11, -5], [4, 0], [-1, -8], [-8, -5]], colors.pink);
  } else {
    polygon([[-38, -15], [38, -15], [38, 15], [-38, 15]], "#413520", colors.amber, 2);
    for (let n = -26; n <= 28; n += 18) {
      polygon([[n - 10, 11], [n + 1, -11], [n + 9, -11], [n - 2, 11]], colors.amber);
    }
  }
  ctx.restore();
}

function drawShip(x, y, rotation, scale, overdrive, engine) {
  const shell = overdrive ? colors.pink : colors.acid;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  polygon([[-23, 18], [0, -30], [23, 18], [15, 28], [-15, 28]], "#121618");
  if (engine) {
    const tail = reduced ? 27 : 30 + Math.sin(run.distance * 0.09) * 6;
    polygon([[-10, 16], [0, tail + (overdrive ? 23 : 7)], [10, 16]], overdrive ? "#b74568" : "#7d9b3e");
    polygon([[-5, 16], [0, tail], [5, 16]], colors.paper);
  }
  polygon([[0, -28], [8, -13], [24, 10], [20, 18], [10, 15], [0, 20], [-10, 15], [-20, 18], [-24, 10], [-8, -13]], "#293321", shell, 2);
  polygon([[0, -23], [10, 7], [0, 16], [-10, 7]], shell);
  polygon([[0, -13], [5, 4], [0, 8], [-5, 4]], "#18221e");
  rect(-19, 10, 5, 2, colors.paper);
  rect(14, 10, 5, 2, colors.paper);
  ctx.restore();
}

function drawTitle() {
  rect(0, 0, width, height, "#151a1b");
  ctx.save();
  ctx.translate(585, 230);
  ctx.rotate(0.43);
  const backdrop = ctx.createLinearGradient(-153, -290, 150, 290);
  backdrop.addColorStop(0, "#343c32");
  backdrop.addColorStop(1, "#1b2221");
  rect(-148, -320, 301, 640, backdrop);
  for (let lane = -2; lane <= 2; lane++) {
    const x = lane * 74;
    for (let y = -325; y < 330; y += 43) {
      rect(x, y, 2, 21, lane % 2 ? "#626c51" : "#384438");
    }
  }
  rect(-154, -330, 4, 660, colors.acid);
  rect(157, -330, 4, 660, "#707d57");
  for (let i = 0; i < 8; i++) {
    const x = -187 - i % 2 * 10;
    polygon([[x, i * 61 - 205], [x + 20, i * 61 - 205], [x + 5, i * 61 - 189], [x - 15, i * 61 - 189]], "#455035");
  }
  drawObject("block", 82, -150);
  drawObject("barrier", -78, 135);
  drawObject("cell", -59, -67);
  drawObject("block", 83, 195);
  polygon([[-20, 4], [8, 222], [32, 244], [22, 2]], "#657b37");
  polygon([[-7, 13], [8, 196], [19, 220], [10, 14]], colors.acid);
  drawShip(0, 5, 0, 2.7, false, false);
  ctx.restore();
}

function render() {
  if (screen === "title") {
    drawTitle();
    return;
  }
  ctx.save();
  rect(0, 0, width, height, "#151a1b");
  if (run.shake > 0 && !reduced && screen === "playing") {
    const strength = run.shake * 22;
    ctx.translate(Math.sin(run.time * 168) * strength, Math.cos(run.time * 132) * strength);
  }
  drawTrack();
  for (const object of run.objects) drawObject(object.kind, object.x, object.y);
  if (run.invulnerable > 0) {
    ctx.strokeStyle = colors.amber;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(run.x, shipY, 33, 0, twoPi);
    ctx.stroke();
  }
  if (run.shields > 0) drawShip(run.x, shipY, reduced ? 0 : run.yaw, 1, level() === 11, true);
  for (const spark of run.sparks) {
    ctx.globalAlpha = 1 - spark.age / spark.life;
    rect(spark.x, spark.y, 4, 3, spark.color);
  }
  ctx.font = "bold 13px monospace";
  ctx.textAlign = "center";
  for (const label of run.labels) {
    ctx.globalAlpha = reduced ? 1 : Math.min(1, (0.68 - label.age) * 5);
    ctx.fillStyle = label.color;
    ctx.fillText(label.label, label.x, label.y - (reduced ? 0 : label.age * 45));
  }
  ctx.restore();
}

function frame(now) {
  if (screen === "playing") {
    // Clamp a delayed frame so a stall cannot move an object through the ship.
    update(Math.min(0.035, (now - lastFrame) / 1000));
    updateHUD();
  }
  lastFrame = now;
  if (screen === "playing" || screen === "won" || screen === "lost") render();
  requestAnimationFrame(frame);
}

ui.start.addEventListener("click", startRun);
ui.again.addEventListener("click", () => screen === "paused" ? togglePause() : startRun());
ui.pause.addEventListener("click", togglePause);
ui.sound.addEventListener("click", event => {
  muted = !muted;
  save("muted", muted);
  syncSettings();
  unlockAudio();
  if (screen === "playing" && event.detail > 0) canvas.focus({ preventScroll: true });
});
ui.motion.addEventListener("click", event => {
  reduced = !reduced;
  motionOverride = reduced;
  save("reduced", reduced);
  syncSettings();
  render();
  if (screen === "playing" && event.detail > 0) canvas.focus({ preventScroll: true });
});
motionPreference.addEventListener("change", event => {
  if (motionOverride !== null) return;
  reduced = event.matches;
  syncSettings();
  render();
});

const drivingKeys = new Set(["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Space"]);
window.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.code === "KeyP" || event.code === "Escape") {
    if (screen === "playing" || screen === "paused") {
      event.preventDefault();
      if (!event.repeat) togglePause();
    }
  } else if (screen === "playing" && drivingKeys.has(event.code)) {
    // A focused settings button still responds to its native Space shortcut.
    if (event.code === "Space" && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (!event.repeat) keys.add(event.code);
  }
});
window.addEventListener("keyup", event => keys.delete(event.code));
window.addEventListener("blur", () => {
  if (screen === "playing") togglePause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "playing") togglePause();
});

canvas.tabIndex = -1;
syncSettings();
updateHUD();
render();
requestAnimationFrame(frame);
