const API_URL = window.CTC_CONFIG?.API_URL || "";

let olympiads = [];

const tableBody = document.querySelector("#olympiadsTable tbody");
const mobileList = document.getElementById("mobileList");
const loading = document.getElementById("loading");
const errorBox = document.getElementById("error");
const searchInput = document.getElementById("searchInput");
const modal = document.getElementById("detailsModal");
const sortSelect = document.getElementById("sortSelect");

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[c]));
}

function formatDate(value) {
  if (!value) return "—";

  const [y, m, d] = value.split("-");

  return y && m && d
    ? `${d}/${m}/${y}`
    : value;
}

/* "10/02/2027 a 20/03/2027", "Até 20/03/2027" ou "A partir de 10/02/2027" */
function periodText(o) {
  const { registration_start: start, registration_deadline: end } = o;
  if (start && end) return `${formatDate(start)} a ${formatDate(end)}`;
  if (end) return `Até ${formatDate(end)}`;
  if (start) return `A partir de ${formatDate(start)}`;
  return "—";
}

function periodHtml(o) {
  const { registration_start: start, registration_deadline: end } = o;
  if (start && end) return `${formatDate(start)}<br>a ${formatDate(end)}`;
  return esc(periodText(o));
}

const daysUntil = date =>
  Math.round((Date.parse(date) - Date.parse(new Date().toLocaleDateString("sv-SE"))) / 864e5);

/* Situação do período: abre em breve, aberto, termina hoje ou encerrado */
function countdown(o) {
  if (o.status === "Encerrado") return "";
  const { registration_start: start, registration_deadline: end } = o;
  const plural = (n, one, many) => (n === 1 ? one : many.replace("{n}", n));

  if (start && daysUntil(start) > 0) {
    return `<small class="countdown">${plural(daysUntil(start), "abre amanhã", "abre em {n} dias")}</small>`;
  }
  if (!end) return "";
  const days = daysUntil(end);
  if (days < 0) return '<small class="countdown closed">inscrições encerradas</small>';
  return `<small class="countdown">${days === 0 ? "termina hoje" : plural(days, "falta 1 dia", "faltam {n} dias")}</small>`;
}

function render(items) {
  document.getElementById("empty").classList.toggle("hidden", items.length > 0);
  tableBody.innerHTML = items.map((o, i) => `
    <tr data-id="${o.id}" tabindex="0" style="--i:${i}">
      <td>
        <strong>${esc(o.acronym)}</strong>
      </td>

      <td>
        ${esc(o.name)}
      </td>

      <td>
        ${esc(o.area) || "—"}
      </td>

      <td>
        ${esc(o.modality) || "—"}
      </td>

      <td>
        ${esc(o.registration_method) || "—"}
      </td>

      <td>
        <span class="period">${periodHtml(o)}</span>
        ${countdown(o)}
      </td>

      <td>
        ${o.number_of_phases ?? "—"}
      </td>

      <td>
        <span class="status" data-s="${esc(o.status)}">
          ${esc(o.status) || "—"}
        </span>
      </td>
    </tr>
  `).join("");

  mobileList.innerHTML = items.map((o, i) => `
    <button class="mobile-item" data-id="${o.id}" style="--i:${i}">
      <strong>${esc(o.acronym)}</strong>

      <span>
        ${esc(o.area) || "—"} →
      </span>
    </button>
  `).join("");

  document.querySelectorAll("[data-id]").forEach(el => {
    el.addEventListener("click", () => {
      openDetails(Number(el.dataset.id));
    });
    el.addEventListener("keydown", e => {
      if (e.key === "Enter" && el.tagName === "TR") openDetails(Number(el.dataset.id));
    });
  });
}

function openDetails(id) {
  const o = olympiads.find(item => item.id === id);

  if (!o) return;

  document.getElementById("modalArea").textContent =
    o.area || "Oportunidade";

  document.getElementById("modalTitle").textContent =
    `${o.acronym} — ${o.name}`;

  const details = [
    ["Área", o.area],
    ["Modalidade", o.modality],
    ["Forma de inscrição", o.registration_method],
    ["Inscrições", periodText(o)],
    ["Número de fases", o.number_of_phases],
    ["Status", o.status],
    ["Observações", o.extra]
  ];

  document.getElementById("modalDetails").innerHTML = details
    .filter(([, value]) =>
      value !== null &&
      value !== undefined &&
      value !== ""
    )
    .map(([label, value]) => `
      <div class="detail${label === "Observações" ? " wide" : ""}">
        <small>${esc(label)}</small>
        <strong>${esc(value)}</strong>
      </div>
    `)
    .join("");

  const safe = url => (/^https?:\/\/\S+$/i.test(url || "") ? url : "");
  const links = [["Site da olimpíada", safe(o.official_url)], ["Regulamento", safe(o.rules_url)]]
    .filter(([, url]) => url)
    .map(([label, url]) => `<a class="button ${label === "Regulamento" ? "ghost" : "primary"}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    .join("");
  document.getElementById("modalLinks").innerHTML = links;

  const today = new Date().toLocaleDateString("sv-SE");
  document.getElementById("modalTimeline").innerHTML = Array.from({ length: 10 }, (_, i) => i + 1)
    .filter(n => o[`phase_${n}_date`])
    .map((n, i) => {
      const date = o[`phase_${n}_date`];
      return `<div class="step${date < today ? " done" : ""}" style="--i:${i}">Fase ${n}<strong>${esc(formatDate(date))}</strong></div>`;
    })
    .join("");

  modal.classList.remove("hidden");
  modal.querySelector(".modal-close").focus();
}

async function loadOlympiads() {
  if (!API_URL || API_URL.includes("SEU-WORKER-AQUI")) {
    loading.classList.add("hidden");
    errorBox.classList.remove("hidden");
    return;
  }

  try {
    const response = await fetch(
      `${API_URL}/api/olympiads`
    );

    if (!response.ok) {
      throw new Error("Não foi possível carregar os dados.");
    }

    const result = await response.json();

    /*
      O Worker retorna:

      {
        olympiads: [...]
      }

      Portanto, precisamos pegar somente o array.
    */
    if (!Array.isArray(result.olympiads)) {
      throw new Error("Formato de dados inválido.");
    }

    olympiads = result.olympiads;

    loading.classList.add("hidden");
    errorBox.classList.add("hidden");

    applyFilters();

  } catch (error) {
    console.error("Erro ao carregar olimpíadas:", error);

    loading.classList.add("hidden");
    errorBox.classList.remove("hidden");
  }
}

function applyFilters() {
  const term = searchInput.value.toLowerCase().trim();

  render(CTC_SORT.sort(
    olympiads.filter(o =>
      [o.acronym, o.name, o.area, o.modality, o.status]
        .some(value => String(value ?? "").toLowerCase().includes(term))
    ),
    sortSelect.value
  ));
}

CTC_SORT.fill(sortSelect, "olympiads");
sortSelect.addEventListener("change", applyFilters);
searchInput?.addEventListener("input", applyFilters);

loadOlympiads();
