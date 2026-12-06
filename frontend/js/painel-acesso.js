/* Abas do painel, materiais e acessos. Usa API, request() e esc() de painel.js */
const CATEGORY = { regimento: "Documento administrativo", processo: "Processo seletivo", estudo: "Material de preparação" };
const PERMISSION = { olympiads: "edita olimpíadas", olympiads_delete: "exclui olimpíadas", documents: "gerencia documentos", members: "gerencia integrantes", instagram: "gerencia o Instagram" };
const $ = id => document.getElementById(id);
let viewer, users = [];

function setupAccess(user) {
  viewer = user;
  const isAdmin = user.role === "admin";
  const tabs = [["olympiads", "Olimpíadas", true],
    ["documents", "Documentos", user.permissions.includes("documents")],
    ["members", "Integrantes", user.permissions.includes("members")],
    ["instagram", "Instagram", user.permissions.includes("instagram")],
    ["users", "Acessos", isAdmin]].filter(t => t[2]);

  $("adminTabs").innerHTML = tabs.map(([id, label]) => `<button type="button" class="chip" role="tab" data-tab="${id}">${label}</button>`).join("");
  const show = id => {
    document.querySelectorAll(".admin-view").forEach(v => v.classList.toggle("hidden", v.id !== `view-${id}`));
    $("adminTabs").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === id)));
    if (id === "documents") loadDocuments();
    if (id === "members") loadMembers();
    if (id === "instagram") loadInstagram();
    if (id === "users") loadUsers();
  };
  $("adminTabs").addEventListener("click", e => e.target.dataset.tab && show(e.target.dataset.tab));
  $("newOlympiadButton").classList.toggle("hidden", !user.permissions.includes("olympiads"));
  $("docCategory").innerHTML = Object.entries(CATEGORY)
    .filter(([key]) => key !== "estudo" || isAdmin)
    .map(([key, label]) => `<option value="${key}">${label}</option>`).join("");
  show("olympiads");
}

function say(id, text, ok = false) {
  $(id).textContent = text;
  $(id).classList.toggle("ok", ok);
}

const docSort = $("docAdminSort"), saveDocOrder = $("saveDocOrder");
CTC_SORT.fill(docSort, "documents");
let docsChanged = false;

function markDocs(changed) {
  docsChanged = changed;
  saveDocOrder.classList.toggle("hidden", !changed);
}

function renderDocuments() {
  const editable = d => d.category !== "estudo" || viewer.role === "admin";
  $("documentList").innerHTML = Object.entries(CATEGORY).map(([key, label]) => {
    const own = docs.filter(d => d.category === key);
    if (!own.length) return "";
    return `<h3 class="group-title">${label}</h3><ul class="rows">${own.map(d => `
      <li>
        <div><strong>${esc(d.title)}</strong><small>${esc(d.subtitle || "")}</small></div>
        <div>
          ${editable(d) ? orderButtons(d.id, d.title) : ""}
          ${d.file_name ? `<button type="button" class="admin-action" data-download="${d.id}" data-name="${esc(d.file_name)}">Baixar</button>` : ""}
          ${d.url?.startsWith("https://") ? `<a class="admin-action" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Abrir link</a>` : ""}
          ${editable(d) ? `<button type="button" class="admin-action delete" data-remove="${d.id}">Excluir</button>` : ""}
        </div>
      </li>`).join("")}</ul>`;
  }).join("") || '<ul class="rows"><li class="muted">Nenhum documento cadastrado.</li></ul>';
}

async function loadDocuments() {
  try {
    ({ documents: docs } = await request("/api/documents"));
    docSort.value = "manual";
    markDocs(false);
    renderDocuments();
  } catch (e) {
    say("documentMessage", e.message);
  }
}

docSort.addEventListener("change", () => {
  if (docSort.value === "manual") return loadDocuments();
  docs = CTC_SORT.sort(docs, docSort.value);
  renderDocuments();
  markDocs(true);
});

saveDocOrder.addEventListener("click", async () => {
  const ids = docs.filter(d => d.category !== "estudo" || viewer.role === "admin");
  if (await saveOrderOf("documents", ids, "documentMessage")) await loadDocuments();
});

