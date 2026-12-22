const capable = () => !navigator.connection?.saveData && !!document.createElement("canvas").getContext("webgl2");

export function whenIdle(run) {
  const go = () => (window.requestIdleCallback ?? ((f) => setTimeout(f, 200)))(() => { if (capable()) run().catch(() => {}); }, { timeout: 1500 });
  if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
}

export function whenNear(el, run) {
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect(); if (capable()) run().catch(() => {});
  }, { rootMargin: "150% 0px" });
  io.observe(el);
}
