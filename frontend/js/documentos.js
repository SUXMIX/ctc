/* Documentos: cada material é uma linha que abre numa janela, com visualização dos arquivos e links. */
(async function () {
  const api = window.CTC_CONFIG?.API_URL;
  if (!api) return;

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const ext = name => (name || "").split(".").pop().toLowerCase();
  const KIND = { pdf: "PDF", doc: "Word", docx: "Word", xlsx: "Planilha", pptx: "Apresentação", png: "Imagem", jpg: "Imagem", jpeg: "Imagem", zip: "Pasta compactada" };
  const size = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const date = text => (text || "").slice(0, 10).split("-").reverse().join("/");
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const LABEL = { regimento: "Documento administrativo", processo: "Processo seletivo", estudo: "Material de preparação" };
  const PER_CARD = 6;

  const fileUrl = (doc, file, inline) => `${api}/api/documents/${doc.id}/files/${file.id}${inline ? "?inline=1" : ""}`;
  const normal = text => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  /* ---------- lista ---------- */
  const select = document.getElementById("docSort");
  const search = document.getElementById("docSearch");
  CTC_SORT.fill(select, "documents");
  let documents = [];
  const expanded = new Set();

  function row(d) {
    const counts = [d.files.length && plural(d.files.length, "arquivo", "arquivos"), d.links.length && plural(d.links.length, "link", "links")].filter(Boolean).join(" e ");
    const button = el("button", { type: "button", className: "doc-head" },
      el("span", {}, el("span", { className: "doc-title", textContent: d.title }),
        el("span", { className: "doc-sub", textContent: [d.subtitle, counts].filter(Boolean).join(" · ") })),
      el("span", { className: "doc-go", ariaHidden: "true", textContent: "↗" }));
    button.addEventListener("click", () => openDoc(d, button));
    return el("div", { className: "doc-item" }, button);
  }

  function render() {
    const q = normal(search.value.trim());
    let found = 0;
    document.querySelectorAll(".document-card[data-category]").forEach(card => {
      const key = card.dataset.category;
      let own = documents.filter(d => d.category === key && (!q || normal(`${d.title} ${d.subtitle} ${d.description}`).includes(q)));
      own = CTC_SORT.sort(own, select.value);
      const list = card.querySelector(".doc-list");
      found += own.length;
      card.hidden = Boolean(q) && !own.length;
      if (!documents.some(d => d.category === key) || card.hidden) return;
      const open = expanded.has(key) || q;
      const shown = open ? own : own.slice(0, PER_CARD);
      const nodes = shown.map(row);
      if (own.length > PER_CARD && !q) {
        const more = el("button", { type: "button", className: "doc-more", textContent: open ? "Mostrar menos" : `Mostrar mais ${own.length - PER_CARD}` });
        more.addEventListener("click", () => { expanded.has(key) ? expanded.delete(key) : expanded.add(key); render(); window.ScrollTrigger?.refresh(); });
        nodes.push(more);
      }
      list.replaceChildren(...nodes);
    });
    const empty = document.getElementById("docEmpty");
    empty.classList.toggle("hidden", !q || found > 0);
    empty.textContent = `Nenhum documento encontrado para "${search.value.trim()}".`;
    window.ScrollTrigger?.refresh();
  }

  select.addEventListener("change", render);
  search.addEventListener("input", render);

  /* ---------- janela ---------- */
  const modal = document.getElementById("docModal");
  const body = document.getElementById("docModalBody");
  let opener = null;

  function closeDoc() {
    modal.classList.add("hidden");
    body.replaceChildren();
    document.body.classList.remove("modal-open");
    opener?.focus();
  }
  modal.querySelectorAll("[data-close-modal]").forEach(node => node.addEventListener("click", closeDoc));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.classList.contains("hidden")) closeDoc(); });

  const openUrl = (doc, file) => {
    const type = ext(file.name);
    if (["pdf", "png", "jpg", "jpeg"].includes(type)) return fileUrl(doc, file, true);
    if (["doc", "docx", "xlsx", "pptx"].includes(type)) return `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(fileUrl(doc, file))}`;
    return fileUrl(doc, file);
  };
  const previewable = file => ["pdf", "png", "jpg", "jpeg", "doc", "docx", "xlsx", "pptx"].includes(ext(file.name));

  function showFile(doc, file, viewer, rows) {
    rows.forEach(r => r.classList.toggle("active", Number(r.dataset.file) === file.id));
    const type = ext(file.name);
    const direct = fileUrl(doc, file, true);
    const head = el("div", { className: "viewer-head" }, el("strong", { textContent: file.name }));
    let view;
    if (["png", "jpg", "jpeg"].includes(type)) {
      view = el("img", { className: "viewer-image", src: direct, alt: file.name });
    } else if (type === "pdf" && navigator.pdfViewerEnabled !== false) {
      view = el("iframe", { className: "viewer-frame", src: direct, title: file.name });
    } else if (["doc", "docx", "xlsx", "pptx"].includes(type)) {
      view = el("iframe", { className: "viewer-frame", src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl(doc, file))}`, title: file.name });
    } else {
      // sem visualização possível (PDF no celular, zip...): só fica o botão da linha do arquivo
      viewer.hidden = true;
      viewer.replaceChildren();
      return;
    }
    viewer.hidden = false;
    const note = ["doc", "docx", "xlsx", "pptx"].includes(type)
      ? el("p", { className: "viewer-note small", textContent: "Se a visualização não carregar, use o botão \"Abrir\" do arquivo." }) : null;
    viewer.replaceChildren(...[head, view, note].filter(Boolean));
  }

  function openDoc(doc, from) {
    opener = from;
    const parts = [];
    parts.push(el("span", { className: "tag", textContent: LABEL[doc.category] || "Documento" }));
    parts.push(el("h2", { id: "docModalTitle", textContent: doc.title }));
    if (doc.subtitle) parts.push(el("p", { className: "doc-modal-sub", textContent: doc.subtitle }));
    if (doc.description) parts.push(el("p", { className: "doc-text", textContent: doc.description }));
    const published = date(doc.created_at);
    if (published) parts.push(el("p", { className: "doc-published", textContent: `Publicado em ${published}` }));

    const viewer = el("div", { className: "viewer" });
    if (doc.files.length) {
      const rows = doc.files.map(file => {
        const r = el("div", { className: "file-row" });
        r.dataset.file = file.id;
        const pick = el("button", { type: "button", className: "file-pick" },
          el("span", { className: "file-type", textContent: KIND[ext(file.name)] || "Arquivo" }),
          el("span", { className: "file-name", textContent: file.name }),
          el("small", { textContent: size(file.size) }));
        pick.addEventListener("click", () => showFile(doc, file, viewer, rows));
        r.append(pick, el("a", { className: "button ghost", href: openUrl(doc, file), target: "_blank", rel: "noopener noreferrer", textContent: ext(file.name) === "pdf" ? "Abrir PDF" : "Abrir arquivo" }));
        return r;
      });
      parts.push(el("h3", { className: "doc-section", textContent: plural(doc.files.length, "arquivo", "arquivos") }), el("div", { className: "file-rows" }, ...rows), viewer);
      const first = doc.files.find(previewable) || doc.files[0];
      showFile(doc, first, viewer, rows);
    }
    if (doc.links.length) {
      parts.push(el("h3", { className: "doc-section", textContent: plural(doc.links.length, "link", "links") }),
        el("div", { className: "modal-links" }, ...doc.links.map((l, i) => {
          let host = "";
          try { host = new URL(l.url).hostname.replace(/^www\./, ""); } catch (_) {}
          return el("a", { className: `button ${i ? "ghost" : "primary"}`, href: l.url, target: "_blank", rel: "noopener noreferrer", textContent: l.label || host || "Abrir link" });
        })));
    }
    body.replaceChildren(...parts);
    modal.classList.remove("hidden");
    document.body.classList.add("modal-open");
    modal.querySelector(".modal-close").focus();
  }

  try {
    const response = await fetch(`${api}/api/documents`);
    if (!response.ok) return;
    ({ documents } = await response.json());
    render();
  } catch (error) {
    console.error("Erro ao carregar documentos:", error);
  }
})();
