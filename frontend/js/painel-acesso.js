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

/* Formulários ficam recolhidos: abrem em "+ Novo..." ou "Editar" e fecham ao salvar. */
const FORMS = ["documentForm", "memberForm", "instagramForm", "userForm"];
const openForm = (id, scroll = true) => {
  FORMS.forEach(f => $(f).classList.toggle("hidden", f !== id));
  if (scroll) $(id).scrollIntoView({ behavior: "smooth", block: "start" });
  $(id).querySelector("input:not([type=hidden]):not([disabled]),select")?.focus({ preventScroll: true });
};
const closeForm = id => $(id).classList.add("hidden");
document.addEventListener("click", e => {
  const open = e.target.closest("[data-open-form]");
  if (open) {
    const id = open.dataset.openForm;
    if (id === "userForm") { editUser(); loadUsers(); }
    if (id === "documentForm") editDocument();
    if (id === "memberForm") editMember();
    openForm(id);
  }
  if (e.target.closest("[data-close-form]")) {
    const form = e.target.closest("form");
    form.reset();
    if (form.id === "documentForm") editDocument();
    closeForm(form.id);
  }
});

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
    return `<h3 class="group-title">${label}</h3><ul class="rows" data-category="${key}">${own.map(d => `
      <li data-id="${d.id}">
        <div class="row-who">${editable(d) ? CTC_HANDLE(d.title) : ""}<span><strong>${esc(d.title)}</strong><small>${esc(docSummary(d))}</small></span></div>
        <div>
          ${editable(d) ? `<button type="button" class="admin-action" data-edit-doc="${d.id}">Editar</button><button type="button" class="admin-action delete" data-remove="${d.id}">Excluir</button>` : ""}
        </div>
      </li>`).join("")}</ul>`;
  }).join("") || '<ul class="rows"><li class="muted">Nenhum documento cadastrado.</li></ul>';
  document.querySelectorAll("#documentList ul[data-category]").forEach(list => CTC_DRAG(list, "li", ids => {
    const key = list.dataset.category;
    const queue = ids.map(id => docs.find(d => d.id === id));
    docs = docs.map(d => (d.category === key ? queue.shift() : d));
    saveDocs();
  }));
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

async function saveDocs() {
  const ids = docs.filter(d => d.category !== "estudo" || viewer.role === "admin").map(d => d.id);
  if (await saveOrderOf("documents", ids, "documentMessage")) await loadDocuments();
}
saveDocOrder.addEventListener("click", saveDocs);

