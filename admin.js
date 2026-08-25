import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import html2canvas from "https://esm.sh/html2canvas@1.4.1";
import { jsPDF } from "https://esm.sh/jspdf@2.5.1";
import { mountInstallButton } from "./pwa.js";
const cfg = window.APP_CONFIG;
const supabase = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const root = document.querySelector("#admin-app");
let session = null, profile = null, view = "dashboard", products = [], categories = [], quotes = [];
let dataLoadedAt = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
const money = n => new Intl.NumberFormat(cfg.LOCALE || "es-MX", { style: "currency", currency: cfg.CURRENCY || "MXN" }).format(Number(n || 0));
const toast = m => { const x = document.createElement("div"); x.className = "toast"; x.textContent = m; document.body.append(x); setTimeout(() => x.remove(), 3000) };
const img = p => p ? (p.startsWith("http") ? p : `${cfg.SUPABASE_URL}/storage/v1/object/public/product-images/${p}`) : "";

const STATUS_LABELS = { new: "Nueva", reviewing: "En revisión", estimating: "Cotizando", quote_sent: "Cotización enviada", approved: "Aprobada", completed: "Completada", declined: "Rechazada" };
const STATUS_ORDER = ["new", "reviewing", "estimating", "quote_sent", "approved", "completed", "declined"];

