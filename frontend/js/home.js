/* Próximos prazos, lidos da API pública. Se falhar, a seção fica oculta. */
(async function () {
  const api = window.CTC_CONFIG?.API_URL;
  if (!api) return;
  try {
    const response = await fetch(`${api}/api/olympiads`);
    if (!response.ok) return;
    const { olympiads } = await response.json();
    const today = new Date().toLocaleDateString("sv-SE");
    const next = olympiads
      .filter(o => o.registration_deadline >= today && o.status !== "Encerrado")
      .slice(0, 4);
    if (!next.length) return;

    const list = document.getElementById("deadlineList");
    next.forEach(o => {
      const link = Object.assign(document.createElement("a"), { href: "olimpiadas.html" });
      [["strong", o.acronym], ["span", o.name], ["em", "até " + o.registration_deadline.split("-").reverse().join("/")]]
        .forEach(([tag, text]) => link.append(Object.assign(document.createElement(tag), { textContent: text })));
      list.append(link);
    });
    document.getElementById("nextDeadlines").classList.remove("hidden");
    window.ScrollTrigger?.refresh();
  } catch (error) {
    console.error("Erro ao carregar prazos:", error);
  }
})();
