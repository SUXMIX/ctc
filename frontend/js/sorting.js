/* Ordenações usadas no site público e no painel. */
(function () {
  const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
  const today = () => new Date().toLocaleDateString("sv-SE");
  const label = item => item.acronym || item.name || item.title || "";
  const byName = (a, b) => collator.compare(label(a), label(b));
  const lastWhenEmpty = (a, b, order = 1) => (!a && !b ? 0 : !a ? 1 : !b ? -1 : order * (a < b ? -1 : a > b ? 1 : 0));
  const STATUS = { "Inscrito": 0, "Em análise": 1, "Não inscrito": 2, "Encerrado": 3 };

  const OPTIONS = {
    olympiads: [
      ["manual", "Ordem do CTC"], ["az", "Nome (A a Z)"], ["za", "Nome (Z a A)"],
      ["ends", "Inscrições terminando primeiro"], ["opens", "Inscrições abrindo primeiro"],
      ["area", "Área"], ["status", "Situação"],
    ],
    documents: [
      ["manual", "Ordem do CTC"], ["az", "Título (A a Z)"], ["za", "Título (Z a A)"],
      ["newest", "Mais recentes"], ["oldest", "Mais antigos"],
    ],
  };

  // 0 = inscrições abertas ou futuras, 1 = sem prazo, 2 = encerradas
  const rank = o => (o.status === "Encerrado" || (o.registration_deadline && o.registration_deadline < today()) ? 2 : o.registration_deadline ? 0 : 1);

  const COMPARE = {
    az: byName,
    za: (a, b) => byName(b, a),
    ends: (a, b) => {
      const [ra, rb] = [rank(a), rank(b)];
      if (ra !== rb) return ra - rb;
      if (ra === 0) return lastWhenEmpty(a.registration_deadline, b.registration_deadline) || byName(a, b);
      if (ra === 2) return lastWhenEmpty(a.registration_deadline, b.registration_deadline, -1) || byName(a, b);
      return byName(a, b);
    },
    opens: (a, b) => lastWhenEmpty(a.registration_start, b.registration_start) || byName(a, b),
    area: (a, b) => (!a.area && !b.area ? 0 : !a.area ? 1 : !b.area ? -1 : collator.compare(a.area, b.area)) || byName(a, b),
    status: (a, b) => (STATUS[a.status] ?? 9) - (STATUS[b.status] ?? 9) || byName(a, b),
    newest: (a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id,
    oldest: (a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id,
  };

  window.CTC_SORT = {
    fill(select, kind, value = "manual") {
      select.innerHTML = OPTIONS[kind].map(([key, text]) => `<option value="${key}">${text}</option>`).join("");
      select.value = value;
    },
    sort(list, key) {
      return COMPARE[key] ? [...list].sort(COMPARE[key]) : [...list];
    },
  };
})();