async function init() {
  try {
    const { data: { session: s } } = await supabase.auth.getSession();
    session = s;
    if (!session) { login(); return; }

    // Refrescar token si hace falta (app reabierta tras mucho tiempo)
    try { await supabase.auth.refreshSession(); } catch (_) {}

    let p = null, error = null;
    for (let i = 1; i <= 3; i++) {
      const res = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
      p = res.data; error = res.error;
      if (!error) break;
      await sleep(300 * i);
    }
    if (error || p?.role !== "admin") {
      root.innerHTML = `<div class="login"><div class="login-card"><h1>Se requiere acceso de administrador</h1><p class="muted">Esta cuenta no tiene permisos de administrador.</p><button id="logout" class="btn" style="margin-top:14px">Cerrar sesión</button></div></div>`;
      document.querySelector("#logout").onclick = () => supabase.auth.signOut().then(init);
      return;
    }
    profile = p;
    await load();
    render();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="login"><div class="login-card"><h1>Sin conexión</h1><p class="muted">No se pudo conectar con el servidor. Suele pasar al reabrir la app tras un rato.</p><button id="retry" class="btn accent" style="margin-top:14px">Reintentar</button></div></div>`;
    document.getElementById("retry").onclick = () => { root.innerHTML = `<div class="login"><div class="login-card"><p class="muted">Conectando…</p></div></div>`; init(); };
  }
}
function login() {
  root.innerHTML = `<div class="login"><form class="login-card form" id="login"><a class="brand" href="/">MADERA&nbsp;CON&nbsp;ARTE<span></span></a><h1>Acceso de administrador</h1><p class="muted">Gestiona tu catálogo, solicitudes de cotización y el cotizador.</p><div class="field"><label>Correo electrónico</label><input name="email" type="email" required></div><div class="field"><label>Contraseña</label><input name="password" type="password" required></div><button class="btn accent">Iniciar sesión</button><div id="err" class="muted" style="font-size:13px"></div></form></div>`;
  document.querySelector("#login").onsubmit = async e => { e.preventDefault(); const f = new FormData(e.currentTarget); const { error } = await supabase.auth.signInWithPassword({ email: f.get("email"), password: f.get("password") }); if (error) document.querySelector("#err").textContent = error.message; else init() };
}
async function load() {
  let lastError = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      if (attempt > 1) await sleep(400 * attempt);
      if (!navigator.onLine) throw new Error("Sin conexión");
      const [p, c, q] = await Promise.all([
        supabase.from("products").select("*,categories(name)").order("sort_order"),
        supabase.from("categories").select("*").order("sort_order"),
        supabase.from("quote_requests").select("*,products(name),materials(name),finishes(name)").order("created_at", { ascending: false }).limit(100)
      ]);
      if (p.error) throw p.error;
      if (c.error) throw c.error;
      if (q.error) throw q.error;
      products = p.data || []; categories = c.data || []; quotes = q.data || [];
      dataLoadedAt = Date.now();
      return;
    } catch (err) {
      lastError = err;
      console.warn("Admin load attempt", attempt, err?.message || err);
    }
  }
  throw lastError || new Error("No se pudo cargar datos");
}
function isMobile() {
  return window.matchMedia("(max-width: 900px)").matches;
}

function render() {
  const mobile = isMobile();
  const openQuotes = quotes.filter(x => !["completed", "declined"].includes(x.status)).length;
  const newQuotes = quotes.filter(x => x.status === "new").length;
  const published = products.filter(x => x.is_published).length;

  if (mobile) {
    // ========== MOBILE LAYOUT (premium, text-first) ==========
    root.innerHTML = `
      <div class="admin-mobile">
        <header class="m-topbar">
          <button class="m-menu-btn" id="menuBtn" aria-label="Menú">
            <span></span><span></span><span></span>
          </button>
          <a class="brand" href="/">MADERA&nbsp;CON&nbsp;ARTE<span></span></a>
          <a class="m-catalog-link" href="/" title="Ver catálogo">Catálogo</a>
        </header>

        <div class="m-sidebar-overlay" id="sidebarOverlay"></div>
        <aside class="m-sidebar" id="mSidebar">
          <div class="m-sidebar-head">
            <span class="m-sidebar-label">Menú</span>
            <button class="m-close" id="closeSidebar" aria-label="Cerrar">×</button>
          </div>
          <nav class="m-nav">
            ${[
              { id: "dashboard", label: "Resumen" },
              { id: "quotes", label: "Solicitudes" },
              { id: "products", label: "Productos" },
              { id: "estimator", label: "Cotizador" }
            ].map(x => `
              <button class="${view === x.id ? "active" : ""}" data-view="${x.id}">${x.label}</button>
            `).join("")}
          </nav>
          <div class="m-sidebar-foot" id="sidebarFoot">
            <a class="m-link" href="/">← Volver al catálogo</a>
            <button class="btn light" id="signout">Cerrar sesión</button>
          </div>
        </aside>

        <main class="m-content" id="content"></main>

        <nav class="m-bottombar">
          <button data-view="dashboard" class="${view === "dashboard" ? "active" : ""}">
            <span class="m-label">Resumen</span>
          </button>
          <button data-view="products" class="${view === "products" ? "active" : ""}">
            <span class="m-label">Productos</span>
            <span class="m-count">${products.length}</span>
          </button>
          <button data-view="quotes" class="${view === "quotes" ? "active" : ""}">
            <span class="m-label">Solicitudes</span>
            <span class="m-count ${newQuotes > 0 ? "hot" : ""}">${openQuotes}</span>
          </button>
          <button data-view="estimator" class="${view === "estimator" ? "active" : ""}">
            <span class="m-label">Cotizador</span>
          </button>
        </nav>
      </div>`;

    const sidebar = document.getElementById("mSidebar");
    const overlay = document.getElementById("sidebarOverlay");
    const openMenu = () => { sidebar.classList.add("open"); overlay.classList.add("show"); document.body.style.overflow = "hidden"; };
    const closeMenu = () => { sidebar.classList.remove("open"); overlay.classList.remove("show"); document.body.style.overflow = ""; };

    document.getElementById("menuBtn").onclick = openMenu;
    document.getElementById("closeSidebar").onclick = closeMenu;
    overlay.onclick = closeMenu;

    document.querySelectorAll("[data-view]").forEach(b => {
      b.onclick = () => {
        view = b.dataset.view;
        closeMenu();
        render();
      };
    });

    document.getElementById("signout").onclick = () => supabase.auth.signOut().then(init);
    mountInstallButton(document.getElementById("sidebarFoot"), { className: "btn light", label: "Instalar app" });

  } else {
    // ========== DESKTOP LAYOUT ==========
    root.innerHTML = `<div class="admin-shell"><aside class="sidebar"><a class="brand" href="/">MADERA&nbsp;CON&nbsp;ARTE<span></span></a><nav>
 ${["dashboard", "quotes", "products", "estimator"].map(x => `<button class="${view === x ? "active" : ""}" data-view="${x}">${({ dashboard: "Resumen", quotes: "Solicitudes", products: "Productos", estimator: "Cotizador" }[x])}</button>`).join("")}
 </nav><div class="signout-wrap" id="sidebarFoot"><a class="sidebar-catalog" href="/">← Ver catálogo</a><button id="signout" class="btn light">Cerrar sesión</button></div></aside><main class="admin-main" id="content"></main></div>`;

    document.querySelectorAll("[data-view]").forEach(b => b.onclick = () => { view = b.dataset.view; render() });
    document.getElementById("signout").onclick = () => supabase.auth.signOut().then(init);
    mountInstallButton(document.getElementById("sidebarFoot"), { className: "btn light", label: "Instalar app" });
  }

  // Render current view content
  const c = document.getElementById("content");
  if (view === "dashboard") dashboard(c);
  if (view === "quotes") quotesView(c);
  if (view === "products") productsView(c);
  if (view === "estimator") estimatorView(c);
}
function header(title, sub) { return `<div class="admin-header"><div><div class="eyebrow">Administración</div><h1>${title}</h1><div class="muted">${sub}</div></div></div>` }
function dashboard(c) { c.innerHTML = header("Resumen", "Así va tu taller de carpintería.") + `<div class="stats"><div class="stat"><div class="muted">Productos</div><b>${products.length}</b></div><div class="stat"><div class="muted">Publicados</div><b>${products.filter(x => x.is_published).length}</b></div><div class="stat"><div class="muted">Solicitudes abiertas</div><b>${quotes.filter(x => !["completed", "declined"].includes(x.status)).length}</b></div><div class="stat"><div class="muted">Nuevas</div><b>${quotes.filter(x => x.status === "new").length}</b></div></div><div class="admin-card"><h3>Solicitudes recientes</h3>${quotes.slice(0, 6).map(q => quoteRow(q)).join("") || `<div class="empty">Aún no hay solicitudes de cotización.</div>`}</div>` }
function quoteRow(q) { return `<div style="padding:14px 0;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:15px;align-items:center"><div><b>${esc(q.customer_name)}</b><div class="muted">${esc(q.products?.name || "Proyecto personalizado")} • ${esc(q.customer_phone)}</div></div><span class="badge">${STATUS_LABELS[q.status] || esc(q.status)}</span></div>` }
function quotesView(c) {
  c.innerHTML = header("Solicitudes de cotización", "Revisa los proyectos entrantes y avánzalos en tu flujo de trabajo.") + `<div class="admin-card"><div class="table-wrap"><table class="table"><thead><tr><th>Cliente</th><th>Producto</th><th>Detalles</th><th>Estado</th><th></th></tr></thead><tbody>${quotes.map(q => `<tr><td><b>${esc(q.customer_name)}</b><br><span class="muted">${esc(q.customer_phone)}</span></td><td>${esc(q.products?.name || "—")}</td><td>${[q.width, q.depth, q.height, q.materials?.name, q.finishes?.name].filter(Boolean).map(esc).join(" • ") || "—"}</td><td><select data-status="${q.id}">${STATUS_ORDER.map(s => `<option value="${s}" ${q.status === s ? "selected" : ""}>${STATUS_LABELS[s]}</option>`).join("")}</select></td><td><button class="btn light" data-estimate="${q.id}">Cotizar</button></td></tr>`).join("")}</tbody></table></div></div>`;
  document.querySelectorAll("[data-status]").forEach(x => x.onchange = async () => { await supabase.from("quote_requests").update({ status: x.value }).eq("id", x.dataset.status); toast("Estado actualizado"); load().then(render) });
  document.querySelectorAll("[data-estimate]").forEach(x => x.onclick = () => { view = "estimator"; render(); setTimeout(() => openEstimator(x.dataset.estimate), 0) });
}
function productsView(c) {
  c.innerHTML = header("Catálogo", "Crea y controla los productos que ven tus clientes.") +
    `<div class="actions"><button id="newProduct" class="btn accent">+ Agregar producto</button></div><div class="admin-card"><div class="table-wrap"><table class="table"><thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Publicado</th><th></th></tr></thead><tbody>${products.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.categories?.name || "—")}</td><td>${p.starting_price ? money(p.starting_price) : "Cotización"}</td><td>${p.is_published ? "Sí" : "No"}</td><td><button class="btn light" data-edit="${p.id}">Editar</button></td></tr>`).join("")}</tbody></table></div></div>`;
  document.querySelector("#newProduct").onclick = () => productForm();
  document.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => productForm(products.find(p => p.id === b.dataset.edit)));
}
function buildImagePrompt(name, description) {
  const n = (name || "muebles de madera").trim() || "muebles de madera";
  const d = (description || "hecho a mano, artesanal").trim() || "hecho a mano, artesanal";
  return `Professional product photography of a handcrafted wooden ${n}, ${d}, studio lighting, soft diffused key light, realistic soft shadows on neutral surface, seamless warm beige backdrop, shallow depth of field, 85mm lens look, highly detailed natural wood grain, unified warm color grade matching a furniture catalog, generous negative space, commercial quality, 8k --ar 4:5 --style raw`;
}

