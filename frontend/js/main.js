const menuToggle = document.getElementById("menuToggle");
const mainNav = document.getElementById("mainNav");

if (menuToggle && mainNav) {
  menuToggle.addEventListener("click", () => {
    menuToggle.setAttribute("aria-expanded", String(mainNav.classList.toggle("open")));
  });
  mainNav.addEventListener("click", e => {
    if (e.target.closest("a")) mainNav.classList.remove("open");
  });
}

document.querySelectorAll("[data-close-modal], [data-close-editor]").forEach(btn => {
  btn.addEventListener("click", () => btn.closest(".modal")?.classList.add("hidden"));
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") document.querySelectorAll(".modal").forEach(m => m.classList.add("hidden"));
});

const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const FINE = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const HAS_GSAP = Boolean(window.gsap && window.ScrollTrigger);
if (HAS_GSAP) gsap.registerPlugin(ScrollTrigger);

/* Cabeçalho: some ao descer, volta ao subir; barra de leitura */
(function () {
  const header = document.querySelector(".site-header");
  const bar = document.body.appendChild(Object.assign(document.createElement("div"), { className: "progress" }));
  let last = 0;
  function update() {
    const y = window.scrollY;
    const total = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${total > 0 ? y / total : 0})`;
    header?.classList.toggle("scrolled", y > 20);
    header?.classList.toggle("away", y > 300 && y > last && !mainNav?.classList.contains("open"));
    last = y;
  }
  addEventListener("scroll", update, { passive: true });
  header?.addEventListener("focusin", () => header.classList.remove("away"));
  update();
})();

/* Brilho, inclinação 3D, botões magnéticos e cursor */
if (FINE && !REDUCE) {
  const ring = document.body.appendChild(Object.assign(document.createElement("div"), { className: "cursor" }));
  let x = -100, y = -100, rx = x, ry = y;
  addEventListener("pointermove", e => {
    x = e.clientX; y = e.clientY;
    ring.classList.toggle("over", Boolean(e.target.closest("a,button,tbody tr")));
  });
  (function follow() {
    rx += (x - rx) * .18; ry += (y - ry) * .18;
    ring.style.transform = `translate(${rx}px,${ry}px)`;
    requestAnimationFrame(follow);
  })();

  document.querySelectorAll(".spot").forEach(el => {
    el.addEventListener("pointermove", e => {
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      el.style.setProperty("--mx", px + "px");
      el.style.setProperty("--my", py + "px");
      if (el.classList.contains("tilt")) {
        const dx = px / r.width - .5, dy = py / r.height - .5;
        el.style.transform = `rotateY(${dx * 12}deg) rotateX(${-dy * 12}deg)`;
      }
    });
    el.addEventListener("pointerleave", () => { if (el.classList.contains("tilt")) el.style.transform = ""; });
  });

  if (HAS_GSAP) document.querySelectorAll(".magnetic").forEach(el => {
    el.addEventListener("pointermove", e => {
      const r = el.getBoundingClientRect();
      gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * .3, y: (e.clientY - r.top - r.height / 2) * .45, duration: .4 });
    });
    el.addEventListener("pointerleave", () => gsap.to(el, { x: 0, y: 0, duration: .9, ease: "elastic.out(1,.35)" }));
  });
}

/* Quebra títulos em letras, mantendo o texto acessível */
document.querySelectorAll("[data-split]").forEach(line => {
  const text = line.textContent.trim();
  line.textContent = "";
  text.split(" ").forEach((word, i) => {
    if (i) line.append(" ");
    const w = document.createElement("span");
    w.className = "word";
    w.setAttribute("aria-hidden", "true");
    [...word].forEach(c => w.append(Object.assign(document.createElement("span"), { className: "ch", textContent: c })));
    line.append(w);
  });
  line.append(Object.assign(document.createElement("span"), { textContent: " " + text, style: "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)" }));
});

/* Abertura com a espiral do logo (só na primeira visita da sessão) */
function intro() {
  const title = () => gsap.from("[data-split] .ch", { yPercent: 70, rotateX: -80, opacity: 0, filter: "blur(14px)", transformOrigin: "50% 100%", duration: 1.2, ease: "expo.out", stagger: .045, clearProps: "filter" });
  let seen = true;
  try { seen = sessionStorage.getItem("ctc_intro"); sessionStorage.setItem("ctc_intro", "1"); } catch {}
  if (seen || !document.body.classList.contains("home")) return title();

  const curtain = document.createElement("div");
  curtain.className = "curtain";
  curtain.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="M58 94V60C58 55 50 55 50 60C50 68 66 69 66 56C66 42 40 42 40 62C40 94 88 92 88 48C88 -6 10 -2 10 50C10 78 32 94 58 94"/></svg>';
  document.body.appendChild(curtain);
  const path = curtain.querySelector("path");
  gsap.set(path, { strokeDasharray: 1, strokeDashoffset: 1 });
  gsap.timeline({ onComplete: () => curtain.remove() })
    .to(path, { strokeDashoffset: 0, duration: 1.4, ease: "power2.inOut" })
    .to(".curtain svg", { scale: 7, opacity: 0, duration: .7, ease: "power3.in", transformOrigin: "50% 50%" })
    .to(curtain, { clipPath: "inset(0 0 100% 0)", duration: .7, ease: "expo.inOut" }, "-=.25")
    .add(title, "-=.45");
}

if (HAS_GSAP && !REDUCE) {
  intro();

  document.querySelectorAll(".reveal").forEach(el => {
    gsap.from(el, { opacity: 0, y: 60, clipPath: "inset(0 0 100% 0)", duration: 1.1, ease: "expo.out", clearProps: "all", scrollTrigger: { trigger: el, start: "top 90%", once: true } });
  });

  const words = document.querySelector("[data-words]");
  if (words) {
    words.innerHTML = words.textContent.trim().split(/\s+/).map(w => `<span>${w}</span>`).join(" ");
    gsap.fromTo(words.children, { opacity: .13 }, { opacity: 1, stagger: .1, ease: "none", scrollTrigger: { trigger: words, start: "top 82%", end: "bottom 45%", scrub: true } });
  }

  const track = document.querySelector(".marquee-track");
  if (track) {
    const loop = gsap.to(track, { xPercent: -50, duration: 32, ease: "none", repeat: -1 });
    ScrollTrigger.create({ onUpdate: s => {
      loop.timeScale(1 + Math.min(Math.abs(s.getVelocity()) / 220, 7));
      gsap.to(loop, { timeScale: 1, duration: 1, overwrite: true });
    } });
  }

  const hero = document.querySelector(".hero");
  if (hero) gsap.to(".hero-copy", { yPercent: -14, opacity: .1, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });

  gsap.matchMedia().add("(min-width: 861px) and (min-height: 600px)", () => {
    const section = document.querySelector(".pillars");
    if (!section) return;
    section.classList.add("pinned");
    const row = section.querySelector(".pillars-track");
    const distance = () => Math.max(0, row.scrollWidth - document.documentElement.clientWidth);
    const slide = gsap.to(row, { x: () => -distance(), ease: "none", scrollTrigger: { trigger: section, start: "top top", end: () => "+=" + distance() * 1.3, pin: true, scrub: .8, invalidateOnRefresh: true, refreshPriority: 1 } });
    gsap.utils.toArray(".pillar").forEach(card => {
      gsap.from(card, { rotate: 7, y: 90, scale: .86, ease: "none", scrollTrigger: { trigger: card, containerAnimation: slide, start: "left 100%", end: "left 55%", scrub: true } });
    });
    return () => section.classList.remove("pinned");
  });
}

/* Constelação: partículas que formam as figuras */
(function () {
  const hero = document.getElementById("constellation");
  const canvases = [hero, ...document.querySelectorAll(".sky")].filter(Boolean);

  canvases.forEach(canvas => {
    const ctx = canvas.getContext("2d");
    const morph = canvas === hero;
    let w, h, dots = [], shape = 0, visible = true, mx = -999, my = -999, clock = 0, previous = 0;

    /* cada figura devolve um ponto no intervalo [-1, 1] */
    const shapes = [
      t => { const a = t * Math.PI * 6.5, r = .06 * Math.exp(.1375 * a); return [Math.cos(a) * r, Math.sin(a) * r]; },
      (t, i) => { const a = t * Math.PI * 14, k = (i % 3) * Math.PI / 3, x = Math.cos(a), y = Math.sin(a) * .34;
        return i % 9 === 0 ? [Math.cos(i) * .12 * Math.sqrt(t), Math.sin(i) * .12 * Math.sqrt(t)] : [x * Math.cos(k) - y * Math.sin(k), x * Math.sin(k) + y * Math.cos(k)]; },
      (t, i) => { const a = t * Math.PI * 2, s = i % 4 ? 1 : .55; return [Math.cos(a) ** 3 * s, Math.sin(a) ** 3 * s]; },
      (t, i) => { const y = t * 2 - 1, p = y * 4.5 + (i % 2 ? Math.PI : 0); return i % 7 === 0 ? [Math.sin(y * 4.5) * .45 * ((i % 14) / 7 - 1 || .5), y] : [Math.sin(p) * .45, y]; }
    ];

    function place() {
      const wide = w > 860;
      const R = morph ? Math.min(w * (wide ? .23 : .4), h * (wide ? .32 : .22)) : 0;
      const cx = w * (wide ? .72 : .6), cy = h * (wide ? .38 : .27);
      dots.forEach((d, i) => {
        if (morph && i < dots.length * .82) {
          const [x, y] = shapes[shape](i / (dots.length * .82), i);
          d.tx = cx + x * R + d.jx * 5; d.ty = cy + y * R + d.jy * 5; d.free = false;
        } else { d.tx = d.hx * w; d.ty = d.hy * h; d.free = true; }
      });
    }

    function resize() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * ratio; canvas.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = morph ? (w > 860 ? 900 : 480) : 110;
      if (dots.length !== count) dots = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, hx: Math.random(), hy: Math.random(),
        jx: Math.random() - .5, jy: Math.random() - .5, s: Math.random() * 1.5 + .45, p: Math.random() * 6.3
      }));
      place();
      if (REDUCE) { dots.forEach(d => { d.x = d.tx; d.y = d.ty; }); draw(0); }
    }

    function draw(time) {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const free = [];
      dots.forEach((d, i) => {
        if (!REDUCE) {
          const drift = d.free ? 22 : 3;
          d.vx += (d.tx + Math.sin(time / 1700 + d.p) * drift - d.x) * .008;
          d.vy += (d.ty + Math.cos(time / 2100 + d.p) * drift - d.y) * .008;
          const dx = d.x - mx, dy = d.y - my, q = dx * dx + dy * dy;
          if (q < 12000) { const f = (1 - q / 12000) * 2.4 / (Math.sqrt(q) || 1); d.vx += dx * f; d.vy += dy * f; }
          d.vx *= .9; d.vy *= .9; d.x += d.vx; d.y += d.vy;
        }
        ctx.globalAlpha = .45 + .5 * Math.abs(Math.sin(time / 900 + d.p));
        ctx.fillStyle = i % 5 ? "#f2c75c" : "#e8fff5";
        ctx.beginPath(); ctx.arc(d.x, d.y, d.free ? d.s * .8 : d.s, 0, 6.3); ctx.fill();
        if (i % 37 === 0) {
          ctx.globalAlpha *= .8; ctx.fillRect(d.x - 9, d.y - .4, 18, .8); ctx.fillRect(d.x - .4, d.y - 9, .8, 18);
        }
        if (d.free) free.push(d);
      });
      ctx.strokeStyle = "#8fd9bb"; ctx.lineWidth = .6;
      for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
        const q = Math.hypot(free[i].x - free[j].x, free[i].y - free[j].y);
        if (q < 105) { ctx.globalAlpha = (1 - q / 105) * .3; ctx.beginPath(); ctx.moveTo(free[i].x, free[i].y); ctx.lineTo(free[j].x, free[j].y); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }

    function frame(time) {
      if (visible) {
        clock += Math.min(time - (previous || time), 50);
        if (morph && clock > 4800) { clock = 0; shape = (shape + 1) % shapes.length; place(); }
        draw(time);
      }
      previous = time;
      requestAnimationFrame(frame);
    }

    addEventListener("resize", resize);
    addEventListener("pointermove", e => { const r = canvas.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
    canvas.parentElement.addEventListener("click", e => { if (morph && !e.target.closest("a")) { clock = 0; shape = (shape + 1) % shapes.length; place(); } });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
    resize();
    if (!REDUCE) requestAnimationFrame(frame);
  });
})();
