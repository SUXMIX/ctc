/* Integrantes agrupados por função, na ordem do comitê. */
(async function () {
  const api = window.CTC_CONFIG?.API_URL;
  const box = document.getElementById("memberGroups");
  const state = document.getElementById("membersState");
  if (!api) return;

  const GROUPS = [
    ["Presidência", ["Presidente"]],
    ["Vice-presidência", ["Vice-presidente"]],
    ["Comunicação", ["Comunicador", "Comunicadora"]],
    ["Pesquisa", ["Pesquisador", "Pesquisadora"]],
    ["Media design", ["Media designer"]],
    ["Secretaria", ["Secretário", "Secretária"]],
    ["Redação", ["Redator", "Redatora"]],
  ];
  const el = (tag, props = {}, ...children) => Object.assign(document.createElement(tag), props, { })
    && (node => (node.append(...children.filter(Boolean)), node))(Object.assign(document.createElement(tag), props));
  const initials = name => name.trim().split(/\s+/).filter(w => w.length > 2 || /^[A-ZÀ-Ý]/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join("");

  function card(m) {
    const photo = m.has_photo
      ? el("img", { src: `${api}/api/members/${m.id}/photo?v=${encodeURIComponent(m.updated_at)}`, alt: "", loading: "lazy", width: 160, height: 160 })
      : el("span", { className: "member-initials", textContent: initials(m.name), ariaHidden: "true" });
    return el("article", { className: "member-card" },
      el("div", { className: "member-photo" }, photo),
      el("h3", { textContent: m.name }),
      el("p", { className: "member-role", textContent: m.role }),
      m.bio ? el("p", { className: "member-bio", textContent: m.bio }) : null);
  }

  try {
    const response = await fetch(`${api}/api/members`);
    if (!response.ok) throw new Error("status " + response.status);
    const { members } = await response.json();
    if (!members.length) {
      state.textContent = "Os integrantes do comitê serão divulgados em breve.";
      return;
    }

    const sections = GROUPS.map(([title, roles]) => {
      const own = members.filter(m => roles.includes(m.role));
      if (!own.length) return null;
      return el("section", { className: "member-group" },
        el("h2", { className: "display", textContent: title }),
        el("div", { className: "member-grid" }, ...own.map(card)));
    }).filter(Boolean);

    box.replaceChildren(...sections);
    // os cartões nascem depois do main.js: revela os que já estão na tela
    if (window.gsap && window.ScrollTrigger && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.querySelectorAll(".member-card").forEach(node => {
        gsap.from(node, { opacity: 0, y: 50, duration: 1, ease: "expo.out", clearProps: "all", scrollTrigger: { trigger: node, start: "top 92%", once: true } });
      });
    }
    window.ScrollTrigger?.refresh();
  } catch (error) {
    console.error("Erro ao carregar integrantes:", error);
    state.textContent = "Não foi possível carregar os integrantes agora. Tente de novo mais tarde.";
    state.classList.add("error");
  }
})();