function productForm(p = {}) {
  // imageList items: string path/url OR { blobUrl, file }
  let imageList = (Array.isArray(p.images) ? [...p.images] : []).map(x => x);

  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `<div class="modal"><div class="modal-head"><h2 style="margin:4px 0">${p.id ? "Editar" : "Nuevo"} producto</h2><button class="close" type="button" aria-label="Cerrar">×</button></div>
<form id="pf" class="form">
 <div class="form-grid">
   <div class="field"><label>Nombre *</label><input name="name" id="pf-name" required value="${esc(p.name || "")}"></div>
   <div class="field"><label>Categoría</label><select name="category_id"><option value="">Ninguna</option>${categories.map(c => `<option value="${c.id}" ${p.category_id === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
 </div>
 <div class="field"><label>Descripción</label><textarea name="description" id="pf-desc" rows="3">${esc(p.description || "")}</textarea></div>
 <div class="form-grid">
   <div class="field"><label>Precio inicial</label><input name="starting_price" type="number" step=".01" value="${p.starting_price ?? ""}"></div>
   <div class="field"><label>Tiempo de entrega</label><input name="lead_time" value="${esc(p.lead_time || "")}" placeholder="4–6 semanas"></div>
 </div>
 <div class="form-grid">
   <div class="field"><label>Ancho</label><input name="width" value="${esc(p.width || "")}"></div>
   <div class="field"><label>Profundidad</label><input name="depth" value="${esc(p.depth || "")}"></div>
 </div>
 <div class="form-grid">
   <div class="field"><label>Alto</label><input name="height" value="${esc(p.height || "")}"></div>
   <div class="field"><label>Estado</label><select name="is_published"><option value="true" ${p.is_published !== false ? "selected" : ""}>Publicado</option><option value="false" ${p.is_published === false ? "selected" : ""}>Oculto</option></select></div>
 </div>

 <div class="field">
   <label>Imágenes del producto</label>
   <div id="imgPreview" style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px"></div>
   <input type="file" id="imgFiles" accept="image/*" multiple style="display:none">
   <div style="display:flex;gap:8px;flex-wrap:wrap">
     <button type="button" class="btn light" id="pickImages">Subir fotos</button>
     <button type="button" class="btn light" id="addUrlBtn">Añadir URL</button>
   </div>
   <p class="muted" style="font-size:12px;margin-top:8px">Puedes subir archivos o pegar enlaces. La primera imagen es la principal.</p>
 </div>

 <div style="margin:4px 0 8px;padding:16px;background:var(--surface-2);border-radius:var(--radius-sm);border:1px solid var(--line)">
   <div style="font-size:13px;font-weight:600;margin-bottom:6px">Prompt DALL·E / Midjourney</div>
   <p class="muted" style="font-size:12px;margin:0 0 10px">Se actualiza con el nombre y la descripción. Cópialo para generar fotos de estudio.</p>
   <textarea id="imgPrompt" rows="4" style="width:100%;font-size:12.5px;line-height:1.45;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:12px;resize:vertical"></textarea>
   <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
     <button type="button" class="btn light" id="genPrompt">Generar prompt</button>
     <button type="button" class="btn light" id="copyPrompt">Copiar</button>
   </div>
 </div>

 <button class="btn accent" type="submit" id="saveProduct">Guardar producto</button>
</form></div>`;

  document.body.append(modal);

  const close = () => modal.remove();
  modal.querySelector(".close").onclick = close;
  modal.addEventListener("click", e => { if (e.target === modal) close(); });

  const previewEl = modal.querySelector("#imgPreview");
  const itemUrl = item => {
    if (typeof item === "object" && item?.blobUrl) return item.blobUrl;
    const s = String(item);
    return s.startsWith("http") || s.startsWith("blob:") ? s : img(s);
  };
  const renderPreviews = () => {
    previewEl.innerHTML = "";
    imageList.forEach((item, i) => {
      const url = itemUrl(item);
      const wrap = document.createElement("div");
      wrap.style.cssText = "position:relative;width:72px;height:72px;border-radius:10px;overflow:hidden;border:1px solid var(--line);flex-shrink:0;background:var(--surface-2)";
      wrap.innerHTML = `<img src="${esc(url)}" alt="" style="width:100%;height:100%;object-fit:cover"><button type="button" data-rm="${i}" aria-label="Quitar" style="position:absolute;top:2px;right:2px;width:22px;height:22px;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;font-size:14px;line-height:1;display:grid;place-items:center;border:0;cursor:pointer">×</button>`;
      previewEl.appendChild(wrap);
    });
    previewEl.querySelectorAll("[data-rm]").forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.rm);
        const removed = imageList[i];
        if (typeof removed === "object" && removed?.blobUrl) URL.revokeObjectURL(removed.blobUrl);
        imageList.splice(i, 1);
        renderPreviews();
      };
    });
  };
  renderPreviews();

  modal.querySelector("#pickImages").onclick = () => modal.querySelector("#imgFiles").click();
  modal.querySelector("#imgFiles").onchange = e => {
    [...(e.target.files || [])].forEach(file => {
      if (!file.type.startsWith("image/")) return;
      imageList.push({ blobUrl: URL.createObjectURL(file), file });
    });
    e.target.value = "";
    renderPreviews();
  };

  modal.querySelector("#addUrlBtn").onclick = () => {
    const url = prompt("Pega la URL de la imagen:");
    if (url && url.trim()) {
      imageList.push(url.trim());
      renderPreviews();
    }
  };

  // Prompt generator
  const promptEl = modal.querySelector("#imgPrompt");
  const updatePrompt = () => {
    const name = modal.querySelector("#pf-name").value;
    const desc = modal.querySelector("#pf-desc").value;
    promptEl.value = buildImagePrompt(name, desc);
  };
  updatePrompt();
  modal.querySelector("#genPrompt").onclick = e => { e.preventDefault(); updatePrompt(); toast("Prompt actualizado"); };
  modal.querySelector("#pf-name").addEventListener("input", updatePrompt);
  modal.querySelector("#pf-desc").addEventListener("input", updatePrompt);
  modal.querySelector("#copyPrompt").onclick = async e => {
    e.preventDefault();
    updatePrompt();
    const t = promptEl.value;
    try {
      await navigator.clipboard.writeText(t);
      toast("Prompt copiado");
    } catch {
      promptEl.select();
      document.execCommand("copy");
      toast("Prompt copiado");
    }
  };

  modal.querySelector("#pf").onsubmit = async e => {
    e.preventDefault();
    const btn = modal.querySelector("#saveProduct");
    btn.disabled = true;
    btn.textContent = "Guardando…";
    try {
      const f = new FormData(e.currentTarget);

      // Upload new files to product-images; keep existing paths/URLs
      const finalImages = [];
      for (const item of imageList) {
        if (typeof item === "object" && item?.file) {
          const file = item.file;
          const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
          const path = `${crypto.randomUUID()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from("product-images")
            .upload(path, file, { contentType: file.type, upsert: false });
          if (upErr) throw upErr;
          finalImages.push(path);
        } else {
          finalImages.push(String(item));
        }
      }

      const data = {
        name: f.get("name"),
        category_id: f.get("category_id") || null,
        description: f.get("description") || null,
        starting_price: Number(f.get("starting_price")) || null,
        lead_time: f.get("lead_time") || null,
        width: f.get("width") || null,
        depth: f.get("depth") || null,
        height: f.get("height") || null,
        is_published: f.get("is_published") === "true",
        images: finalImages
      };

      const r = p.id
        ? await supabase.from("products").update(data).eq("id", p.id)
        : await supabase.from("products").insert(data);

      if (r.error) throw r.error;
      close();
      toast("Producto guardado");
      await load();
      render();
    } catch (err) {
      console.error(err);
      toast(err.message || "No se pudo guardar el producto");
      btn.disabled = false;
      btn.textContent = "Guardar producto";
    }
  };
}
function estimatorView(c) { c.innerHTML = header("Cotizador", "Arma una cotización profesional a partir de reglas de material, mano de obra y gastos generales.") + `<div class="admin-card"><h3>Selecciona una solicitud</h3><select id="estimateQuote" style="width:100%;padding:13px;border:1px solid var(--line);border-radius:var(--radius-sm)"><option value="">Elige una solicitud</option>${quotes.map(q => `<option value="${q.id}">${esc(q.customer_name)} — ${esc(q.products?.name || "Personalizado")}</option>`).join("")}</select></div><div id="estimatorBox"></div>`; document.querySelector("#estimateQuote").onchange = e => openEstimator(e.target.value) }
async function openEstimator(id) {
  if (!id) return; const q = quotes.find(x => x.id === id); const box = document.querySelector("#estimatorBox"); if (!box) return;
  const { data: settings } = await supabase.from("estimator_settings").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const s = settings || { labor_rate: 75, overhead_percent: 10, profit_percent: 20 };
  box.innerHTML = `<div class="admin-card"><h3>${esc(q.customer_name)} — ${esc(q.products?.name || "Proyecto personalizado")}</h3><div class="form-grid"><div class="field"><label>Costo de material</label><input id="mat" type="number" value="0"></div><div class="field"><label>% de merma de material</label><input id="waste" type="number" value="10"></div><div class="field"><label>Horas de mano de obra</label><input id="hours" type="number" value="10"></div><div class="field"><label>Tarifa por hora</label><input id="rate" type="number" value="${s.labor_rate}"></div><div class="field"><label>Otros costos</label><input id="other" type="number" value="0"></div><div class="field"><label>% gastos generales</label><input id="oh" type="number" value="${s.overhead_percent}"></div><div class="field"><label>% de ganancia</label><input id="profit" type="number" value="${s.profit_percent}"></div><div class="field"><label>Ajuste</label><input id="adjust" type="number" value="0"></div></div><div id="calc" style="margin-top:22px"></div><button class="btn accent" id="saveEstimate">Guardar cotización</button></div>`;
  const calc = () => { const n = id => Number(document.querySelector(id).value || 0); const material = n("#mat") * (1 + n("#waste") / 100), labor = n("#hours") * n("#rate"), other = n("#other"), base = material + labor + other, oh = base * n("#oh") / 100, profit = (base + oh) * n("#profit") / 100, total = base + oh + profit + n("#adjust"); document.querySelector("#calc").innerHTML = `<div style="font-size:14px;color:var(--muted)">Materiales con merma: ${money(material)} · Mano de obra: ${money(labor)} · Otros: ${money(other)} · Gastos generales: ${money(oh)} · Ganancia: ${money(profit)}</div><div style="font-family:'Fraunces',serif;font-size:42px;font-weight:600;letter-spacing:-.02em;margin-top:8px">${money(total)}</div>`; return { material, labor, other, overhead: oh, profit, total, adjustment: n("#adjust") } }; box.querySelectorAll("input").forEach(x => x.oninput = calc); calc();
  document.querySelector("#saveEstimate").onclick = async () => { const x = calc(); const r = await supabase.from("estimates").insert({ quote_id: q.id, material_cost: x.material, labor_cost: x.labor, other_cost: x.other, overhead_amount: x.overhead, profit_amount: x.profit, adjustment: x.adjustment, total: x.total, status: "draft", created_by: session.user.id }).select().single(); if (r.error) { toast(r.error.message); return } await supabase.from("quote_requests").update({ status: "estimating" }).eq("id", q.id); toast("Cotización guardada"); await load(); renderQuoteDocument(box, q, x) }
}

