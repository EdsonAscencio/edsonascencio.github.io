import { Group, MathUtils, PerspectiveCamera, Scene } from "three";
import { loadDrone } from "./drone.js";
import { clamp, damp, makeRenderer, runWhileVisible, studioLight } from "./studio.js";

const offsetIn = (el, root) => {
  let x = 0, y = 0;
  for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
};

export async function mountHero(section, { still }) {
  const host = section.querySelector("[data-drone]"), photo = section.querySelector(".photo");
  const shadow = section.querySelector(".drone-shadow");
  const drone = await loadDrone();
  const { renderer, fit } = makeRenderer(host);
  const scene = new Scene(), camera = new PerspectiveCamera(20, 1, 1, 60);
  studioLight(renderer, scene);
  const rig = new Group(); rig.add(drone.root); scene.add(rig);

  const view = { w: 1, h: 1, x: 0, y: 0, size: 1, photo: null };
  const layout = () => {
    const w = section.clientWidth, h = section.clientHeight, mobile = innerWidth <= 820, dist = 16;
    fit(w, h);
    camera.aspect = w / h; camera.position.z = dist;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(h / 200 / dist)); camera.updateProjectionMatrix();
    const f = offsetIn(photo, section);
    const px = mobile ? f.x + f.w * 0.7 : f.x + f.w * 0.2, py = mobile ? f.y + 4 : f.y + f.h * 0.12;
    Object.assign(view, { w, h, mobile, photo: f, x: (px - w / 2) / 100, y: (h / 2 - py) / 100, size: mobile ? clamp(w * 0.56, 190, 290) : clamp(w * 0.335, 300, 460) });
    rig.scale.setScalar(view.size / 480);
  };

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const place = (t, enter, p) => {
    const inv = 1 - enter, out = p * p * (3 - 2 * p);
    const bobX = Math.sin(t * 0.7) * 0.035 + Math.sin(t * 1.9) * 0.012, bobY = Math.sin(t * 1.15) * 0.05 + Math.sin(t * 2.6) * 0.01;
    const x = view.x + bobX + mouse.x * 0.16 + inv * 5.2 + (view.mobile ? out * 2.8 : Math.sin(p * Math.PI) * 0.12);
    const y = view.y + bobY - mouse.y * 0.1 + inv * 1.7 + (view.mobile ? out * 0.9 : -p * 3.7);
    rig.position.set(x, y, inv * -7 + out * (view.mobile ? 2 : 3));
    rig.rotation.set(
      0.36 + Math.sin(t * 1.15 + 0.6) * 0.02 + mouse.y * 0.1 + out * 0.3 - inv * 0.1,
      -0.62 + mouse.x * 0.3 + Math.sin(t * 0.45) * 0.03 + out * 0.75 - inv * 0.5,
      0.05 - mouse.x * 0.07 + Math.sin(t * 0.7 + 0.3) * 0.018 + inv * 0.42 - out * 0.2, "YXZ");
    drone.cam.rotation.set(-0.1 - bobY * 0.6 + mouse.y * 0.32, mouse.x * 0.36, -bobX);
    const sx = view.w / 2 + x * 100 - view.photo.x + 26, sy = view.h / 2 - y * 100 - view.photo.y + 74;
    shadow.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) rotate(-7deg)`;
    shadow.style.opacity = (0.62 * clamp(enter * 1.6 - 0.6) * (1 - out)).toFixed(3);
  };

  let start = 0;
  const draw = (dt, t) => {
    start ||= t;
    const k = clamp((t - start) / 2.6), enter = 1 - (1 - k) ** 4;
    mouse.x = damp(mouse.x, mouse.tx, 3.2, dt); mouse.y = damp(mouse.y, mouse.ty, 3.2, dt);
    photo.style.setProperty("--rx", `${(-mouse.y * 2.4).toFixed(2)}deg`); photo.style.setProperty("--ry", `${(mouse.x * 3).toFixed(2)}deg`);
    place(t, enter, clamp(scrollY / (innerHeight * 0.72))); drone.tick(dt);
    renderer.render(scene, camera);
  };

  layout();
  section.classList.add("live");
  if (still) {
    const once = () => { layout(); place(0, 1, 0); renderer.render(scene, camera); };
    once(); new ResizeObserver(once).observe(section); return;
  }
  new ResizeObserver(layout).observe(section);
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    addEventListener("pointermove", (e) => { mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  }
  runWhileVisible(section, draw);
}
