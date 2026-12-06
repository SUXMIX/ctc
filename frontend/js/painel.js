const API = window.CTC_CONFIG?.API_URL || "";

const tbody = document.querySelector("#adminTable tbody");
const modalEditor = document.getElementById("editorModal");
const form = document.getElementById("olympiadForm");
const message = document.getElementById("adminMessage");

let data = [];
let currentUser = null;
const allowed = permission => currentUser?.permissions.includes(permission);

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[c]));
}

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(body.error || "Erro na requisição");
  }

  return body;
}

async function init() {
  if (!API || API.includes("SEU-WORKER-AQUI")) {
    message.textContent =
      "Configure API_URL em js/config.js para usar o painel.";
    return;
  }

  try {
    const me = await request("/api/me");

    if (!me.authenticated) {
      window.location.href = "login.html";
      return;
    }

    document.getElementById("userGreeting").textContent =
      `${me.user.name}, ${me.user.role === "admin" ? "administrador" : "membro"}`;

    currentUser = me.user;
    // Backend antigo não envia permissões
    currentUser.permissions ??= currentUser.role === "admin" ? ["olympiads", "olympiads_delete", "documents"] : [];

    await load();
    setupAccess(currentUser);

  } catch (e) {
    message.textContent = e.message;
  }
}

async function load() {
  try {
    const response = await request("/api/olympiads");

    // A API retorna { olympiads: [...] }
    if (!Array.isArray(response.olympiads)) {
      throw new Error("A API retornou um formato de dados inválido.");
    }

    data = response.olympiads;

    renderTable();

  } catch (e) {
    data = [];
    tbody.innerHTML = "";
    message.textContent = e.message;
  }
}

function renderTable() {
  if (!data.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center;">
          Nenhuma olimpíada cadastrada.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = data.map(o => `
    <tr>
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
        ${esc(o.status) || "—"}
      </td>

      <td>
        ${allowed("olympiads") ? `<button class="admin-action move" data-move="-1" data-id="${o.id}" aria-label="Subir ${esc(o.acronym)}">▲</button><button class="admin-action move" data-move="1" data-id="${o.id}" aria-label="Descer ${esc(o.acronym)}">▼</button>` : ""}
        ${allowed("olympiads") ? `<button class="admin-action" data-edit="${o.id}">Editar</button>` : ""}

        ${allowed("olympiads_delete") ? `<button class="admin-action delete" data-delete="${o.id}">Excluir</button>` : ""}
      </td>
    </tr>
  `).join("");

  tbody.querySelectorAll("[data-edit]").forEach(button => {
    button.addEventListener("click", () => {
      openEditor(Number(button.dataset.edit));
    });
  });

  tbody.querySelectorAll("[data-move]").forEach(button => {
    button.addEventListener("click", () => moveOlympiad(Number(button.dataset.id), Number(button.dataset.move)));
  });

  tbody.querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", () => {
      remove(Number(button.dataset.delete));
    });
  });
}

function fill(id) {
  const olympiad = data.find(item => item.id === id);

  const fields = [
    "acronym",
    "name",
    "area",
    "modality",
    "registration_method",
    "registration_start",
    "registration_deadline",
    "number_of_phases",
    "status",
    "phase_1_date",
    "phase_2_date",
    "phase_3_date",
    "phase_4_date",
    "phase_5_date",
    "phase_6_date",
    "phase_7_date",
    "phase_8_date",
    "phase_9_date",
    "phase_10_date",
    "official_url",
    "rules_url",
    "extra"
  ];

  document.getElementById("editId").value =
    olympiad?.id || "";

  fields.forEach(field => {
    const element = document.getElementById(field);

    if (element) {
      element.value = olympiad?.[field] ?? "";
    }
  });
}

/* Mostra só as datas das fases existentes e limpa as excedentes */
function updatePhaseFields() {
  const count = Number(document.getElementById("number_of_phases").value) || 0;

  for (let i = 1; i <= 10; i++) {
    const visible = i <= count;
    document.getElementById(`phase${i}Field`).classList.toggle("hidden", !visible);
    if (!visible) document.getElementById(`phase_${i}_date`).value = "";
  }
}