$("documentList").addEventListener("click", async e => {
  const { download, remove, name, move, id } = e.target.dataset;
  try {
    if (move) {
      const item = docs.find(d => d.id === Number(id));
      const group = docs.filter(d => d.category === item.category);
      const target = group[group.indexOf(item) + Number(move)];
      if (target) {
        const a = docs.indexOf(item), b = docs.indexOf(target);
        [docs[a], docs[b]] = [docs[b], docs[a]];
        renderDocuments();
        markDocs(true);
      }
    }
    if (download) {
      const response = await fetch(`${API}/api/documents/${download}/file`, { credentials: "include" });
      if (!response.ok) throw new Error("Não foi possível baixar o arquivo.");
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await response.blob()), download: name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
    if (remove && confirm("Excluir este material?")) {
      await request(`/api/documents/${remove}`, { method: "DELETE" });
      await loadDocuments();
    }
  } catch (error) {
    say("documentMessage", error.message);
  }
});

$("documentForm").addEventListener("submit", async e => {
  e.preventDefault();
  const file = $("docFile").files[0];
  const url = $("docUrl").value.trim();
  if (!file && !url) return say("documentMessage", "Escolha um arquivo ou informe um link.");
  if (file && file.size > 5 * 1024 * 1024) return say("documentMessage", "O arquivo deve ter no máximo 5 MB.");
  const query = new URLSearchParams({ category: $("docCategory").value, title: $("docTitle").value, subtitle: $("docSubtitle").value, description: $("docDescription").value, url, file_name: file?.name || "" });
  const button = e.target.querySelector("[type=submit]");
  button.disabled = true;
  say("documentMessage", "Enviando...", true);
  try {
    await request(`/api/documents?${query}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file || undefined });
    e.target.reset();
    say("documentMessage", "Material cadastrado.", true);
    await loadDocuments();
  } catch (error) {
    say("documentMessage", error.message);
  } finally {
    button.disabled = false;
  }
});

function editUser(user) {
  $("userForm").reset();
  $("userId").value = user?.id || "";
  $("userFormTitle").textContent = user ? `Editar acesso de ${user.name}` : "Novo acesso";
  $("userName").value = user?.name || "";
  $("userEmail").value = user?.email || "";
  $("userName").disabled = $("userEmail").disabled = Boolean(user);
  $("userPassword").required = !user;
  $("userPasswordLabel").textContent = user ? "Nova senha (deixe vazio para manter)" : "Senha (mínimo de 12 caracteres)";
  $("userCancel").classList.toggle("hidden", !user);
  document.querySelectorAll('[name="permission"]').forEach(box => { box.checked = Boolean(user?.permissions.includes(box.value)); });
}

async function loadUsers() {
  try {
    ({ users } = await request("/api/users"));
    $("userList").innerHTML = users.map(u => `
      <li>
        <div><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small>
          <small>${u.role === "admin" ? "Administrador, acesso total" : u.permissions.map(p => PERMISSION[p]).join(", ") || "apenas consulta"}</small></div>
        <div>${u.role === "admin" ? "" : `<button type="button" class="admin-action" data-user="${u.id}">Editar</button><button type="button" class="admin-action delete" data-drop="${u.id}">Remover</button>`}</div>
      </li>`).join("");
  } catch (e) {
    say("userMessage", e.message);
  }
}

$("userList").addEventListener("click", async e => {
  const { user, drop } = e.target.dataset;
  if (user) {
    editUser(users.find(u => u.id === Number(user)));
    $("userForm").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  if (drop && confirm("Remover este acesso?")) {
    try {
      await request(`/api/users/${drop}`, { method: "DELETE" });
      editUser();
      await loadUsers();
    } catch (error) {
      say("userMessage", error.message);
    }
  }
});

$("userCancel").addEventListener("click", () => editUser());

$("userForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("userId").value;
  const body = {
    name: $("userName").value, email: $("userEmail").value, password: $("userPassword").value,
    permissions: [...document.querySelectorAll('[name="permission"]:checked')].map(box => box.value)
  };
  try {
    await request(id ? `/api/users/${id}` : "/api/users", { method: id ? "PUT" : "POST", body: JSON.stringify(body) });
    editUser();
    say("userMessage", id ? "Acesso atualizado." : "Acesso criado.", true);
    await loadUsers();
  } catch (error) {
    say("userMessage", error.message);
  }
});