$("documentList").addEventListener("click", async e => {
  const { download, remove, name } = e.target.dataset;
  try {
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

/* ---- cadastro e edição de documentos (vários arquivos e links) ---- */
const MAX_FILES = 10, MAX_LINKS = 10, MAX_BYTES = 5 * 1024 * 1024;
let pendingFiles = [], keepFiles = [], dropFiles = [];

const docSummary = d => {
  const parts = [d.files?.length && `${d.files.length} ${d.files.length === 1 ? "arquivo" : "arquivos"}`, d.links?.length && `${d.links.length} ${d.links.length === 1 ? "link" : "links"}`].filter(Boolean);
  return [d.subtitle, parts.join(" e ")].filter(Boolean).join(" · ");
};
const kb = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function addLinkRow(link = {}) {
  const rows = $("docLinks");
  if (rows.children.length >= MAX_LINKS) return say("documentMessage", `Use no máximo ${MAX_LINKS} links.`);
  const row = document.createElement("div");
  row.className = "link-row";
  row.innerHTML = `<input class="link-label" placeholder="Texto do botão (ex.: Edital)" maxlength="80" aria-label="Texto do botão" value="${esc(link.label || "")}">
    <input class="link-url" type="url" placeholder="https://..." aria-label="Endereço do link" value="${esc(link.url || "")}">
    <button type="button" class="admin-action delete" aria-label="Remover link">×</button>`;
  row.querySelector("button").addEventListener("click", () => row.remove());
  rows.append(row);
}

function renderFiles() {
  $("docExisting").innerHTML = keepFiles.map(f => `<li><span>${esc(f.name)} <small>${kb(f.size)}</small></span><button type="button" class="admin-action delete" data-drop-file="${f.id}" aria-label="Remover ${esc(f.name)}">×</button></li>`).join("");
  $("docPending").innerHTML = pendingFiles.map((f, i) => `<li class="new"><span>${esc(f.name)} <small>${kb(f.size)} · novo</small></span><button type="button" class="admin-action delete" data-drop-new="${i}" aria-label="Remover ${esc(f.name)}">×</button></li>`).join("");
}

function editDocument(d) {
  $("documentForm").reset();
  $("docId").value = d?.id || "";
  $("docFormTitle").textContent = d ? `Editar ${d.title}` : "Novo documento";
  $("docCategory").value = d?.category || $("docCategory").options[0]?.value;
  $("docCategory").disabled = Boolean(d);
  $("docTitle").value = d?.title || "";
  $("docSubtitle").value = d?.subtitle || "";
  $("docDescription").value = d?.description || "";
  keepFiles = [...(d?.files || [])];
  dropFiles = [];
  pendingFiles = [];
  $("docLinks").replaceChildren();
  (d?.links?.length ? d.links : []).forEach(addLinkRow);
  renderFiles();
}

$("addLink").addEventListener("click", () => addLinkRow());

$("docFile").addEventListener("change", e => {
  for (const file of e.target.files) {
    if (file.size > MAX_BYTES) { say("documentMessage", `${file.name} passa de 5 MB.`); continue; }
    if (keepFiles.length + pendingFiles.length >= MAX_FILES) { say("documentMessage", `Use no máximo ${MAX_FILES} arquivos.`); break; }
    pendingFiles.push(file);
  }
  e.target.value = "";
  renderFiles();
});

$("documentForm").addEventListener("click", e => {
  const { dropFile, dropNew } = e.target.dataset;
  if (dropFile) {
    dropFiles.push(Number(dropFile));
    keepFiles = keepFiles.filter(f => f.id !== Number(dropFile));
  }
  if (dropNew) pendingFiles.splice(Number(dropNew), 1);
  if (dropFile || dropNew) renderFiles();
});

$("documentForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("docId").value;
  const links = [...document.querySelectorAll("#docLinks .link-row")]
    .map(row => ({ label: row.querySelector(".link-label").value.trim(), url: row.querySelector(".link-url").value.trim() }))
    .filter(l => l.url);
  if (!id && !pendingFiles.length && !links.length) return say("documentMessage", "Adicione pelo menos um arquivo ou um link.");
  const button = $("docSubmit");
  button.disabled = true;
  let docId = id, sent = 0;
  try {
    say("documentMessage", "Salvando...", true);
    const fields = { title: $("docTitle").value, subtitle: $("docSubtitle").value, description: $("docDescription").value, links };
    if (id) await request(`/api/documents/${id}`, { method: "PUT", body: JSON.stringify(fields) });
    else ({ id: docId } = await request("/api/documents", { method: "POST", body: JSON.stringify({ ...fields, category: $("docCategory").value }) }));
    for (const fileId of dropFiles) await request(`/api/documents/${docId}/files/${fileId}`, { method: "DELETE" });
    for (const file of pendingFiles) {
      say("documentMessage", `Enviando arquivo ${sent + 1} de ${pendingFiles.length}...`, true);
      await request(`/api/documents/${docId}/files?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
      sent++;
    }
    editDocument();
    closeForm("documentForm");
    say("documentMessage", id ? "Documento atualizado." : "Documento cadastrado.", true);
  } catch (error) {
    say("documentMessage", `${error.message}${docId ? " O documento foi salvo; abra Editar para tentar de novo." : ""}`);
  } finally {
    button.disabled = false;
    await loadDocuments();
  }
});

$("documentList").addEventListener("click", async e => {
  const { remove, editDoc } = e.target.dataset;
  try {
    if (editDoc) {
      editDocument(docs.find(d => d.id === Number(editDoc)));
      openForm("documentForm");
    }
    if (remove && confirm("Excluir este material com todos os arquivos e links?")) {
      await request(`/api/documents/${remove}`, { method: "DELETE" });
      await loadDocuments();
    }
  } catch (error) {
    say("documentMessage", error.message);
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
  document.querySelectorAll('[name="permission"]').forEach(box => { box.checked = Boolean(user?.permissions.includes(box.value)); });
}

async function loadUsers(attempt = 1) {
  const list = $("userList");
  if (!users.length) list.innerHTML = '<li class="muted">Carregando acessos...</li>';
  try {
    ({ users } = await request("/api/users"));
    list.innerHTML = users.map(u => `
      <li>
        <div><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small>
          <small>${u.role === "admin" ? "Administrador, acesso total" : (u.permissions || []).map(p => PERMISSION[p] || p).join(", ") || "apenas consulta"}</small></div>
        <div>${u.role === "admin" ? "" : `<button type="button" class="admin-action" data-user="${u.id}">Editar</button><button type="button" class="admin-action delete" data-drop="${u.id}">Remover</button>`}</div>
      </li>`).join("") || '<li class="muted">Nenhum acesso cadastrado.</li>';
  } catch (e) {
    if (attempt < 3) return setTimeout(() => loadUsers(attempt + 1), 700 * attempt);
    list.innerHTML = `<li class="muted"><span>Não foi possível carregar os acessos: ${esc(e.message)}</span><button type="button" class="admin-action" data-reload-users>Tentar de novo</button></li>`;
    say("userMessage", e.message);
  }
}

$("userList").addEventListener("click", async e => {
  if (e.target.dataset.reloadUsers !== undefined) return loadUsers();
  const { user, drop } = e.target.dataset;
  if (user) {
    editUser(users.find(u => u.id === Number(user)));
    openForm("userForm");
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
    closeForm("userForm");
    say("userMessage", id ? "Acesso atualizado." : "Acesso criado.", true);
    await loadUsers();
  } catch (error) {
    say("userMessage", error.message);
  }
});