function renderQuoteDocument(box, q, x) {
  const today = new Date(); const validUntil = new Date(today.getTime() + 15 * 86400000);
  const fmtDate = d => d.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });
  const details = [q.width && `Ancho: ${q.width}`, q.depth && `Profundidad: ${q.depth}`, q.height && `Alto: ${q.height}`, q.materials?.name && `Material: ${q.materials.name}`, q.finishes?.name && `Acabado: ${q.finishes.name}`].filter(Boolean);
  const doc = document.createElement("div");
  doc.innerHTML = `<div class="admin-card" style="margin-top:18px"><h3>Documento de cotización</h3>
   <div id="quoteDoc" style="background:#fff;border:1px solid var(--line);border-radius:14px;padding:36px;color:#201a14;font-family:Inter,sans-serif">
     <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #201a14;padding-bottom:18px;margin-bottom:24px">
       <div><div style="font-family:'Fraunces',serif;font-weight:600;font-size:24px">${esc(cfg.BUSINESS_NAME || "Madera con Arte")}</div><div style="color:#726a5e;font-size:13px;margin-top:2px">Cotización de proyecto a medida</div></div>
       <div style="text-align:right;font-size:13px;color:#726a5e">Fecha: ${fmtDate(today)}<br>Válida hasta: ${fmtDate(validUntil)}</div>
     </div>
     <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:26px">
       <div><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#a9793f;font-weight:700;margin-bottom:6px">Cliente</div><div style="font-weight:600">${esc(q.customer_name)}</div><div style="font-size:13.5px;color:#726a5e">${esc(q.customer_phone)}${q.customer_email ? " · " + esc(q.customer_email) : ""}${q.location ? "<br>" + esc(q.location) : ""}</div></div>
       <div><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#a9793f;font-weight:700;margin-bottom:6px">Proyecto</div><div style="font-weight:600">${esc(q.products?.name || "Pieza personalizada")}</div><div style="font-size:13.5px;color:#726a5e">${details.map(esc).join(" · ") || "Sin especificaciones adicionales"}</div></div>
     </div>
     <table style="width:100%;border-collapse:collapse;margin-bottom:22px">
       <thead><tr style="border-bottom:1px solid #e7dfd1"><th style="text-align:left;padding:8px 0;font-size:12px;text-transform:uppercase;color:#726a5e">Concepto</th><th style="text-align:right;padding:8px 0;font-size:12px;text-transform:uppercase;color:#726a5e">Monto</th></tr></thead>
       <tbody>
         ${row("Materiales (con merma)", x.material)}${row("Mano de obra", x.labor)}${x.other ? row("Otros costos", x.other) : ""}${row("Gastos generales", x.overhead)}${row("Ganancia", x.profit)}${x.adjustment ? row("Ajuste", x.adjustment) : ""}
       </tbody>
     </table>
     <div style="display:flex;justify-content:flex-end;align-items:baseline;gap:14px;border-top:2px solid #201a14;padding-top:16px">
       <span style="font-size:13px;color:#726a5e;text-transform:uppercase;letter-spacing:.06em">Total</span>
       <span style="font-family:'Fraunces',serif;font-size:32px;font-weight:600">${money(x.total)}</span>
     </div>
     <div style="margin-top:26px;font-size:12px;color:#726a5e;border-top:1px solid #e7dfd1;padding-top:14px">Cotización sujeta a confirmación de materiales y disponibilidad. Válida por 15 días a partir de la fecha de emisión.</div>
   </div>
   <div class="actions" style="margin-top:16px"><button class="btn light" id="dlPdf">Descargar PDF</button><button class="btn light" id="dlImg">Descargar imagen</button><button class="btn accent" id="shareDoc">Compartir</button></div>
  </div>`;
  box.querySelector("#calc")?.closest(".admin-card")?.after(doc);
  const node = doc.querySelector("#quoteDoc");
  const fileBase = `cotizacion-${(q.customer_name || "cliente").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const snapshot = async () => html2canvas(node, { scale: 2, backgroundColor: "#ffffff" });
  doc.querySelector("#dlPdf").onclick = async e => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Generando…"; try { const canvas = await snapshot(); const pdf = new jsPDF({ unit: "pt", format: "a4" }); const w = pdf.internal.pageSize.getWidth(); const h = (canvas.height * w) / canvas.width; pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, w, h); pdf.save(`${fileBase}.pdf`); } catch (err) { toast("No se pudo generar el PDF."); } finally { btn.disabled = false; btn.textContent = "Descargar PDF" } };
  doc.querySelector("#dlImg").onclick = async e => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Generando…"; try { const canvas = await snapshot(); canvas.toBlob(blob => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${fileBase}.png`; a.click(); }, "image/png"); } catch (err) { toast("No se pudo generar la imagen."); } finally { btn.disabled = false; btn.textContent = "Descargar imagen" } };
  doc.querySelector("#shareDoc").onclick = async e => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Preparando…"; try { const canvas = await snapshot(); const blob = await new Promise(res => canvas.toBlob(res, "image/png")); const file = new File([blob], `${fileBase}.png`, { type: "image/png" }); if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: "Cotización", text: `Cotización de ${cfg.BUSINESS_NAME || "Madera con Arte"} para ${q.customer_name}` }); } else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${fileBase}.png`; a.click(); toast("Tu dispositivo no soporta compartir directo — se descargó la imagen para que la envíes manualmente."); } } catch (err) { if (err.name !== "AbortError") toast("No se pudo compartir la cotización."); } finally { btn.disabled = false; btn.textContent = "Compartir" } };
  function row(label, val) { return `<tr><td style="padding:7px 0;font-size:14.5px">${esc(label)}</td><td style="padding:7px 0;text-align:right;font-size:14.5px">${money(val)}</td></tr>` }
}
function setupPushButton() {
  const btn = document.querySelector("#pushBtn"); if (!btn) return;
  const supported = "serviceWorker" in navigator && "PushManager" in window && cfg.VAPID_PUBLIC_KEY && !cfg.VAPID_PUBLIC_KEY.startsWith("YOUR_");
  if (!supported) { btn.textContent = "Notificaciones no disponibles"; btn.disabled = true; return }
  const setState = enabled => { btn.textContent = enabled ? "🔔 Notificaciones activas" : "Activar notificaciones"; };
  setState(Notification.permission === "granted" && localStorage.getItem("push_subscribed") === "1");
  btn.onclick = async () => { btn.disabled = true; const ok = await registerPush(); setState(ok); btn.disabled = false; toast(ok ? "Notificaciones activadas" : "No se pudieron activar las notificaciones"); };
}
async function registerPush() {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !cfg.VAPID_PUBLIC_KEY || cfg.VAPID_PUBLIC_KEY.startsWith("YOUR_")) return false;
    const reg = await navigator.serviceWorker.ready; const perm = await Notification.requestPermission(); if (perm !== "granted") return false;
    let sub = await reg.pushManager.getSubscription(); if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.VAPID_PUBLIC_KEY) });
    const r = await supabase.from("push_subscriptions").upsert({ user_id: session.user.id, endpoint: sub.endpoint, subscription: sub.toJSON() }, { onConflict: "endpoint" });
    if (r.error) throw r.error;
    localStorage.setItem("push_subscribed", "1"); return true;
  } catch (e) { console.warn("Configuración de notificaciones:", e); return false }
}
function urlBase64ToUint8Array(base64String) { const padding = "=".repeat((4 - base64String.length % 4) % 4), base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/"), raw = atob(base64); return Uint8Array.from([...raw].map(c => c.charCodeAt(0))) }
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && session) {
    const stale = Date.now() - dataLoadedAt > 5 * 60 * 1000;
    if (stale) load().then(render).catch(() => {});
  }
});
window.addEventListener("online", () => { if (session) load().then(render).catch(() => {}); });
init();
