/* Materiais cadastrados no painel, mostrados como abas que abrem dentro de cada grupo.
   Se a API falhar, ficam os cartões com "Arquivo ainda não cadastrado". */
(async function () {
  const api = window.CTC_CONFIG?.API_URL;
  if (!api) return;

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const kind = name => ({ pdf: "PDF", doc: "Word", docx: "Word", xlsx: "Planilha", pptx: "Apresentação", png: "Imagem", jpg: "Imagem", jpeg: "Imagem", zip: "Pasta compactada" })[name?.split(".").pop().toLowerCase()] || "Arquivo";
  const size = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const date = text => (text || "").slice(0, 10).split("-").reverse().join("/");

  function item(d, group) {
    const hasFile = Boolean(d.file_name);
    const hasLink = /^https:\/\//i.test(d.url || "");
    const subtitle = d.subtitle || (hasFile ? `${kind(d.file_name)}, ${size(d.size)}` : "Link externo");
    const id = `doc-${d.id}`;

    const head = el("button", { type: "button", className: "doc-head", id: `${id}-tab` },
      el("span", {}, el("span", { className: "doc-title", textContent: d.title }), el("span", { className: "doc-sub", textContent: subtitle })),
      el("span", { className: "doc-icon", ariaHidden: "true" }));
    head.setAttribute("aria-expanded", "false");
    head.setAttribute("aria-controls", `${id}-panel`);

    const meta = [hasFile && kind(d.file_name), hasFile && size(d.size), hasLink && !hasFile && "Link externo", date(d.created_at) && `Publicado em ${date(d.created_at)}`].filter(Boolean);
    const actions = el("div", { className: "doc-actions" });
    if (hasFile) actions.append(el("a", { className: "button primary", href: `${api}/api/documents/${d.id}/file`, textContent: "Baixar arquivo" }));
    if (hasLink) actions.append(el("a", { className: "button ghost", href: d.url, target: "_blank", rel: "noopener noreferrer", textContent: "Abrir link" }));

    const inner = el("div", { className: "doc-inner" },
      d.description ? el("p", { className: "doc-text", textContent: d.description }) : null,
      el("ul", { className: "doc-meta" }, ...meta.map(text => el("li", { textContent: text }))),
      actions);
    const panel = el("div", { className: "doc-body", id: `${id}-panel`, role: "region" }, el("div", {}, inner));
    panel.setAttribute("aria-labelledby", `${id}-tab`);

    const node = el("div", { className: "doc-item" }, head, panel);
    head.addEventListener("click", () => {
      const open = !node.classList.contains("open");
      group.querySelectorAll(".doc-item.open").forEach(other => {
        other.classList.remove("open");
        other.querySelector(".doc-head").setAttribute("aria-expanded", "false");
      });
      node.classList.toggle("open", open);
      head.setAttribute("aria-expanded", String(open));
      if (open) setTimeout(() => window.ScrollTrigger?.refresh(), 600);
    });
    return node;
  }

  const select = document.getElementById("docSort");
  CTC_SORT.fill(select, "documents");
  let documents = [];

  function render() {
    document.querySelectorAll(".document-card[data-category]").forEach(card => {
      const own = CTC_SORT.sort(documents.filter(d => d.category === card.dataset.category), select.value);
      if (!own.length) return;
      const list = card.querySelector(".doc-list");
      list.replaceChildren(...own.map(d => item(d, list)));
    });
  }

  select.addEventListener("change", render);

  try {
    const response = await fetch(`${api}/api/documents`);
    if (!response.ok) return;
    ({ documents } = await response.json());
    render();
  } catch (error) {
    console.error("Erro ao carregar documentos:", error);
  }
})();
