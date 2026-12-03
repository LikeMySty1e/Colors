"use client";

import { useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { createPortal } from "react-dom";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createSpeakerWall } from "./speaker-wall";

export type DeckProjection = {
  toLocal: (x: number, y: number) => { x: number; y: number };
  recordPoint: (clientX: number, clientY: number) => { x: number; y: number };
  faceVisible: boolean;
  hasTonearm: boolean;
};

export const tonearmCueDuration = 1650;
const overheadView = { pitch: 0, yaw: 0 };
const angledView = { pitch: -.68, yaw: -.43 };
const overheadSnapAngle = .075;
const viewStorageKey = "colors-studio:turntable-view";
const maxTilt = THREE.MathUtils.degToRad(58);
const maxYaw = THREE.MathUtils.degToRad(55);
const deckTop = -6;
const bodyDepth = 122;
const bodyTop = -16;
const recordThickness = 4;
const gripHeight = 5;
const controlShapes = [
  { selector: ".turntable-key", mount: ".turntable-start", top: 10, round: true },
  { selector: ".turntable-dial", mount: ".turntable-speed", top: 23, round: true },
  { selector: ".turntable-platter", top: 12, round: true },
  { selector: ".spotify-display", mount: ".spotify-deck-widget", top: 11, round: false },
  { selector: ".turntable-sort-scale input", top: 10, round: false },
  { selector: ".turntable-sort-animation input", top: 5, round: false },
  { selector: ".turntable-rivet", top: 3, round: true },
];

function limitView(pitch: number, yaw: number) {
  const clampedPitch = THREE.MathUtils.clamp(pitch, -maxTilt, 0);
  const clampedYaw = THREE.MathUtils.clamp(yaw, -maxYaw, maxYaw);
  const scale = Math.min(1, maxTilt / Math.max(maxTilt, Math.hypot(clampedPitch, clampedYaw)));
  return { pitch: clampedPitch * scale, yaw: clampedYaw * scale };
}

function readView() {
  try {
    const saved = JSON.parse(localStorage.getItem(viewStorageKey) ?? "null");
    if (Number.isFinite(saved?.pitch) && Number.isFinite(saved?.yaw)) {
      return limitView(saved.pitch, saved.yaw);
    }
  } catch {
    // Use the overhead view if browser storage is unavailable or invalid.
  }
  return overheadView;
}

function storeView(view: typeof overheadView) {
  try {
    localStorage.setItem(viewStorageKey, JSON.stringify(view));
  } catch {
    // Rotation remains available in memory.
  }
}

function isOverhead({ pitch, yaw }: typeof overheadView) {
  return pitch === 0 && yaw === 0;
}

function createDeckFinish() {
  const image = document.createElement("canvas");
  image.width = image.height = 256;
  const paint = image.getContext("2d")!;
  const surface = paint.createRadialGradient(128, 128, 0, 128, 128, 182);
  surface.addColorStop(0, "#23232a");
  surface.addColorStop(.66, "#18191d");
  surface.addColorStop(1, "#18191d");
  paint.fillStyle = surface;
  paint.fillRect(0, 0, 256, 256);
  const light = paint.createLinearGradient(0, 0, 256, 256);
  light.addColorStop(0, "#ffffff08");
  light.addColorStop(.38, "#ffffff00");
  light.addColorStop(.96, "#09090d30");
  paint.fillStyle = light;
  paint.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function deckPanelGeometry(width: number, height: number) {
  const x = width / 2 - 1.5;
  const y = height / 2 - 1.5;
  const r = Math.min(16, x, y);
  const outline = new THREE.Shape();
  outline.moveTo(-x + r, -y);
  outline.lineTo(x - r, -y);
  outline.quadraticCurveTo(x, -y, x, -y + r);
  outline.lineTo(x, y - r);
  outline.quadraticCurveTo(x, y, x - r, y);
  outline.lineTo(-x + r, y);
  outline.quadraticCurveTo(-x, y, -x, y - r);
  outline.lineTo(-x, -y + r);
  outline.quadraticCurveTo(-x, -y, -x + r, -y);
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: 9, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 3, curveSegments: 10 });
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width + .5, position.getY(i) / height + .5);
  return geometry;
}

