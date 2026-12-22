const vert = `#version 300 es
  in vec2 a; out vec2 v; void main() { v = vec2(a.x, 1.0 - a.y); gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0); }`;

const frag = `#version 300 es
  precision highp float;
  in vec2 v; out vec4 o;
  uniform sampler2D uPhoto; uniform sampler2D uMotion; uniform float t;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float swell(vec2 p) { return noise(p + vec2(t * 0.42, t * 0.17)) + 0.55 * noise(p * 2.1 - vec2(t * 0.5, -t * 0.36)) + 0.3 * noise(p * 4.7 + vec2(-t * 0.7, t * 0.8)); }
  void main() {
    vec2 drift = vec2(sin(t * 0.21), 0.8 * cos(t * 0.17)) * 0.011;
    float climb = 0.011 * sin(t * 0.13);
    vec2 p = (v - 0.5) / (1.045 + climb) + 0.5 + drift * 0.75, lean = drift * 0.95 + (p - 0.5) * climb * 1.6, q = p;
    for (int i = 0; i < 4; i++) q = p + (texture(uMotion, q).g - 0.3) * lean;
    vec3 m = texture(uMotion, q).rgb;
    float gust = 0.35 + 0.65 * noise(q * vec2(3.0, 2.0) - vec2(t * 0.22, t * 0.08));
    vec2 sway = vec2(noise(q * vec2(15.0, 10.0) + vec2(-t * 0.8, 3.0)), noise(q * vec2(15.0, 10.0) + vec2(7.0, -t * 0.7))) - 0.5;
    vec2 leaf = vec2(noise(q * vec2(78.0, 52.0) + t * 1.5), noise(q * vec2(78.0, 52.0) - t * 1.3 + 9.0)) - 0.5;
    q += m.b * gust * (sway * 0.0042 + leaf * 0.0012);
    float w = smoothstep(0.5, 0.85, m.r);
    vec2 s = q * vec2(150.0, 72.0); float e = 0.3, h = swell(s), calm = 0.35 + 0.65 * noise(q * vec2(6.0, 4.0) + vec2(t * 0.07, -t * 0.05));
    vec2 n = vec2(swell(s + vec2(e, 0)) - h, swell(s + vec2(0, e)) - h) / e;
    vec3 c = texture(uPhoto, q + n * w * calm * vec2(0.0007, 0.001)).rgb;
    float light = dot(n, normalize(vec2(-0.6, 0.8)));
    float sky = noise(q * vec2(5.0, 3.4) + vec2(t * 0.05, -t * 0.03));
    c += w * (light * 0.055 * calm + (sky - 0.45) * 0.1) * vec3(0.92, 1.0, 1.06);
    float cloud = noise(p * vec2(2.1, 1.4) + vec2(t * 0.045, t * 0.02)) * 0.7 + noise(p * vec2(4.6, 3.0) + vec2(t * 0.06, 5.0)) * 0.3;
    c *= 1.05 - 0.24 * smoothstep(0.42, 0.74, cloud);
    o = vec4(c, 1.0);
  }`;

export async function mountLiving(figure) {
  const shown = figure.querySelector("img"), photo = new Image(), motion = new Image();
  await shown.decode();
  photo.src = shown.currentSrc; motion.src = figure.dataset.living;
  await Promise.all([photo.decode(), motion.decode()]);
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  canvas.setAttribute("aria-hidden", "true"); canvas.style.objectPosition = shown.style.objectPosition;
  const program = gl.createProgram();
  [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].forEach(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); });
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  [["uPhoto", photo], ["uMotion", motion]].forEach(([name, image], i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, name), i);
  });
  const clock = gl.getUniformLocation(program, "t"), ratio = photo.naturalWidth / photo.naturalHeight;
  const size = () => {
    const need = Math.max(innerWidth, innerHeight * ratio) * 1.1 * Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(Math.min(photo.naturalWidth, need)); canvas.height = Math.round(canvas.width / ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  let id = 0, near = false, last = 0, t = 4;
  const frame = (now) => {
    id = near ? requestAnimationFrame(frame) : 0;
    if (!figure.classList.contains("on")) { last = 0; return; }
    t += last ? Math.min((now - last) / 1000, 0.05) : 0; last = now;
    gl.uniform1f(clock, t); gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.classList.add("on");
  };
  size(); addEventListener("resize", size); shown.after(canvas);
  canvas.addEventListener("webglcontextlost", () => { near = false; canvas.remove(); });
  new IntersectionObserver((es) => { near = es.at(-1).isIntersecting; last = 0; if (near && !id) id = requestAnimationFrame(frame); }).observe(figure);
}
