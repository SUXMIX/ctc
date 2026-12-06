const API_URL = window.CTC_CONFIG?.API_URL || "";

let olympiads = [];

const tableBody = document.querySelector("#olympiadsTable tbody");
const mobileList = document.getElementById("mobileList");
const loading = document.getElementById("loading");
const errorBox = document.getElementById("error");
const searchInput = document.getElementById("searchInput");
const modal = document.getElementById("detailsModal");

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

/* Dias até o prazo (null se não houver prazo, já tiver passado ou estiver encerrada) */
function countdown(o) {
  if (!o.registration_deadline || o.status === "Encerrado") return "";
  const today = new Date().toLocaleDateString("sv-SE");
  const days = Math.round((Date.parse(o.registration_deadline) - Date.parse(today)) / 864e5);
  if (!(days >= 0)) return "";
  const text = days === 0 ? "termina hoje" : days === 1 ? "falta 1 dia" : `faltam ${days} dias`;
  return `<small class="countdown">${text}</small>`;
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
        ${formatDate(o.registration_deadline)}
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
    ["Prazo de inscrição", formatDate(o.registration_deadline)],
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

    renderFilters();
    render(olympiads);

  } catch (error) {
    console.error("Erro ao carregar olimpíadas:", error);

    loading.classList.add("hidden");
    errorBox.classList.remove("hidden");
  }
}

let activeArea = "";

function applyFilters() {
  const term = searchInput.value.toLowerCase().trim();

  render(olympiads.filter(o =>
    (!activeArea || o.area === activeArea) &&
    [o.acronym, o.name, o.area, o.modality, o.status]
      .some(value => String(value ?? "").toLowerCase().includes(term))
  ));
}

function renderFilters() {
  const box = document.getElementById("areaFilters");
  const areas = [...new Set(olympiads.map(o => o.area).filter(Boolean))].sort();

  box.innerHTML = ["", ...areas].map(area =>
    `<button type="button" class="chip" data-area="${esc(area)}" aria-pressed="${area === activeArea}">${esc(area) || "Todas"}</button>`
  ).join("");

  box.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      activeArea = chip.dataset.area;
      box.querySelectorAll(".chip").forEach(c => c.setAttribute("aria-pressed", String(c === chip)));
      applyFilters();
    });
  });
}

searchInput?.addEventListener("input", applyFilters);

loadOlympiads();
