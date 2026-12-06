/* Painel: integrantes, postagens do Instagram e ordem dos documentos. */
const MEMBER_ROLES = ["Presidente", "Vice-presidente", "Comunicador", "Comunicadora", "Pesquisador", "Pesquisadora", "Media designer", "Secretário", "Secretária", "Redator", "Redatora"];
let members = [], posts = [], docs = [];

const moveIn = (list, id, step) => {
  const from = list.findIndex(x => x.id === id), to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return false;
  [list[from], list[to]] = [list[to], list[from]];
  return true;
};
const orderButtons = (id, name) => `<button type="button" class="admin-action move" data-move="-1" data-id="${id}" aria-label="Subir ${esc(name)}">▲</button><button type="button" class="admin-action move" data-move="1" data-id="${id}" aria-label="Descer ${esc(name)}">▼</button>`;

async function saveOrderOf(table, list, messageId) {
  try {
    await request(`/api/${table}/order`, { method: "PUT", body: JSON.stringify({ ids: list.map(x => x.id) }) });
    say(messageId, "Ordem salva.", true);
    return true;
  } catch (e) {
    say(messageId, e.message);
    return false;
  }
}

/* ---------- integrantes ---------- */
$("memberRole").innerHTML = MEMBER_ROLES.map(r => `<option>${r}</option>`).join("");

function squarePhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const side = Math.min(img.width, img.height), size = Math.min(600, side);
      const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
      canvas.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Não foi possível preparar a foto."))), "image/jpeg", 0.88);
    };
    img.onerror = () => reject(new Error("Não foi possível ler essa imagem."));
    img.src = url;
  });
}

function editMember(m) {
  $("memberForm").reset();
  $("memberId").value = m?.id || "";
  $("memberFormTitle").textContent = m ? `Editar ${m.name}` : "Novo integrante";
  $("memberName").value = m?.name || "";
  $("memberRole").value = m?.role || MEMBER_ROLES[0];
  $("memberBio").value = m?.bio || "";
  $("memberCancel").classList.toggle("hidden", !m);
  $("removePhotoLabel").classList.toggle("hidden", !m?.has_photo);
}

async function loadMembers() {
  try {
    ({ members } = await request("/api/members"));
    $("memberList").innerHTML = members.map(m => `
      <li>
        <div class="row-who">${m.has_photo ? `<img class="thumb" alt="" src="${API}/api/members/${m.id}/photo?v=${encodeURIComponent(m.updated_at)}">` : '<span class="thumb empty"></span>'}
          <span><strong>${esc(m.name)}</strong><small>${esc(m.role)}</small></span></div>
        <div>${orderButtons(m.id, m.name)}<button type="button" class="admin-action" data-edit-member="${m.id}">Editar</button><button type="button" class="admin-action delete" data-drop-member="${m.id}">Remover</button></div>
      </li>`).join("") || '<li class="muted">Nenhum integrante cadastrado.</li>';
  } catch (e) {
    say("memberMessage", e.message);
  }
}

$("memberList").addEventListener("click", async e => {
  const d = e.target.dataset;
  if (d.editMember) {
    editMember(members.find(m => m.id === Number(d.editMember)));
    $("memberForm").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  if (d.dropMember && confirm("Remover este integrante?")) {
    try { await request(`/api/members/${d.dropMember}`, { method: "DELETE" }); editMember(); await loadMembers(); } catch (err) { say("memberMessage", err.message); }
  }
  if (d.move && moveIn(members, Number(d.id), Number(d.move))) {
    if (await saveOrderOf("members", members, "memberMessage")) await loadMembers();
  }
});

$("memberCancel").addEventListener("click", () => editMember());

$("memberForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("memberId").value;
  const button = e.target.querySelector("[type=submit]");
  button.disabled = true;
  say("memberMessage", "Salvando...", true);
  try {
    const file = $("memberPhoto").files[0];
    const body = file ? await squarePhoto(file) : undefined;
    const query = new URLSearchParams({ name: $("memberName").value, role: $("memberRole").value, bio: $("memberBio").value });
    if ($("removePhoto").checked) query.set("remove_photo", "1");
    await request(`/api/members${id ? `/${id}` : ""}?${query}`, { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/octet-stream" }, body });
    editMember();
    say("memberMessage", "Integrante salvo.", true);
    await loadMembers();
  } catch (error) {
    say("memberMessage", error.message);
  } finally {
    button.disabled = false;
  }
});

/* ---------- instagram ---------- */
async function loadInstagram() {
  try {
    ({ posts } = await request("/api/instagram"));
    $("instagramList").innerHTML = posts.map(p => `
      <li>
        <div><strong>${p.kind === "reel" ? "Reel" : "Postagem"} ${esc(p.code)}</strong><small><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.url)}</a></small></div>
        <div>${orderButtons(p.id, p.code)}<button type="button" class="admin-action delete" data-drop-post="${p.id}">Remover</button></div>
      </li>`).join("") || '<li class="muted">Nenhuma postagem adicionada.</li>';
  } catch (e) {
    say("instagramMessage", e.message);
  }
}

$("instagramList").addEventListener("click", async e => {
  const d = e.target.dataset;
  if (d.dropPost && confirm("Remover esta postagem da página inicial?")) {
    try { await request(`/api/instagram/${d.dropPost}`, { method: "DELETE" }); await loadInstagram(); } catch (err) { say("instagramMessage", err.message); }
  }
  if (d.move && moveIn(posts, Number(d.id), Number(d.move))) {
    if (await saveOrderOf("instagram", posts, "instagramMessage")) await loadInstagram();
  }
});

$("instagramForm").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    await request("/api/instagram", { method: "POST", body: JSON.stringify({ url: $("instagramUrl").value }) });
    e.target.reset();
    say("instagramMessage", "Postagem adicionada.", true);
    await loadInstagram();
  } catch (error) {
    say("instagramMessage", error.message);
  }
});
