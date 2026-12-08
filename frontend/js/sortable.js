/* Arrastar para reordenar (mouse, toque e teclado). Uso: CTC_DRAG(container, "li", ids => salvar(ids)) */
window.CTC_DRAG = function (container, itemSelector, onDrop) {
  if (container.dataset.sortable) return;
  container.dataset.sortable = "1";
  let item = null, before = "";

  const items = () => [...container.querySelectorAll(`:scope > ${itemSelector}, :scope > tbody > ${itemSelector}`)];
  const ids = () => items().map(n => Number(n.dataset.id));

  container.addEventListener("pointerdown", event => {
    const handle = event.target.closest(".drag");
    if (!handle || (event.button !== undefined && event.button > 0)) return;
    item = handle.closest(itemSelector);
    before = ids().join();
    item.classList.add("dragging");
    event.preventDefault();
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
  });

  function move(event) {
    if (!item) return;
    for (const other of items()) {
      if (other === item) continue;
      const box = other.getBoundingClientRect();
      if (event.clientY > box.top && event.clientY < box.bottom) {
        const after = event.clientY > box.top + box.height / 2;
        other.parentNode.insertBefore(item, after ? other.nextSibling : other);
        break;
      }
    }
    const edge = 70;
    if (event.clientY < edge) scrollBy(0, -14);
    else if (event.clientY > innerHeight - edge) scrollBy(0, 14);
  }

  function finish() {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", finish);
    document.removeEventListener("pointercancel", finish);
    if (!item) return;
    item.classList.remove("dragging");
    item = null;
    if (ids().join() !== before) onDrop(ids());
  }

  container.addEventListener("keydown", event => {
    const handle = event.target.closest(".drag");
    if (!handle || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const row = handle.closest(itemSelector);
    const sibling = event.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling) return;
    row.parentNode.insertBefore(row, event.key === "ArrowUp" ? sibling : sibling.nextSibling);
    handle.focus();
    onDrop(ids());
  });
};

window.CTC_HANDLE = name => `<button type="button" class="drag" aria-label="Arrastar ${String(name).replace(/[&<>"']/g, "")} para mudar a posição (ou use as setas do teclado)" title="Arraste para mudar a posição">⋮⋮</button>`;

/* Avisos flutuantes: qualquer .form-message do painel vira um toast. */
(function () {
  let box, timer;
  function toast(text, ok) {
    if (!text) return;
    box = box || Object.assign(document.createElement("div"), { className: "toast", role: "status" });
    document.body.append(box);
    box.textContent = text;
    box.className = "toast show" + (ok ? " ok" : " bad");
    clearTimeout(timer);
    timer = setTimeout(() => box.classList.remove("show"), ok ? 3200 : 6000);
  }
  new MutationObserver(list => {
    for (const m of list) {
      const el = (m.target.nodeType === 3 ? m.target.parentElement : m.target)?.closest?.(".form-message");
      if (el && el.textContent.trim()) toast(el.textContent.trim(), el.classList.contains("ok"));
    }
  }).observe(document.documentElement, { childList: true, characterData: true, subtree: true });
})();

/* Caixas de texto crescem conforme se digita (sem alça de redimensionar). */
(function () {
  const fit = box => {
    box.style.height = "auto";
    const max = innerHeight * 0.6;
    box.style.height = Math.min(box.scrollHeight + 2, max) + "px";
    box.style.overflowY = box.scrollHeight + 2 > max ? "auto" : "hidden";
  };
  const fitAll = () => document.querySelectorAll("textarea").forEach(box => { if (box.offsetParent) fit(box); });
  document.addEventListener("input", event => { if (event.target.matches("textarea")) fit(event.target); });
  // valores preenchidos pelo código (editar) ou formulário que acabou de abrir/limpar
  ["click", "change", "focusin", "reset"].forEach(name => document.addEventListener(name, () => setTimeout(fitAll, 0)));
  addEventListener("resize", fitAll);
  new MutationObserver(() => requestAnimationFrame(fitAll)).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
})();
