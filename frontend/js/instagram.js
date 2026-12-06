/* Últimas postagens do @ifba.ctc (incorporadas pelo Instagram, carregadas só ao se aproximar). */
(async function () {
  const api = window.CTC_CONFIG?.API_URL;
  const section = document.getElementById("instagram");
  const track = document.getElementById("instaTrack");
  if (!api || !track) return;

  const profile = "https://www.instagram.com/ifba.ctc/";
  const cta = () => {
    const a = Object.assign(document.createElement("a"), { className: "insta-card insta-cta", href: profile, target: "_blank", rel: "noopener noreferrer" });
    a.innerHTML = '<span class="display">Siga o CTC</span><small>Novidades, resultados e bastidores no Instagram</small>';
    return a;
  };

  let posts = [];
  try {
    const response = await fetch(`${api}/api/instagram`);
    if (response.ok) ({ posts } = await response.json());
  } catch (error) {
    console.error("Erro ao carregar postagens:", error);
  }

  if (!posts.length) {
    track.replaceChildren(cta());
    return;
  }

  const cards = posts.slice(0, 6).map(post => {
    const card = document.createElement("article");
    card.className = "insta-card";
    const frame = document.createElement("div");
    frame.className = "insta-frame";
    frame.dataset.src = `https://www.instagram.com/${post.kind === "reel" ? "reel" : "p"}/${post.code}/embed/`;
    const link = Object.assign(document.createElement("a"), { className: "insta-open", href: post.url, target: "_blank", rel: "noopener noreferrer", textContent: "Abrir no Instagram" });
    card.append(frame, link);
    return card;
  });
  track.replaceChildren(...cards, cta());

  const load = frame => {
    if (frame.firstChild) return;
    frame.append(Object.assign(document.createElement("iframe"), {
      src: frame.dataset.src, title: "Postagem do Instagram do CTC", loading: "lazy", allowTransparency: true,
      referrerPolicy: "strict-origin-when-cross-origin",
    }));
  };
  const frames = track.querySelectorAll(".insta-frame");
  if (!("IntersectionObserver" in window)) return frames.forEach(load);
  const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { load(e.target); io.unobserve(e.target); } }), { rootMargin: "300px" });
  frames.forEach(f => io.observe(f));
})();
