"use client";
import { useEffect, useId, useRef, useState } from "react";
import { GOAL_LEFT, GOAL_LINE, GOAL_RIGHT, SPOT_Y, type GoalieState, aim, ballAt, initialGoalie, resultAt, start, step } from "../lib/goalie";

const BEST_KEY = "cpfc-goalie-best";
const BLUE = "#0055a5", RED = "#ee2e24", GOLD = "#ffda69";
const BALL_RADIUS = 12;
const BALL_FAR_RADIUS = 7;

// The game does not animate until the player starts it.
export function GoalieGame() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const instructions = useId();
  const [score, setScore] = useState("");

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const panels = soccerBallPanels();
    let state: GoalieState = initialGoalie();
    try { state = { ...state, best: Number(localStorage.getItem(BEST_KEY)) || 0 }; } catch { /* storage blocked */ }
    let frame = 0, last = 0, width = 0, height = 0;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ziggy = new Image();
    ziggy.src = "/ziggy.png";
    ziggy.onload = () => resize();
    const spriteHeight = () => Math.min(64, height * 0.34);
    const spriteWidth = () => spriteHeight() * (ziggy.naturalWidth ? ziggy.naturalWidth / ziggy.naturalHeight : 160 / 228);

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = el.clientWidth; height = el.clientHeight;
      el.width = Math.round(width * ratio); el.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      // Save zone = half of Ziggy's drawn width plus the ball's radius at the goal line.
      if (width) state = { ...state, reach: (spriteWidth() / 2 + BALL_RADIUS) / width };
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);

    const toPitch = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
    const onMove = (e: PointerEvent) => { state = aim(state, toPitch(e)); };
    const begin = () => {
      if (state.phase === "idle") {
        state = start(state);
        setScore("Game started.");
        loop();
      }
    };
    const onDown = (e: PointerEvent) => {
      el.focus({ preventScroll: true });
      state = aim(state, toPitch(e));
      begin();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        begin();
      } else if (state.phase === "playing" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        state = aim(state, state.targetX + (e.key === "ArrowLeft" ? -0.12 : 0.12));
      }
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("keydown", onKeyDown);

    function loop() {
      cancelAnimationFrame(frame);
      last = performance.now();
      const tick = (now: number) => {
        // Clamp so a backgrounded tab doesn't resolve a shot in one giant step on return.
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const result = step(state, dt);
        state = result.state;
        if (result.outcome) {
          const call = result.outcome === "save" ? (state.streak > 1 ? `Save! ${state.streak} in a row.` : "Save!") : "Goal.";
          setScore(`${call} Saves: ${state.saves}. Goals: ${state.goals}.`);
          if (state.best > 0) try { localStorage.setItem(BEST_KEY, String(state.best)); } catch { /* storage blocked */ }
        }
        draw();
        if (state.phase === "playing") frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    const onVisibility = () => { if (document.hidden) cancelAnimationFrame(frame); else if (state.phase === "playing") loop(); };
    document.addEventListener("visibilitychange", onVisibility);

    function draw() {
      if (!ctx || !width || !height) return;
      const px = (x: number) => x * width, py = (y: number) => y * height;
      const result = resultAt(state);
      const animate = !motion.matches;
      ctx.clearRect(0, 0, width, height);
      // Pitch stripes and a penalty spot.
      for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? "#eaf4ec" : "#e1efe4"; ctx.fillRect(0, (i * height) / 6, width, height / 6 + 1); }
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(px(0.5), py(SPOT_Y), 3, 0, Math.PI * 2); ctx.fill();
      // Goal: net behind the line, then posts and crossbar in club colours.
      const left = px(GOAL_LEFT), right = px(GOAL_RIGHT), line = py(GOAL_LINE), back = height - 2;
      const shake = animate && result?.outcome === "goal" ? Math.sin(result.progress * 45) * (1 - result.progress) * 2 : 0;
      ctx.strokeStyle = "#c9d3dc"; ctx.lineWidth = 1;
      for (let x = left; x <= right; x += 12) { ctx.beginPath(); ctx.moveTo(x + shake, line); ctx.lineTo(x + shake, back); ctx.stroke(); }
      for (let y = line; y <= back; y += 8) { ctx.beginPath(); ctx.moveTo(left, y + shake / 2); ctx.lineTo(right, y + shake / 2); ctx.stroke(); }
      ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.strokeStyle = RED; ctx.beginPath(); ctx.moveTo(left, back); ctx.lineTo(left, line); ctx.stroke();
      ctx.strokeStyle = BLUE; ctx.beginPath(); ctx.moveTo(right, back); ctx.lineTo(right, line); ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(left, line); ctx.lineTo(right, line); ctx.stroke();
      // Ziggy on the line, leaning towards the dive.
      const size = spriteHeight();
      const lean = Math.max(-0.35, Math.min(0.35, (state.targetX - state.keeperX) * 4));
      if (ziggy.complete && ziggy.naturalWidth) {
        const w = (size * ziggy.naturalWidth) / ziggy.naturalHeight;
        ctx.save(); ctx.translate(px(state.keeperX), line + 2); ctx.rotate(lean);
        ctx.drawImage(ziggy, -w / 2, -size, w, size);
        ctx.restore();
      }
      if (result?.outcome === "save") {
        if (animate && result.progress < 0.55) drawSaveImpact(ctx, px(result.impactX), line, result.progress / 0.55);
        ctx.save();
        ctx.globalAlpha = Math.min(1, (1 - result.progress) * 3);
        drawBall(ctx, panels, px(result.x), py(result.y), result.depth);
        ctx.restore();
      } else if (state.shot) {
        const ball = ballAt(state.shot);
        drawBall(ctx, panels, px(ball.x), py(ball.y), ball.depth);
      }
      // Scoreboard and prompts.
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.font = "700 13px system-ui, -apple-system, sans-serif"; ctx.fillStyle = BLUE;
      if (state.phase === "playing") {
        ctx.fillText(`Saves ${state.saves}  ·  Goals ${state.goals}`, 12, 10);
        ctx.textAlign = "right"; ctx.fillStyle = "#454545";
        ctx.fillText(`Best streak ${state.best}`, width - 12, 10);
      }
      if (state.phase === "idle") banner("Tap or click to play in goal", "Move to keep Ziggy between the ball and the net");
      else if (result?.outcome === "save") {
        const label = state.streak > 1 ? `${state.streak} SAVES IN A ROW!` : "BIG SAVE!";
        const scale = animate ? 1 + 0.22 * Math.max(0, 1 - result.progress * 5) : 1;
        drawSaveBadge(ctx, width / 2, height * 0.28, label, scale);
      } else if (result?.outcome === "goal") banner("Goal…", "", RED);
    }

    function banner(title: string, sub: string, color = BLUE) {
      if (!ctx) return;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "800 18px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = color;
      ctx.fillText(title, width / 2, height * 0.42);
      if (sub) { ctx.font = "600 12px system-ui, -apple-system, sans-serif"; ctx.fillStyle = "#454545"; ctx.fillText(sub, width / 2, height * 0.42 + 22); }
    }

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      ziggy.onload = null;
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <>
    <canvas ref={canvas} className="goalie-game" tabIndex={0} role="application" aria-label="Play in goal with Ziggy" aria-describedby={instructions} />
    <p className="hint" id={instructions}>Tap or press Enter to start. Move the pointer or use the left and right arrow keys to make a save.</p>
    <p className="sr-only" aria-live="polite">{score}</p>
  </>;
}

