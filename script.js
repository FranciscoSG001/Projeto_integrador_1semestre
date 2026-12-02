/* ===== RideCompare (site) — interações ===== */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const DEFAULT_ORIGIN = "Centro de Cotia";
  const DEFAULT_DEST = "Shopping Granja Vianna";
  const PANELS = ["comparar", "favoritos", "historico", "perfil"];
  const PREF_LABEL = { cheapest: "Mais barato", uber: "Uber", n99: "99" };

  /* ---------- utilidades ---------- */
  const store = {
    get(key, def) {
      try { const v = localStorage.getItem("rc." + key); return v === null ? def : JSON.parse(v); }
      catch { return def; }
    },
    set(key, val) { try { localStorage.setItem("rc." + key, JSON.stringify(val)); } catch { /* ignora */ } },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (cents) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const titleCase = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w);
  const prettyName = (email) => email.split("@")[0].split(/[._-]+/).filter(Boolean).map(titleCase).join(" ");
  const pad = (n) => String(n).padStart(2, "0");

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- estado e dados ---------- */
  const state = {
    user: store.get("user", null),
    active: "origin",
    selected: "n99",
    route: null,
    recorded: false,
    histFilter: "all",
    afterAuth: null,
    authMode: "login",
    view: null,
    panel: null,
  };

  const prefs = Object.assign({ notif: true, app: "cheapest" }, store.get("prefs", {}));

  let favorites = store.get("favorites", null);
  if (!favorites) {
    favorites = [
      { id: "f1", name: "Casa", note: "Localização salva" },
      { id: "f2", name: "Trabalho", note: "Localização salva" },
      { id: "f3", name: "Shopping Granja Vianna", note: "Shopping" },
    ];
    store.set("favorites", favorites);
  }

  const daysAgo = (d, h, m) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, m, 0, 0); return t.toISOString(); };
  let rides = store.get("history", null);
  if (!rides) {
    rides = [
      { id: "h1", partner: "99", name: "99Pop", origin: "Centro de Cotia", dest: "Shopping Granja Vianna", price: 1750, saved: 240, date: daysAgo(1, 18, 40) },
      { id: "h2", partner: "Uber", name: "UberX", origin: "Casa", dest: "Trabalho", price: 1490, saved: 120, date: daysAgo(3, 8, 15) },
      { id: "h3", partner: "99", name: "99Pop", origin: "Trabalho", dest: "Casa", price: 1630, saved: 0, date: daysAgo(4, 18, 5) },
    ];
    store.set("history", rides);
  }

  function fmtDate(iso) {
    const d = new Date(iso), now = new Date();
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (d.toDateString() === now.toDateString()) return `Hoje, ${hm}`;
    if (d.toDateString() === yest.toDateString()) return `Ontem, ${hm}`;
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}, ${hm}`;
  }

  /* ---------- diálogos ---------- */
  $$("dialog").forEach((d) => {
    d.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) { d.close(); return; }
      const r = d.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) d.close(); // clique no fundo escurecido
    });
  });

  const bindAll = (root, map) =>
    $$("[data-bind]", root).forEach((el) => {
      const key = el.dataset.bind;
      if (key in map) el.textContent = map[key];
    });

  /* ---------- roteamento por hash ---------- */
  const viewSite = $("#view-site");
  const viewApp = $("#view-app");

  function routePanel() {
    const m = location.hash.match(/^#\/app(?:\/(\w+))?/);
    if (!m) return null;
    return PANELS.includes(m[1]) ? m[1] : "comparar";
  }

  function placeTool(where) {
    const app = where === "app";
    $(app ? "#slot-app-tool" : "#slot-site-tool").appendChild($("#tool"));
    $(app ? "#slot-app-results" : "#slot-site-results").appendChild($("#results"));
  }

  function showSite() {
    const changed = state.view !== "site";
    state.view = "site"; state.panel = null;
    viewApp.hidden = true;
    viewSite.hidden = false;
    placeTool("site");
    document.title = "RideCompare — Compare preços e escolha a melhor corrida";
    const h = location.hash;
    if (h && h !== "#/" && h.length > 1 && !h.startsWith("#/")) {
      const target = document.getElementById(h.slice(1));
      if (target) target.scrollIntoView();
    } else if (changed || h === "#/" || !h) {
      window.scrollTo(0, 0);
    }
  }

  function showApp(panel) {
    const changed = state.view !== "app" || state.panel !== panel;
    state.view = "app"; state.panel = panel;
    viewSite.hidden = true;
    viewApp.hidden = false;
    placeTool("app");
    PANELS.forEach((p) => ($(`#panel-${p}`).hidden = p !== panel));
    $$("#side-nav a").forEach((a) => {
      const on = a.dataset.panel === panel;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const titles = { comparar: "Comparar", favoritos: "Favoritos", historico: "Histórico", perfil: "Perfil" };
    document.title = `${titles[panel]} — RideCompare`;
    if (panel === "favoritos") renderFavorites();
    if (panel === "historico") renderHistory();
    updateAccountUI();
    if (changed) window.scrollTo(0, 0);
  }

  function render() {
    const panel = routePanel();
    if (panel && !state.user) {
      history.replaceState(null, "", "#/");
      showSite();
      openAuth("login", "Entre na sua conta para acessar esta área.", () => navigate("#/app/" + panel));
      return;
    }
    if (panel) showApp(panel); else showSite();
  }

  function navigate(hash) {
    if (location.hash !== hash) location.hash = hash;
    render();
  }

  window.addEventListener("hashchange", render);

  /* ---------- interface da conta ---------- */
  function updateAccountUI() {
    const u = state.user;
    $("#nav-out").hidden = !!u;
    $("#nav-in").hidden = !u;

    const savedTotal = rides.reduce((s, r) => s + (r.saved || 0), 0);
    $("#s-rides").textContent = rides.length;
    $("#p-rides").textContent = rides.length;
    $("#s-saved").textContent = brl(savedTotal);
    $("#p-saved").textContent = brl(savedTotal);
    $("#s-pref").textContent = PREF_LABEL[prefs.app];

    $("#sw-notif").setAttribute("aria-checked", String(prefs.notif));
    $$("#seg-pref button").forEach((b) => {
      const on = b.dataset.pref === prefs.app;
      b.classList.toggle("active", on);
      b.setAttribute("aria-checked", String(on));
    });

    if (!u) return;
    const ini = u.name.charAt(0).toUpperCase();
    $("#nav-avatar").textContent = ini;
    $$("[data-bind-avatar]").forEach((e) => (e.textContent = ini));
    $$("[data-bind-name]").forEach((e) => (e.textContent = u.name));
    $$("[data-bind-email]").forEach((e) => (e.textContent = u.email));
    const first = u.name.split(" ")[0];
    $("#hello").textContent = first ? `Olá, ${first}!` : "Olá!";
  }

  /* ---------- autenticação ---------- */
  const dlgAuth = $("#dlg-auth");
  const authForm = $("#auth-form");
  const aPass = $("#a-pass");

  function setAuthError(id, msg) {
    $(`#${id}`).closest(".field").classList.toggle("invalid", !!msg);
    $(`[data-error-for="${id}"]`).textContent = msg || "";
  }
  const clearAuthErrors = () => ["a-name", "a-email", "a-pass"].forEach((id) => setAuthError(id, ""));

  function setAuthMode(mode) {
    state.authMode = mode;
    const r = mode === "register";
    $("#auth-title").textContent = r ? "Criar sua conta" : "Entrar na sua conta";
    $("#a-submit").textContent = r ? "Criar conta" : "Entrar";
    $("#a-foot").textContent = r ? "Já tem uma conta?" : "Não tem uma conta?";
    $("#a-switch").textContent = r ? "Entrar" : "Criar conta";
    $("#field-name").hidden = !r;
    $("#a-forgot").hidden = r;
    aPass.setAttribute("autocomplete", r ? "new-password" : "current-password");
  }

  function openAuth(mode = "login", msg = "", after = null) {
    state.afterAuth = after;
    authForm.reset();
    aPass.type = "text"; $("#a-toggle").click(); // garante senha oculta
    clearAuthErrors();
    setAuthMode(mode);
    const m = $("#auth-msg");
    m.textContent = msg;
    m.hidden = !msg;
    if (!dlgAuth.open) dlgAuth.showModal();
    setTimeout(() => (mode === "register" ? $("#a-name") : $("#a-email")).focus(), 50);
  }

  $$("[data-auth]").forEach((b) => b.addEventListener("click", () => openAuth(b.dataset.auth)));
  $("#a-switch").addEventListener("click", () => { clearAuthErrors(); setAuthMode(state.authMode === "login" ? "register" : "login"); });

  $("#a-toggle").addEventListener("click", () => {
    const show = aPass.type === "password";
    aPass.type = show ? "text" : "password";
    $("#a-toggle use").setAttribute("href", show ? "#i-eye" : "#i-eye-off");
    $("#a-toggle").setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha");
  });
  ["a-name", "a-email", "a-pass"].forEach((id) => $(`#${id}`).addEventListener("input", () => setAuthError(id, "")));

  $("#a-forgot").addEventListener("click", () => {
    if (!emailOk($("#a-email").value.trim())) {
      setAuthError("a-email", "Informe seu e-mail para recuperar a senha.");
      $("#a-email").focus();
      return;
    }
    toast("Enviamos um link de recuperação para seu e-mail.");
  });

  authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    clearAuthErrors();
    const register = state.authMode === "register";
    const name = $("#a-name").value.trim();
    const email = $("#a-email").value.trim();
    const pass = aPass.value;
    let ok = true;
    if (register && name.length < 2) { setAuthError("a-name", "Informe seu nome."); ok = false; }
    if (!email) { setAuthError("a-email", "Informe seu e-mail."); ok = false; }
    else if (!emailOk(email)) { setAuthError("a-email", "E-mail inválido."); ok = false; }
    if (!pass) { setAuthError("a-pass", "Informe sua senha."); ok = false; }
    else if (pass.length < 6) { setAuthError("a-pass", "A senha deve ter ao menos 6 caracteres."); ok = false; }
    if (!ok) {
      dlgAuth.classList.remove("shake"); void dlgAuth.offsetWidth; dlgAuth.classList.add("shake");
      return;
    }

    const btn = $("#a-submit");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = register ? "Criando…" : "Entrando…";
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = label;
      state.user = { name: register ? name : prettyName(email), email };
      store.set("user", state.user);
      updateAccountUI();
      dlgAuth.close();
      toast(register ? "Conta criada com sucesso!" : `Bem-vindo(a), ${state.user.name.split(" ")[0]}!`);
      const after = state.afterAuth;
      state.afterAuth = null;
      if (after) after(); else navigate("#/app/comparar");
    }, 600);
  });

  /* ---------- formulário / confirmação genérico ---------- */
  const dlgForm = $("#dlg-form");
  let formSubmit = null;

  function openForm({ title, message = "", fields = [], confirm = "Salvar", danger = false, onSubmit }) {
    $("#form-title").textContent = title;
    $("#form-msg").textContent = message;
    $("#form-fields").innerHTML = fields
      .map((f) => `
        <div class="field">
          <label class="input">
            <input type="${f.type || "text"}" name="${f.name}" placeholder="${esc(f.placeholder || "")}"
                   value="${esc(f.value || "")}" autocomplete="off" aria-label="${esc(f.placeholder || f.name)}">
          </label>
          <small class="error" data-form-error="${f.name}"></small>
        </div>`)
      .join("");
    const ok = $("#form-ok");
    ok.textContent = confirm;
    ok.classList.toggle("btn--danger", danger);
    formSubmit = { fields, onSubmit };
    dlgForm.showModal();
    const first = $("#form-fields input");
    if (first) setTimeout(() => first.focus(), 50);
  }

  $("#form-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!formSubmit) return;
    const values = {};
    let ok = true;
    for (const f of formSubmit.fields) {
      const input = $(`#form-fields input[name="${f.name}"]`);
      const val = input.value.trim();
      let msg = "";
      if (f.required && !val) msg = f.requiredMsg || "Campo obrigatório.";
      else if (f.validate) msg = f.validate(val) || "";
      input.closest(".field").classList.toggle("invalid", !!msg);
      $(`[data-form-error="${f.name}"]`).textContent = msg;
      if (msg) ok = false;
      values[f.name] = val;
    }
    if (!ok) return;
    const cb = formSubmit.onSubmit;
    dlgForm.close();
    cb(values);
  });

  /* ---------- comparador ---------- */
  const inOrigin = $("#t-origin");
  const inDest = $("#t-dest");

  inOrigin.addEventListener("focus", () => (state.active = "origin"));
  inDest.addEventListener("focus", () => (state.active = "dest"));
  [inOrigin, inDest].forEach((i) => i.addEventListener("input", () => ($("#t-error").textContent = "")));

  const CHIP_ICONS = { "Minha localização": "#i-pin", Casa: "#i-home", Trabalho: "#i-briefcase" };

  function renderChips() {
    const names = ["Minha localização", ...favorites.map((f) => f.name)].filter((n, i, a) => a.indexOf(n) === i).slice(0, 6);
    $("#t-chips").innerHTML = names
      .map((n) => `<button type="button" class="sug-chip" data-place="${esc(n)}"><svg class="ic"><use href="${CHIP_ICONS[n] || "#i-star"}"/></svg>${esc(n)}</button>`)
      .join("");
  }

  $("#t-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-place]");
    if (!chip) return;
    const place = chip.dataset.place;
    let target = state.active;
    if (target === "origin") target = !inOrigin.value || inDest.value ? "origin" : "dest";
    else target = !inDest.value || inOrigin.value ? "dest" : "origin";
    (target === "origin" ? inOrigin : inDest).value = place;
    $("#t-error").textContent = "";
    const next = !inOrigin.value ? inOrigin : !inDest.value ? inDest : null;
    if (next) next.focus();
  });

  $("#t-swap").addEventListener("click", () => {
    [inOrigin.value, inDest.value] = [inDest.value, inOrigin.value];
  });

  $("#t-example").addEventListener("click", () => {
    inOrigin.value = DEFAULT_ORIGIN;
    inDest.value = DEFAULT_DEST;
    runCompare();
  });

  $("#tool-form").addEventListener("submit", (e) => { e.preventDefault(); runCompare(); });

  function runCompare() {
    const origin = inOrigin.value.trim();
    const dest = inDest.value.trim();
    const err = $("#t-error");
    if (!origin || !dest) {
      err.textContent = !origin && !dest ? "Informe a origem e o destino." : !origin ? "Informe o local de partida." : "Informe o destino.";
      (!origin ? inOrigin : inDest).focus();
      return;
    }
    if (origin.toLowerCase() === dest.toLowerCase()) {
      err.textContent = "Origem e destino não podem ser iguais.";
      return;
    }
    err.textContent = "";
    state.route = buildRoute(origin, dest);
    state.selected = prefs.app === "cheapest" ? state.route.cheapest : prefs.app;
    renderResults();
    const res = $("#results");
    res.hidden = false;
    res.style.animation = "none"; void res.offsetWidth; res.style.animation = "";
    res.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- simulação de preços ---------- */
  function hash(str) {
    let h = 7;
    for (const c of str.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h;
  }

  function buildRoute(origin, dest) {
    const isDefault = origin.toLowerCase() === DEFAULT_ORIGIN.toLowerCase() && dest.toLowerCase() === DEFAULT_DEST.toLowerCase();
    let km, min, uber, n99, uberWait, n99Wait;
    if (isDefault) {
      km = 8.5; min = 18; uber = 1990; n99 = 1750; uberWait = 6; n99Wait = 6;
    } else {
      const h = hash(origin + "→" + dest);
      km = 2 + (h % 280) / 10;
      min = Math.round(km * 2.1 + 4);
      n99 = Math.round((5 + km * 1.45) * 10) * 10;
      uber = n99 + 100 + ((h >> 5) % 40) * 10 - 40;
      if (uber === n99) uber += 50;
      uberWait = 3 + (h % 7);
      n99Wait = 3 + ((h >> 3) % 7);
    }
    return {
      origin, dest, km, min,
      options: {
        uber: { name: "UberX", sub: "Uber • Econômico", partner: "Uber", price: uber, wait: uberWait },
        n99: { name: "99Pop", sub: "99 • Econômico", partner: "99", price: n99, wait: n99Wait },
      },
      cheapest: uber < n99 ? "uber" : "n99",
    };
  }

  /* ---------- resultados ---------- */
  function renderResults() {
    const r = state.route;
    bindAll($("#results"), {
      origin: r.origin, dest: r.dest,
      km: `${r.km.toFixed(1).replace(".", ",")} km`,
      time: `${r.min} min estimados`,
    });
    for (const key of ["uber", "n99"]) {
      $(`[data-price="${key}"]`).textContent = brl(r.options[key].price);
      $(`[data-wait="${key}"]`).textContent = `Espera: ${r.options[key].wait} min`;
      $(`[data-badge="${key}"]`).hidden = key !== r.cheapest;
    }
    const cheap = r.options[r.cheapest];
    const other = r.options[r.cheapest === "uber" ? "n99" : "uber"];
    $("#cheaper-note").textContent = `A ${cheap.name} está ${brl(other.price - cheap.price)} mais barata nesta simulação.`;
    updateSelection();
  }

  function updateSelection() {
    $$(".option").forEach((o) => {
      const on = o.dataset.opt === state.selected;
      o.classList.toggle("selected", on);
      o.setAttribute("aria-checked", String(on));
    });
    $("#r-go").textContent = `Continuar com ${state.route.options[state.selected].name}`;
  }

  $$(".option").forEach((o) => o.addEventListener("click", () => { state.selected = o.dataset.opt; updateSelection(); }));

  $("#r-go").addEventListener("click", () => {
    if (!state.user) openAuth("login", "Entre ou crie uma conta para continuar com a sua escolha.", openRide);
    else openRide();
  });

  /* ---------- corrida: detalhes e confirmação ---------- */
  const dlgRide = $("#dlg-ride");

  function openRide() {
    const r = state.route;
    const o = r.options[state.selected];
    bindAll(dlgRide, {
      name: o.name, sub: o.sub, price: brl(o.price), wait: `${o.wait} minutos`,
      origin: r.origin, dest: r.dest,
      km: `${r.km.toFixed(1).replace(".", ",")} km`, time: `${r.min} min estimados`,
    });
    $("#ride-next").textContent = `Continuar com ${o.name}`;
    $("#ride-step-1").hidden = false;
    $("#ride-step-2").hidden = true;
    state.recorded = false;
    dlgRide.showModal();
  }

  $("#ride-next").addEventListener("click", () => {
    const o = state.route.options[state.selected];
    $("#choice-text").textContent = `Você escolheu a ${o.name} para seu trajeto.`;
    $("#choice-go-label").textContent = `Continuar para ${o.partner}`;
    $("#ride-step-1").hidden = true;
    $("#ride-step-2").hidden = false;
  });

  $("#choice-go").addEventListener("click", () => {
    const r = state.route;
    const o = r.options[state.selected];
    if (!state.recorded) {
      state.recorded = true;
      const other = r.options[state.selected === "uber" ? "n99" : "uber"];
      rides.unshift({
        id: "h" + Date.now(), partner: o.partner, name: o.name,
        origin: r.origin, dest: r.dest, price: o.price,
        saved: Math.max(0, other.price - o.price), date: new Date().toISOString(),
      });
      rides = rides.slice(0, 50);
      store.set("history", rides);
      updateAccountUI();
    }
    dlgRide.close();
    toast(`Abrindo o aplicativo da ${o.partner}… Corrida salva no histórico.`);
  });

  /* ---------- favoritos ---------- */
  const FAV_ICONS = { Casa: "#i-home", Trabalho: "#i-briefcase" };

  function renderFavorites() {
    $("#fav-empty").hidden = favorites.length > 0;
    $("#fav-list").hidden = favorites.length === 0;
    $("#fav-list").innerHTML = favorites
      .map((f) => `
        <article class="card fav-card">
          <div class="fav-top">
            <span class="fav-ic"><svg class="ic"><use href="${FAV_ICONS[f.name] || "#i-star"}"/></svg></span>
            <div><b>${esc(f.name)}</b><small>${esc(f.note || "Local favorito")}</small></div>
            <button class="icon-btn fav-del" data-del="${f.id}" aria-label="Remover ${esc(f.name)}"><svg class="ic"><use href="#i-trash"/></svg></button>
          </div>
          <div class="fav-actions">
            <button class="btn btn--ghost btn--sm" data-use="origin" data-id="${f.id}">Usar como origem</button>
            <button class="btn btn--ghost btn--sm" data-use="dest" data-id="${f.id}">Usar como destino</button>
          </div>
        </article>`)
      .join("");
    renderChips();
  }

  $("#fav-list").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    const use = e.target.closest("[data-use]");
    if (del) {
      const fav = favorites.find((f) => f.id === del.dataset.del);
      openForm({
        title: "Remover favorito?",
        message: `“${fav.name}” será removido da sua lista de favoritos.`,
        confirm: "Remover", danger: true,
        onSubmit: () => {
          favorites = favorites.filter((f) => f.id !== fav.id);
          store.set("favorites", favorites);
          renderFavorites();
          toast("Favorito removido.");
        },
      });
    } else if (use) {
      const fav = favorites.find((f) => f.id === use.dataset.id);
      (use.dataset.use === "origin" ? inOrigin : inDest).value = fav.name;
      navigate("#/app/comparar");
      toast(`${use.dataset.use === "origin" ? "Origem" : "Destino"} definido: ${fav.name}`);
    }
  });

  $("#fav-add").addEventListener("click", () =>
    openForm({
      title: "Novo favorito",
      message: "Salve um local para escolher com um clique.",
      confirm: "Adicionar",
      fields: [
        { name: "name", placeholder: "Nome do local (ex.: Academia)", required: true, requiredMsg: "Informe o nome do local." },
        { name: "note", placeholder: "Endereço ou referência (opcional)" },
      ],
      onSubmit: ({ name, note }) => {
        favorites.push({ id: "f" + Date.now(), name, note });
        store.set("favorites", favorites);
        renderFavorites();
        toast("Favorito adicionado!");
      },
    })
  );

  /* ---------- histórico ---------- */
  function renderHistory() {
    const items = rides.filter((h) => state.histFilter === "all" || h.partner === state.histFilter);
    $("#hist-empty").hidden = items.length > 0;
    $("#hist-list").hidden = items.length === 0;
    $("#hist-clear").hidden = rides.length === 0;
    $("#hist-list").innerHTML = items
      .map((h) => `
        <article class="card">
          <div class="hist-top">
            <div><b>${esc(h.name)}</b><small>${esc(h.partner)} • Econômico</small></div>
            <span class="hist-price">${brl(h.price)}</span>
          </div>
          <div class="hist-route">
            <div><svg class="ic"><use href="#i-pin"/></svg><span>${esc(h.origin)}</span></div>
            <div><svg class="ic"><use href="#i-flag"/></svg><span>${esc(h.dest)}</span></div>
          </div>
          <div class="hist-bot">
            <span><span class="hist-date">${fmtDate(h.date)}</span>${h.saved > 0 ? `<span class="hist-saved">Economizou ${brl(h.saved)}</span>` : ""}</span>
            <button class="hist-repeat" data-repeat="${h.id}"><svg class="ic"><use href="#i-repeat"/></svg>Repetir</button>
          </div>
        </article>`)
      .join("");
  }

  $("#hist-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.histFilter = chip.dataset.filter;
    $$("#hist-chips .chip").forEach((c) => {
      const on = c === chip;
      c.classList.toggle("active", on);
      c.setAttribute("aria-selected", String(on));
    });
    renderHistory();
  });

  $("#hist-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-repeat]");
    if (!btn) return;
    const h = rides.find((x) => x.id === btn.dataset.repeat);
    inOrigin.value = h.origin;
    inDest.value = h.dest;
    navigate("#/app/comparar");
    runCompare();
  });

  $("#hist-clear").addEventListener("click", () =>
    openForm({
      title: "Limpar histórico?",
      message: "Todas as corridas salvas serão apagadas deste navegador.",
      confirm: "Limpar", danger: true,
      onSubmit: () => {
        rides = [];
        store.set("history", rides);
        renderHistory();
        updateAccountUI();
        toast("Histórico limpo.");
      },
    })
  );

  /* ---------- perfil ---------- */
  $("#sw-notif").addEventListener("click", () => {
    prefs.notif = !prefs.notif;
    store.set("prefs", prefs);
    updateAccountUI();
    toast(prefs.notif ? "Notificações ativadas." : "Notificações desativadas.");
  });

  $("#seg-pref").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pref]");
    if (!b) return;
    prefs.app = b.dataset.pref;
    store.set("prefs", prefs);
    updateAccountUI();
  });

  $("#profile-edit").addEventListener("click", () =>
    openForm({
      title: "Dados pessoais",
      fields: [
        { name: "name", placeholder: "Nome completo", value: state.user.name, required: true, requiredMsg: "Informe seu nome." },
        { name: "email", type: "email", placeholder: "E-mail", value: state.user.email, required: true, requiredMsg: "Informe seu e-mail.", validate: (v) => (emailOk(v) ? "" : "E-mail inválido.") },
      ],
      onSubmit: ({ name, email }) => {
        state.user = { name, email };
        store.set("user", state.user);
        updateAccountUI();
        toast("Dados atualizados.");
      },
    })
  );

  $("#menu-help").addEventListener("click", () => toast("Suporte: ajuda@ridecompare.app"));

  $("#menu-logout").addEventListener("click", () =>
    openForm({
      title: "Sair da conta?",
      message: "Você precisará entrar novamente para acessar sua conta.",
      confirm: "Sair", danger: true,
      onSubmit: () => {
        state.user = null;
        store.set("user", null);
        inOrigin.value = ""; inDest.value = "";
        $("#results").hidden = true;
        updateAccountUI();
        navigate("#/");
        toast("Você saiu da conta.");
      },
    })
  );

  /* ---------- sombra do cabeçalho ao rolar ---------- */
  const header = $("#header");
  const onScroll = () => (header.style.boxShadow = window.scrollY > 8 ? "0 4px 18px rgba(15,37,71,.06)" : "none");
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- início ---------- */
  renderChips();
  updateAccountUI();
  render();
})();
