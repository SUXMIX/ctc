/* Regimento e processos seletivos publicados. Se a API falhar, ficam os cartões padrão. */
(async function () {
  const api = window.CTC_CONFIG?.API_URL;
  try {
    const response = await fetch(`${api}/api/documents`);
    if (!response.ok) return;
    const documents = (await response.json()).documents.filter(d => d.category !== "estudo");
    if (!documents.length) return;

    const labels = { regimento: "Regimento", processo: "Processo seletivo" };
    const grid = document.getElementById("documentGrid");
    const el = (tag, props) => Object.assign(document.createElement(tag), props);
    grid.replaceChildren(...documents.map(d => {
      const card = el("article", { className: "document-card" });
      const links = el("p", { className: "pending" });
      if (d.file_name) links.append(el("a", { className: "text-link", href: `${api}/api/documents/${d.id}/file`, textContent: "Baixar arquivo" }), " ");
      if (d.url?.startsWith("https://")) links.append(el("a", { className: "text-link", href: d.url, target: "_blank", rel: "noopener noreferrer", textContent: "Abrir link" }));
      card.append(el("span", { className: "tag", textContent: labels[d.category] }), el("h2", { className: "display", textContent: d.title }), el("p", { textContent: d.description || "" }), links);
      return card;
    }));
  } catch (error) {
    console.error("Erro ao carregar documentos:", error);
  }
})();
