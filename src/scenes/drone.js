import {
  DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, RingGeometry, TextureLoader,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const GHOSTS = matchMedia("(max-width: 820px)").matches ? 24 : 60, SMEAR = 1.25, BLADE = 1 - 0.052 ** (1 / (GHOSTS * 0.62));
const NOISE = `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;

function worn(material, { rough = 0.1, tone = 0.05, grain = 0.05 } = {}) {
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRaw;")
      .replace("#include <project_vertex>", "vRaw = (modelMatrix * vec4(transformed, 1.0)).xyz - modelMatrix[3].xyz; vRaw = transpose(mat3(modelMatrix)) * vRaw;\n#include <project_vertex>");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vRaw;\n${NOISE}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec3 qn = normalize(vRaw) * 3.0;
        float smudge = noise3(qn * 2.3) * 0.6 + noise3(qn * 7.0) * 0.4;
        roughnessFactor = clamp(roughnessFactor + (smudge - 0.5) * ${rough.toFixed(3)}, 0.04, 1.0);
        diffuseColor.rgb *= 1.0 + (smudge - 0.5) * ${tone.toFixed(3)} + (hash3(floor(gl_FragCoord.xyz)) - 0.5) * ${(grain * 0.4).toFixed(3)};`);
  };
  return material;
}

function palette(ao) {
  const base = { aoMap: ao, aoMapIntensity: 1 };
  return {
    shell: worn(new MeshPhysicalMaterial({ ...base, color: 0x6b7176, roughness: 0.47, clearcoat: 0.12, clearcoatRoughness: 0.5 }), { rough: 0.12, tone: 0.06 }),
    lid: worn(new MeshPhysicalMaterial({ ...base, color: 0x767c81, roughness: 0.43, clearcoat: 0.16, clearcoatRoughness: 0.45 }), { rough: 0.12, tone: 0.06 }),
    dark: worn(new MeshStandardMaterial({ ...base, color: 0x25282b, roughness: 0.52 }), { rough: 0.14, tone: 0.1 }),
    rubber: new MeshStandardMaterial({ ...base, color: 0x151617, roughness: 0.85 }),
    gloss: new MeshPhysicalMaterial({ ...base, color: 0x08090a, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.03 }),
    glass: new MeshPhysicalMaterial({ color: 0x0a1420, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.01, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420, envMapIntensity: 2.2, transparent: true, opacity: 0.42, depthWrite: false }),
    coat: new MeshPhysicalMaterial({ color: 0x3a1c6e, roughness: 0.09, metalness: 0.85, iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 520, envMapIntensity: 1.7, emissive: 0x0c0730, emissiveIntensity: 0.7 }),
    alloy: worn(new MeshStandardMaterial({ ...base, color: 0xb9bec2, roughness: 0.27, metalness: 1 }), { rough: 0.16, tone: 0.05 }),
    copper: new MeshStandardMaterial({ ...base, color: 0xc8703a, roughness: 0.35, metalness: 1 }),
    seam: new MeshStandardMaterial({ ...base, color: 0x0b0c0d, roughness: 0.75 }),
    led_front: new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    led_rear: new MeshBasicMaterial({ color: 0x4dffd0, toneMapped: false }),
    led_dot: new MeshBasicMaterial({ color: 0xe4fff8, toneMapped: false }),
    ink: new MeshBasicMaterial({ color: 0xc9ced1 }),
  };
}

let source;
const fetchDrone = () => (source ??= Promise.all([
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/models/drone.glb"),
  new TextureLoader().loadAsync("/models/drone_ao.webp"),
]));

export async function loadDrone() {
  const [gltf, aoSource] = await fetchDrone();
  const ao = aoSource.clone(); ao.flipY = false; ao.channel = 0; ao.anisotropy = 8; ao.needsUpdate = true;
  const mats = palette(ao), root = new Group(), model = gltf.scene.clone(true);
  const find = (name) => model.children.find((c) => c.name.startsWith(name));
  const dress = (node) => node.traverse((o) => {
    if (!o.isMesh) return;
    o.material = mats[o.material.name] ?? mats.dark;
    o.castShadow = !o.material.transparent && !o.material.isMeshBasicMaterial; o.receiveShadow = o.castShadow;
    if (o.material === mats.glass) o.renderOrder = 6;
  });

  const body = find("body"), yoke = find("yoke"), eye = find("cam"), prop = find("prop");
  const cam = new Group(); cam.position.set(0, -0.205, 0.97);
  eye.position.sub(cam.position); cam.add(eye);
  [body, yoke, cam].forEach((o) => { dress(o); root.add(o); });

  const ghost = {
    blade: new MeshStandardMaterial({ color: 0x24282b, roughness: 0.36, transparent: true, opacity: BLADE, depthWrite: false, side: DoubleSide }),
    tip: new MeshStandardMaterial({ color: 0xd9dee0, roughness: 0.5, transparent: true, opacity: BLADE * 1.5, depthWrite: false, side: DoubleSide }),
  };
  const sweep = new MeshBasicMaterial({ color: 0x3b4247, transparent: true, opacity: 0.045, depthWrite: false, side: DoubleSide });
  const edge = new MeshBasicMaterial({ color: 0xe9eef0, transparent: true, opacity: 0.1, depthWrite: false, side: DoubleSide });
  const disc = new RingGeometry(0.16, 1.142, 96).rotateX(-Math.PI / 2), rim = new RingGeometry(1.085, 1.142, 128).rotateX(-Math.PI / 2);
  const spins = [[1.25, 0.206, 1.2, 1], [-1.25, 0.206, 1.2, -1], [1.22, 0.066, -1.2, -1], [-1.22, 0.066, -1.2, 1]].map(([x, y, z, dir], k) => {
    const mount = new Group(), spin = new Group(); mount.position.set(x, y, z); mount.scale.x = dir; mount.add(spin); root.add(mount);
    const part = prop.clone(true); spin.add(part); spin.rotation.y = 0.4 + k * 1.3;
    const meshes = []; part.traverse((o) => { if (o.isMesh) meshes.push(o); });
    part.updateMatrix();
    meshes.forEach((o) => {
      const kind = o.material.name;
      if (!ghost[kind]) { o.material = kind === "tip" ? ghost.tip : mats[kind] ?? mats.dark; o.castShadow = true; return; }
      const many = new InstancedMesh(o.geometry, ghost[kind], GHOSTS), m = new Matrix4(), turn = new Matrix4();
      many.instanceMatrix.setUsage(DynamicDrawUsage); many.frustumCulled = false; many.renderOrder = 4;
      const local = o === part ? part.matrix : new Matrix4().multiplyMatrices(part.matrix, o.matrix);
      for (let i = 0; i < GHOSTS; i++) many.setMatrixAt(i, m.multiplyMatrices(turn.makeRotationY(((i / (GHOSTS - 1)) ** 0.85 - 0.5) * SMEAR), local));
      o.visible = false; spin.add(many);
    });
    const a = new Mesh(disc, sweep), b = new Mesh(rim, edge); a.position.y = b.position.y = 0.118; a.renderOrder = 3; b.renderOrder = 5; mount.add(a, b);
    return spin;
  });

  return { root, cam, tick(dt) { spins.forEach((s) => { s.rotation.y -= dt * 24; }); } };
}