function drawSaveImpact(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number) {
  const radius = BALL_RADIUS + progress * 26;
  ctx.save();
  ctx.globalAlpha = 1 - progress;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, radius, Math.PI, 2 * Math.PI);
  for (let ray = 0; ray < 5; ray++) {
    const angle = Math.PI * (1.1 + 0.2 * ray);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    ctx.moveTo(x + dx * (radius + 4), y + dy * (radius + 4));
    ctx.lineTo(x + dx * (radius + 12), y + dy * (radius + 12));
  }
  ctx.stroke();
  ctx.restore();
}

function drawSaveBadge(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = "900 17px system-ui, -apple-system, sans-serif";
  const half = ctx.measureText(label).width / 2 + 15;
  ctx.fillStyle = BLUE;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-half, -16, 2 * half, 32, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 1);
  ctx.restore();
}

function soccerBallPanels() {
  const panels = new Path2D("M0 -.38 L.36 -.12 .22 .31 -.22 .31 -.36 -.12 Z");
  const rim = new Path2D("M-.26 -1.1 H.26 L.28 -.82 0 -.62 -.28 -.82 Z");
  const rotation = new DOMMatrix();
  for (let i = 0; i < 5; i++) {
    panels.addPath(rim, rotation);
    rotation.rotateSelf(72);
  }
  return panels;
}

function drawBall(ctx: CanvasRenderingContext2D, panels: Path2D, x: number, y: number, depth: number) {
  const r = BALL_FAR_RADIUS + depth * (BALL_RADIUS - BALL_FAR_RADIUS);
  ctx.save();
  ctx.fillStyle = "#0002"; ctx.beginPath(); ctx.ellipse(x, y + r * 0.9, r * 0.9, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.strokeStyle = "#111";
  ctx.lineWidth = 1 / r;
  ctx.stroke();
  ctx.clip();
  ctx.fillStyle = "#111";
  ctx.fill(panels);
  ctx.restore();
}