export default function TurntableScene({ children, hidden, restored, locked, projection, playing, needleDown, colors, viewButtonMount }: {
  children: ReactNode;
  hidden: boolean;
  restored: boolean;
  locked: boolean;
  projection: MutableRefObject<DeckProjection | undefined>;
  playing: boolean;
  needleDown: boolean;
  colors: string[];
  viewButtonMount: HTMLDivElement | null;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const armCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<() => void>();
  const measureRef = useRef<() => void>();
  const refreshWallRef = useRef<() => void>();
  const moveArmRef = useRef<() => void>();
  const needle = useRef(needleDown);
  const armProgress = useRef(0);
  const wall = useRef({ playing, hidden, colors });
  const recordSeated = useRef(!locked);
  const angles = useRef(overheadView);
  const viewFrame = useRef(0);
  const gesture = useRef<{ id: number; x: number; y: number }>();
  const [sceneStatus, setSceneStatus] = useState<"loading" | "3d" | "fallback">("loading");
  const available = sceneStatus === "3d";
  const [overhead, setOverhead] = useState(true);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    const view = readView();
    angles.current = view;
    setOverhead(isOverhead(view));

    function saveActiveGesture() {
      if (gesture.current) storeView(angles.current);
    }
    window.addEventListener("pagehide", saveActiveGesture);
    return () => {
      window.removeEventListener("pagehide", saveActiveGesture);
      cancelAnimationFrame(viewFrame.current);
    };
  }, []);

  useLayoutEffect(() => {
    needle.current = needleDown;
    moveArmRef.current?.();
  }, [needleDown]);

  useLayoutEffect(() => {
    wall.current = { playing, hidden, colors };
    refreshWallRef.current?.();
  }, [playing, hidden, colors]);

  useLayoutEffect(() => {
    recordSeated.current = !locked;
    drawRef.current?.();
  }, [locked]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    const armCanvas = armCanvasRef.current;
    const surface = viewport?.querySelector<HTMLElement>(".disk-stage");
    if (!viewport || !canvas || !surface) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
      if (!context) {
        setSceneStatus("fallback");
        return;
      }
      renderer = new THREE.WebGLRenderer({ canvas, context });
    } catch {
      setSceneStatus("fallback");
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0, 0);
    let armRenderer: THREE.WebGLRenderer | undefined;
    if (armCanvas) {
      try {
        const context = armCanvas.getContext("webgl2", { alpha: true, antialias: true });
        if (context) {
          armRenderer = new THREE.WebGLRenderer({ canvas: armCanvas, context });
          armRenderer.setPixelRatio(renderer.getPixelRatio());
          armRenderer.setClearColor(0, 0);
        }
      } catch {
        armRenderer = undefined;
      }
    }
    const camera = new THREE.PerspectiveCamera(45, 1, 1, 20000);
    const scene = new THREE.Scene();
    const deck = new THREE.Group();
    const ambient = new THREE.HemisphereLight("#e1e3ff", "#44404d", 1.65);
    scene.add(deck, ambient);
    const light = new THREE.DirectionalLight("#f4edff", 1.75);
    light.position.set(-500, 700, 900);
    scene.add(light);
    const fill = new THREE.DirectionalLight("#bcb7cc", .85);
    fill.position.set(450, -600, 160);
    scene.add(fill);
    for (const lamp of [ambient, light, fill]) lamp.layers.enable(1);

    const finish = createDeckFinish();
    const speaker = createSpeakerWall(renderer.capabilities.getMaxAnisotropy());
    const side = new THREE.MeshStandardMaterial({
      map: speaker.map, emissiveMap: speaker.emissiveMap, emissive: "#ffffff", emissiveIntensity: .95, roughness: .94,
    });
    const bottom = new THREE.MeshStandardMaterial({ color: "#141414", roughness: .92 });
    const top = new THREE.MeshBasicMaterial({ map: finish });
    const panelEdge = new THREE.MeshStandardMaterial({ color: "#373641", roughness: .78 });
    const trim = new THREE.MeshStandardMaterial({ color: "#b9b8b2", metalness: .34, roughness: .37 });
    const controls = new THREE.MeshStandardMaterial({ color: "#292927", roughness: .62 });
    const mat = new THREE.MeshStandardMaterial({ color: "#292a29", roughness: .96 });
    const contact = new THREE.MeshBasicMaterial({ color: "#09090d", transparent: true, opacity: .29, depthWrite: false });
    const materials = [side, bottom, top, panelEdge, trim, controls, mat, contact];
    const solids = new THREE.Group();
    deck.add(solids);
    const flipY = new THREE.Matrix4().makeScale(1, -1, 1);
    const cssMatrix = new THREE.Matrix4();
    const corner = new THREE.Vector3();
    const perspective = new THREE.Matrix4();
    const inverseDeck = new THREE.Matrix4();
    const eye = new THREE.Vector3();
    const ray = new THREE.Vector3();
    let width = 0;
    let height = 0;
    let focal = 0;
    let recordCenter = { x: 0, y: 0, z: 0 };
    let recordRadius = 0;
    let tonearm: { group: THREE.Group; parked: number; landing: number; length: number } | undefined;
    let armFrame = 0;

    function renderScene() {
      if (!width || !height || renderer.getContext().isContextLost()) return;
      const overlayReady = armRenderer && !armRenderer.getContext().isContextLost();
      camera.layers.set(0);
      if (!overlayReady) camera.layers.enable(1);
      renderer.render(scene, camera);
      if (overlayReady) {
        // The live vinyl face is a DOM layer. Composite the raised arm above it.
        camera.layers.set(1);
        armRenderer!.render(scene, camera);
      }
    }
    let measureFrame = 0;
    let wallFrame = 0;
    let lastWallFrame = 0;
    let recordEdge: THREE.Mesh | undefined;
    let railGrip: { input: HTMLInputElement; mesh: THREE.Mesh; center: number; travel: number } | undefined;
    const raisedFaces: { element: HTMLElement | SVGElement; height: number; x: number; y: number; base: number }[] = [];

    function clearFaceOffsets() {
      raisedFaces.forEach(({ element }) => {
        element.style.removeProperty("translate");
        element.style.removeProperty("scale");
      });
      railGrip?.input.style.removeProperty("--sort-grip-offset");
    }

    function raiseFace(element: Element | null, height: number, x: number, y: number, base = 0) {
      if (element instanceof HTMLElement || element instanceof SVGElement) raisedFaces.push({ element, height, x, y, base });
    }

    function disposeGeometry() {
      solids.traverse(child => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      for (const child of [...solids.children]) {
        solids.remove(child);
      }
      tonearm = undefined;
      recordEdge = undefined;
      railGrip = undefined;
    }

    function roundedBlock(w: number, h: number, depth: number, x: number, y: number, z: number, material: THREE.Material, radius = Math.min(7, depth * .46)) {
      const geometry = new RoundedBoxGeometry(w, h, depth, 4, radius);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      solids.add(mesh);
      return mesh;
    }

    function cylinder(radius: number, depth: number, x: number, y: number, z: number, material: THREE.Material) {
      const geometry = new THREE.CylinderGeometry(radius, radius + .5, depth, 64).rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      solids.add(mesh);
      return mesh;
    }

    function addTonearm() {
      if (width < 620 || height < 390 || !recordRadius) return;
      const x = Math.max(-width * .4, -width / 2 + 105);
      const y = height / 2 - Math.min(height * .26, 174);
      const centerX = recordCenter.x - x;
      const centerY = recordCenter.y - y;
      const centerDistance = Math.hypot(centerX, centerY);
      const grooveRadius = recordRadius * .94;
      const preferredLength = 2 * Math.hypot(
        recordCenter.x - recordRadius * .31 + width * .25,
        recordCenter.y + recordRadius * .89 - (height / 2 - 70),
      );
      const display = surface!.querySelector(".spotify-deck-mount");
      const displayLeft = display
        ? display.getBoundingClientRect().left - surface!.getBoundingClientRect().left - width / 2
        : width / 2;
      const parkX = Math.max(0, displayLeft - x - 24);
      const parkY = height / 2 - y - 49;
      const minimumLength = Math.max(80, centerDistance - grooveRadius);
      const originalLength = THREE.MathUtils.clamp(Math.min(preferredLength, Math.hypot(parkX, parkY)),
        minimumLength, centerDistance + grooveRadius);
      const scale = .8;
      const length = Math.max(originalLength * scale, minimumLength);
      const parked = Math.asin(Math.min(1, parkY / length));
      // Intersect the arm's arc with the outer groove and use the upper contact point.
      const contactAngle = Math.acos(THREE.MathUtils.clamp(
        (centerDistance ** 2 + length ** 2 - grooveRadius ** 2) / (2 * centerDistance * length), -1, 1,
      ));
      const landing = Math.atan2(centerY, centerX) + contactAngle;
      cylinder(60 * scale, .15, x + 2, y - 2, deckTop + .2, contact);
      cylinder(56 * scale, 20, x, y, deckTop + 10, controls);
      cylinder(34 * scale, 36, x, y, deckTop + 36, bottom);

      const group = new THREE.Group();
      group.position.set(x, y, recordCenter.z + 36);
      group.scale.set(length / originalLength, scale, 1);
      solids.add(group);
      tonearm = { group, parked, landing, length };
      group.add(new THREE.Mesh(new THREE.SphereGeometry(26, 24, 16), trim));
      const shaft = new THREE.Vector3(originalLength - 36, 0, -12);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 8.4, shaft.length(), 24), trim);
      tube.position.copy(shaft).multiplyScalar(.5);
      tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), shaft.normalize());
      group.add(tube);
      const counterweight = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 46, 24), trim);
      counterweight.position.x = -40;
      counterweight.rotation.z = Math.PI / 2;
      group.add(counterweight);
      group.add(
        roundedBlock(56, 32, 16, originalLength - 20, 0, -14, controls, 4),
        roundedBlock(30, 22, 12, originalLength - 6, 0, -24, trim, 3),
        roundedBlock(4, 4, 6, originalLength, 0, -33, trim, 1),
      );
      group.traverse(part => part.layers.set(1));
      positionArm();
    }

    function positionArm() {
      if (!tonearm) return;
      const progress = armProgress.current;
      const swing = THREE.MathUtils.smoothstep(progress, .17, .81);
      const lift = THREE.MathUtils.smoothstep(progress, 0, .19)
        * (1 - THREE.MathUtils.smoothstep(progress, .78, 1));
      tonearm.group.rotation.order = "ZYX";
      tonearm.group.rotation.z = THREE.MathUtils.lerp(tonearm.parked, tonearm.landing, swing);
      tonearm.group.rotation.y = -lift * Math.min(.13, 38 / tonearm.length);
    }

    function moveArm() {
      cancelAnimationFrame(armFrame);
      const from = armProgress.current;
      const target = Number(needle.current);
      if (from === target) return;
      const duration = reducedMotion.matches ? 0 : (target ? tonearmCueDuration : 950) * Math.abs(target - from);
      const start = performance.now();
      const frame = (now: number) => {
        const progress = duration ? THREE.MathUtils.clamp((now - start) / duration, 0, 1) : 1;
        armProgress.current = THREE.MathUtils.lerp(from, target, progress);
        positionArm();
        renderScene();
        if (progress < 1) armFrame = requestAnimationFrame(frame);
      };
      if (duration) armFrame = requestAnimationFrame(frame);
      else frame(start);
    }

    function draw() {
      if (!width || !height || renderer.getContext().isContextLost()) return;
      const { pitch, yaw } = angles.current;
      const angle = Math.hypot(pitch, yaw);
      deck.rotation.set(pitch, yaw, 0, "YXZ");
      deck.scale.setScalar(1);
      deck.updateMatrix();
      const margin = Math.min(12, angle * 20);
      const halfWidth = Math.max(1, width / 2 - margin);
      const halfHeight = Math.max(1, height / 2 - margin);
      let fit = 1;
      for (const x of [-width / 2, width / 2]) {
        for (const y of [-height / 2, height / 2]) {
          for (const z of [bodyTop - bodyDepth - 9, 0]) {
            corner.set(x, y, z).applyMatrix4(deck.matrix);
            fit = Math.min(fit,
              focal / Math.max(focal, corner.z + focal * Math.abs(corner.x) / halfWidth),
              focal / Math.max(focal, corner.z + focal * Math.abs(corner.y) / halfHeight));
          }
        }
      }
      deck.scale.setScalar(fit);
      deck.updateMatrix();
      inverseDeck.copy(deck.matrix).invert();
      eye.set(0, 0, focal).applyMatrix4(inverseDeck);
      // The same focal length and viewport origin project the WebGL body and the DOM face.
      cssMatrix.copy(flipY).multiply(deck.matrix).multiply(flipY);
      cssMatrix.premultiply(perspective);
      const faceVisible = eye.z > recordCenter.z;
      corner.set(recordCenter.x, recordCenter.y, recordCenter.z).applyMatrix4(deck.matrix);
      const projectedX = corner.x * focal / (focal - corner.z);
      const projectedY = -corner.y * focal / (focal - corner.z);
      const fromScreen = (x: number, y: number) => {
        ray.set(x, -y, -focal).transformDirection(inverseDeck);
        const distance = (recordCenter.z - eye.z) / ray.z;
        return { x: eye.x + distance * ray.x - recordCenter.x, y: recordCenter.y - eye.y - distance * ray.y };
      };
      const toLocal = (x: number, y: number) => fromScreen(x + projectedX, y + projectedY);
      projection.current = {
        faceVisible, toLocal, hasTonearm: Boolean(tonearm),
        recordPoint: (clientX, clientY) => {
          const box = viewport!.getBoundingClientRect();
          return fromScreen(clientX - box.left - width / 2, clientY - box.top - height / 2);
        },
      };
      if (faceVisible) {
        for (const { element, height, x, y, base } of raisedFaces) {
          const ratio = (eye.z - base) / (eye.z - height);
          element.style.translate = `${(ratio - 1) * (x - eye.x)}px ${(ratio - 1) * (eye.y - y)}px`;
          element.style.scale = String(ratio);
        }
        if (railGrip) {
          const ratio = (eye.z - 10) / (eye.z - 10 - gripHeight);
          railGrip.input.style.setProperty("--sort-grip-offset", `${(ratio - 1) * (railGrip.mesh.position.x - eye.x)}px ${(ratio - 1) * (eye.y - railGrip.mesh.position.y)}px`);
        }
      }
      surface!.style.transform = "matrix3d(" + cssMatrix.elements.join(",") + ")";
      surface!.style.visibility = faceVisible ? "" : "hidden";
      if (recordEdge) recordEdge.visible = recordSeated.current;
      if (railGrip) {
        const { mesh, input, center, travel } = railGrip;
        const progress = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
        mesh.position.y = center + travel * (.5 - progress);
      }
      renderScene();
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function renderWall(now: number) {
      if (now - lastWallFrame >= 1000 / 30) {
        lastWallFrame = now;
        speaker.draw(wall.current.colors, now / 1000);
        renderScene();
      }
      wallFrame = requestAnimationFrame(renderWall);
    }

    function refreshWall() {
      cancelAnimationFrame(wallFrame);
      const active = wall.current.playing && wall.current.colors.length > 0 && !wall.current.hidden && !document.hidden;
      speaker.draw(wall.current.colors, active ? performance.now() / 1000 : undefined);
      renderScene();
      if (active && !reducedMotion.matches && !renderer.getContext().isContextLost()) wallFrame = requestAnimationFrame(renderWall);
    }

    function measure() {
      window.cancelAnimationFrame(measureFrame);
      if (!surface!.offsetWidth || !surface!.offsetHeight || renderer.getContext().isContextLost()) return;
      width = surface!.offsetWidth;
      height = surface!.offsetHeight;
      surface!.style.transform = "";
      clearFaceOffsets();
      raisedFaces.length = 0;
      watchGrip.disconnect();
      const bounds = surface!.getBoundingClientRect();
      disposeGeometry();
      const bodyGeometry = new RoundedBoxGeometry(width - 2, height - 2, bodyDepth, 4, 14);
      const positions = bodyGeometry.getAttribute("position");
      const uv = bodyGeometry.getAttribute("uv");
      for (const group of bodyGeometry.groups.slice(0, 4)) {
        for (let i = group.start; i < group.start + group.count; i++) {
          const across = group.materialIndex! < 2 ? positions.getY(i) / height : positions.getX(i) / width;
          uv.setXY(i, .5 + across, .5 + positions.getZ(i) / bodyDepth);
        }
      }
      const body = new THREE.Mesh(bodyGeometry, [side, side, side, side, bottom, bottom]);
      body.position.z = bodyTop - bodyDepth / 2;
      solids.add(body);
      const panel = new THREE.Mesh(deckPanelGeometry(width, height), [top, panelEdge]);
      panel.position.z = deckTop - 10.5;
      solids.add(panel);
      for (const x of [-width / 2 + 34, width / 2 - 34]) {
        for (const y of [-height / 2 + 32, height / 2 - 32]) {
          roundedBlock(25, 22, 8, x, y, bodyTop - bodyDepth - 2, bottom);
        }
      }
      for (const { selector, mount, top: faceHeight, round } of controlShapes) {
        for (const face of surface!.querySelectorAll(selector)) {
          const box = face.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          const x = box.left + box.width / 2 - bounds.left - width / 2;
          const y = height / 2 - (box.top + box.height / 2 - bounds.top);
          const depth = faceHeight - deckTop;
          const z = deckTop + depth / 2 - .25;
          raiseFace(mount ? face.closest(mount) : face, faceHeight, x, y);
          if (round) {
            const inset = selector === ".turntable-platter" ? 11 : 2;
            const radius = Math.max(1, Math.min(box.width, box.height) / 2 - inset);
            if (selector === ".turntable-platter") {
              cylinder(radius + 8, .15, x + 2, y - 2, deckTop + .2, contact);
              cylinder(radius, depth - 3, x, y, z - 1.5, trim);
              cylinder(radius - 3, 3, x, y, faceHeight - 1.5, mat);
              const edgeRadius = Math.min(box.width, box.height) / 2 - 1;
              if (edgeRadius > 0) {
                const edge = new THREE.CylinderGeometry(edgeRadius, edgeRadius - .6, recordThickness, 96, 1, true).rotateX(Math.PI / 2);
                recordEdge = new THREE.Mesh(edge, bottom);
                recordEdge.position.set(x, y, faceHeight + recordThickness / 2 - .25);
                solids.add(recordEdge);
                recordCenter = { x, y, z: faceHeight + recordThickness };
                recordRadius = edgeRadius;
                raiseFace(face.querySelector(".record-motion"), recordCenter.z, x, y, faceHeight);
              }
            } else if (selector === ".turntable-key" || selector === ".turntable-dial") {
              cylinder(radius, depth, x, y, z, controls);
            } else {
              cylinder(radius + 1, 3, x, y, deckTop + 1.5, trim);
              cylinder(radius - 1, depth - 3, x, y, z + 1.5, controls);
            }
          } else {
            roundedBlock(box.width - 1, box.height - 1, depth, x, y, z, controls);
            if (selector === ".turntable-sort-scale input" && face instanceof HTMLInputElement) {
              const style = getComputedStyle(face);
              const thumbHeight = parseFloat(style.getPropertyValue("--sort-thumb-height"));
              const thumbWidth = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2;
              const travel = box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - thumbHeight - 2;
              if (thumbWidth > 0 && travel >= 0) {
                const mesh = roundedBlock(thumbWidth, thumbHeight, gripHeight, x, y, faceHeight + gripHeight / 2 - .25, trim);
                railGrip = { input: face, mesh, center: y, travel };
                watchGrip.observe(face, { attributeFilter: ["value"] });
              }
            }
          }
        }
      }
      addTonearm();
      focal = Math.max(width, height) * 1.12;
      camera.position.z = focal;
      camera.aspect = width / height;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * focal)));
      perspective.identity();
      perspective.elements[11] = -1 / focal;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      armRenderer?.setSize(width, height, false);
      draw();
      setSceneStatus("3d");
    }

    function queueMeasure() {
      cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(measure);
    }

    function contextLost(event: Event) {
      event.preventDefault();
      cancelAnimationFrame(wallFrame);
      clearFaceOffsets();
      projection.current = undefined;
      surface!.style.transform = "";
      surface!.style.visibility = "";
      setSceneStatus("loading");
    }
    function contextRestored() {
      measure();
      refreshWall();
    }

    function armContextLost(event: Event) {
      event.preventDefault();
      renderScene();
    }

    drawRef.current = draw;
    measureRef.current = measure;
    refreshWallRef.current = refreshWall;
    moveArmRef.current = moveArm;
    const watchGrip = new MutationObserver(draw);
    const watchParts = new MutationObserver(queueMeasure);
    const observer = new ResizeObserver(queueMeasure);
    observer.observe(surface);
    watchParts.observe(surface, { childList: true });
    for (const element of surface.querySelectorAll(".turntable-platter, .spotify-deck-mount")) {
      observer.observe(element, { box: "border-box" });
      if (element.matches(".spotify-deck-mount")) watchParts.observe(element, { childList: true });
    }
    canvas.addEventListener("webglcontextlost", contextLost);
    canvas.addEventListener("webglcontextrestored", contextRestored);
    armCanvas?.addEventListener("webglcontextlost", armContextLost);
    armCanvas?.addEventListener("webglcontextrestored", renderScene);
    reducedMotion.addEventListener("change", refreshWall);
    document.addEventListener("visibilitychange", refreshWall);
    refreshWall();

    return () => {
      observer.disconnect();
      watchParts.disconnect();
      watchGrip.disconnect();
      cancelAnimationFrame(measureFrame);
      cancelAnimationFrame(wallFrame);
      cancelAnimationFrame(armFrame);
      reducedMotion.removeEventListener("change", refreshWall);
      document.removeEventListener("visibilitychange", refreshWall);
      canvas.removeEventListener("webglcontextlost", contextLost);
      canvas.removeEventListener("webglcontextrestored", contextRestored);
      armCanvas?.removeEventListener("webglcontextlost", armContextLost);
      armCanvas?.removeEventListener("webglcontextrestored", renderScene);
      drawRef.current = undefined;
      measureRef.current = undefined;
      refreshWallRef.current = undefined;
      moveArmRef.current = undefined;
      projection.current = undefined;
      surface.style.transform = "";
      surface.style.visibility = "";
      clearFaceOffsets();
      disposeGeometry();
      materials.forEach(material => material.dispose());
      finish.dispose();
      speaker.map.dispose();
      speaker.emissiveMap.dispose();
      renderer.dispose();
      armRenderer?.dispose();
    };
  }, [projection]);

  useLayoutEffect(() => {
    if (restored) measureRef.current?.();
  }, [restored, projection]);

  function applyView(view: typeof overheadView) {
    angles.current = view;
    drawRef.current?.();
  }

  function animateView(view: typeof overheadView, duration: number) {
    cancelAnimationFrame(viewFrame.current);
    setOverhead(isOverhead(view));
    storeView(view);
    const from = angles.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || (from.pitch === view.pitch && from.yaw === view.yaw)) {
      applyView(view);
      return;
    }

    const start = performance.now();
    const frame = (now: number) => {
      const progress = THREE.MathUtils.smoothstep(now - start, 0, duration);
      if (progress === 1) {
        applyView(view);
        return;
      }
      applyView({
        pitch: THREE.MathUtils.lerp(from.pitch, view.pitch, progress),
        yaw: THREE.MathUtils.lerp(from.yaw, view.yaw, progress),
      });
      viewFrame.current = requestAnimationFrame(frame);
    };
    viewFrame.current = requestAnimationFrame(frame);
  }

  function rotate(x: number, y: number) {
    cancelAnimationFrame(viewFrame.current);
    const view = limitView(angles.current.pitch + y, angles.current.yaw + x);
    setOverhead(isOverhead(view));
    applyView(view);
  }

  return (
    <div ref={viewportRef} hidden={hidden} className="turntable-viewport" data-loading={!restored || sceneStatus === "loading"}
      data-3d={available} data-orbiting={dragging}
      onPointerDown={event => {
        if (!available || locked || event.button !== 0 || gesture.current) return;
        if ((event.target as Element).closest("button, input, textarea, a, iframe, label, .record-motion, .spotify-embed, .turntable-sort")) return;
        event.preventDefault();
        cancelAnimationFrame(viewFrame.current);
        setOverhead(isOverhead(angles.current));
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }}
      onPointerMove={event => {
        const drag = gesture.current;
        if (!drag || drag.id !== event.pointerId || locked) return;
        rotate((event.clientX - drag.x) * .009, (event.clientY - drag.y) * .009);
        drag.x = event.clientX;
        drag.y = event.clientY;
      }}
      onLostPointerCapture={event => {
        if (gesture.current?.id !== event.pointerId) return;
        gesture.current = undefined;
        setDragging(false);
        const view = angles.current;
        if (Math.hypot(view.pitch, view.yaw) <= overheadSnapAngle) {
          animateView(overheadView, 220);
        } else {
          storeView(view);
        }
      }}>
      <canvas ref={canvasRef} className="turntable-webgl" aria-hidden="true" />
      {children}
      <canvas ref={armCanvasRef} className="turntable-webgl turntable-arm-layer" aria-hidden="true" />
      {available && !hidden && viewButtonMount && createPortal(<button className="turntable-view-button button" type="button" disabled={locked}
        aria-label={overhead ? "Вид под углом" : "Вид сверху"}
        title={overhead ? "Вид под углом" : "Вид сверху"}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        onKeyDown={event => {
          const moves: Record<string, [number, number]> = {
            ArrowLeft: [-.13, 0], ArrowRight: [.13, 0], ArrowUp: [0, -.13], ArrowDown: [0, .13],
          };
          if (!Object.hasOwn(moves, event.key)) return;
          event.preventDefault();
          rotate(...moves[event.key]);
          storeView(angles.current);
        }}
        onClick={() => animateView(overhead ? angledView : overheadView, 480)}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          {!overhead && <path d="M2.2 15.8v2.4q0 1 1.4 1.2l13.5 1.3q1.3.1 1.9-1l3.8-8.5V8.9" />}
          <g transform={overhead ? undefined : "matrix(.82 .08 -.32 .63 6.5 4)"}>
            <rect x="2" y="4" width="20" height="16" rx="2.5" />
            <circle cx="10" cy="12" r="5" />
            <circle cx="10" cy="12" r="1" />
            <path d="M18.5 8v5l-2 2" />
          </g>
        </svg>
      </button>, viewButtonMount)}
    </div>
  );
}