document
  .getElementById("number_of_phases")
  ?.addEventListener("input", updatePhaseFields);

function openEditor(id = null) {
  document.getElementById("editorTitle").textContent =
    id ? "Editar olimpíada" : "Nova olimpíada";

  fill(id);
  updatePhaseFields();

  modalEditor.classList.remove("hidden");
}

async function remove(id) {
  if (!confirm("Excluir esta olimpíada?")) {
    return;
  }

  try {
    await request(`/api/olympiads/${id}`, {
      method: "DELETE"
    });

    message.textContent = "Olimpíada excluída com sucesso.";

    await load();

  } catch (e) {
    message.textContent = e.message;
  }
}

document
  .getElementById("newOlympiadButton")
  ?.addEventListener("click", () => {
    openEditor();
  });

document
  .getElementById("logoutButton")
  ?.addEventListener("click", async () => {

    if (!API || API.includes("SEU-WORKER-AQUI")) {
      return;
    }

    await request("/api/logout", {
      method: "POST"
    }).catch(() => {});

    window.location.href = "login.html";
  });

form?.addEventListener("submit", async event => {
  event.preventDefault();

  const id = document.getElementById("editId").value;

  const fields = [
    "acronym",
    "name",
    "area",
    "modality",
    "registration_method",
    "registration_start",
    "registration_deadline",
    "number_of_phases",
    "status",
    "phase_1_date",
    "phase_2_date",
    "phase_3_date",
    "phase_4_date",
    "phase_5_date",
    "phase_6_date",
    "phase_7_date",
    "phase_8_date",
    "phase_9_date",
    "phase_10_date",
    "official_url",
    "rules_url",
    "extra"
  ];

  const payload = {};

  fields.forEach(field => {
    const element = document.getElementById(field);

    if (!element) {
      return;
    }

    const value = element.value;

    payload[field] =
      field === "number_of_phases" && value !== ""
        ? Number(value)
        : value;
  });

  try {
    await request(
      id
        ? `/api/olympiads/${id}`
        : "/api/olympiads",
      {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload)
      }
    );

    modalEditor.classList.add("hidden");

    message.textContent =
      id
        ? "Olimpíada atualizada com sucesso."
        : "Olimpíada criada com sucesso.";

    await load();

  } catch (e) {
    message.textContent = e.message;
  }
});

init();

document.querySelectorAll("[data-close-editor]").forEach(el =>
  el.addEventListener("click", () => modalEditor.classList.add("hidden"))
);
document.addEventListener("keydown", e => {
  if (e.key === "Escape") modalEditor.classList.add("hidden");
});


/* ---- ordem das olimpíadas ---- */
const adminSort = document.getElementById("adminSort");
const saveOrder = document.getElementById("saveOrderButton");
CTC_SORT.fill(adminSort, "olympiads");

function orderChanged() {
  saveOrder.classList.toggle("hidden", !allowed("olympiads"));
}

adminSort.addEventListener("change", () => {
  if (adminSort.value === "manual") return load();
  data = CTC_SORT.sort(data, adminSort.value);
  renderTable();
  orderChanged();
});

function moveOlympiad(id, step) {
  const from = data.findIndex(o => o.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= data.length) return;
  [data[from], data[to]] = [data[to], data[from]];
  renderTable();
  orderChanged();
}

saveOrder.addEventListener("click", async () => {
  try {
    await request("/api/olympiads/order", { method: "PUT", body: JSON.stringify({ ids: data.map(o => o.id) }) });
    adminSort.value = "manual";
    saveOrder.classList.add("hidden");
    message.textContent = "Ordem salva. O site já mostra as olimpíadas nessa sequência.";
    message.classList.add("ok");
  } catch (e) {
    message.textContent = e.message;
    message.classList.remove("ok");
  }
});
