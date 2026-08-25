import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { mountInstallButton } from "./pwa.js";
const cfg = window.APP_CONFIG;
const supabase = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const app = document.querySelector("#app");
let categories = [], products = [], activeCategory = "all";
let catalogLoadedAt = 0;
const money = n => new Intl.NumberFormat(cfg.LOCALE || "es-MX", { style: "currency", currency: cfg.CURRENCY || "MXN" }).format(Number(n || 0));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
const toast = msg => { const x = document.createElement("div"); x.className = "toast"; x.textContent = msg; document.body.append(x); setTimeout(() => x.remove(), 3500); };
const imageUrl = path => path ? (path.startsWith("http") ? path : `${cfg.SUPABASE_URL}/storage/v1/object/public/product-images/${path}`) : "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1200&q=80";
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function loadCatalog(force = false) {
  // Reutilizar datos recientes (menos de 2 min) salvo que se force
  if (!force && categories.length && Date.now() - catalogLoadedAt < 120000) return;

  let lastError = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      // Esperar un poco si la red acaba de despertar
      if (attempt > 1) await sleep(400 * attempt);
      if (!navigator.onLine) throw new Error("Sin conexión a internet");

      const [c, p] = await Promise.all([
        supabase.from("categories").select("*").eq("is_active", true).order("sort_order"),
        supabase.from("products").select("*, categories(name)").eq("is_published", true).order("sort_order")
      ]);
      if (c.error) throw c.error;
      if (p.error) throw p.error;
      categories = c.data || [];
      products = p.data || [];
      catalogLoadedAt = Date.now();
      return;
    } catch (err) {
      lastError = err;
      console.warn(`Carga catálogo intento ${attempt}:`, err?.message || err);
    }
  }
  throw lastError || new Error("No se pudo conectar con Supabase");
}
function shell() {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return `<header class="topbar"><div class="container" style="display:flex;width:100%;justify-content:space-between;align-items:center">
    <a class="brand" href="#/">MADERA&nbsp;CON&nbsp;ARTE<span></span></a>
    <nav class="nav">
      <a href="#catalogo">Catálogo</a>
      <a href="#proceso">Cómo trabajamos</a>
      <a href="#nosotros">Nosotros</a>
      <button class="theme-toggle" id="themeToggle" title="Cambiar tema" aria-label="Cambiar tema">${isDark ? "☀️" : "🌙"}</button>
      <span id="installSlot"></span>
      <a class="btn accent" href="#catalogo">Solicitar cotización</a>
    </nav>
  </div></header>`;
}
function initTheme() {
  const saved = localStorage.getItem("mca-theme");
  if (saved) document.documentElement.setAttribute("data-theme", saved);
  else if (window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.setAttribute("data-theme", "dark");
}
function bindThemeToggle() {
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  btn.onclick = () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    if (next === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("mca-theme", next === "dark" ? "dark" : "light");
    btn.textContent = next === "dark" ? "☀️" : "🌙";
  };
}
initTheme();
function home() {
  const shown = activeCategory === "all" ? products : products.filter(p => p.category_id === activeCategory);
  return shell() + `<main>
    <section class="hero container">
      <div>
        <div class="eyebrow">Taller de carpintería a medida</div>
        <h1>Muebles con <em>carácter</em>, hechos para tu espacio.</h1>
        <p>Explora nuestra colección, elige la madera y el acabado que más te guste, y solicita una cotización directamente desde la pieza que te inspire.</p>
        <div class="hero-actions">
          <a class="btn" href="#catalogo">Ver catálogo ↓</a>
          <a class="btn light" href="#proceso">Cómo trabajamos</a>
        </div>
      </div>
      <div class="tag">
        <div class="tag-eyebrow">Ficha del taller</div>
        <div class="tag-row"><span class="num">${products.length}</span><span class="lbl">piezas en la colección</span></div>
        <div class="tag-row"><span class="num">100%</span><span class="lbl">hecho a mano, a tu medida</span></div>
        <div class="tag-row"><span class="num">0</span><span class="lbl">compromiso al cotizar</span></div>
      </div>
    </section>
    <section class="trust container">
      <div class="trust-grid">
        <div class="trust-item"><span class="ic">🪵</span><b>Hecho a mano</b><span>Cada pieza se fabrica una por una en nuestro taller.</span></div>
        <div class="trust-item"><span class="ic">📐</span><b>A tu medida</b><span>Ajustamos dimensiones y detalles a tu espacio real.</span></div>
        <div class="trust-item"><span class="ic">🌳</span><b>Materiales seleccionados</b><span>Trabajamos con maderas y acabados de calidad.</span></div>
        <div class="trust-item"><span class="ic">✅</span><b>Cotización sin costo</b><span>Recibe un presupuesto claro antes de decidir.</span></div>
      </div>
    </section>
    <section id="catalogo" class="section container">
      <div class="section-head"><div><div class="eyebrow">Colección</div><h2>Elige tu pieza</h2></div></div>
      <div class="filters">
        <button class="pill ${activeCategory === "all" ? "active" : ""}" data-cat="all">Todas</button>
        ${categories.map(c => `<button class="pill ${activeCategory === c.id ? "active" : ""}" data-cat="${c.id}">${esc(c.name)}</button>`).join("")}
      </div>
      <div class="grid">${shown.length ? shown.map(productCard).join("") : `<div class="empty" style="grid-column:1/-1">Aún no hay piezas publicadas en esta categoría.</div>`}</div>
    </section>
    <section id="proceso" class="section tight container">
      <div class="section-head"><div><div class="eyebrow">Nuestro proceso</div><h2>Cómo trabajamos</h2></div></div>
      <div class="process">
        <div class="step reveal"><div class="n">01</div><h3>Elige tu pieza</h3><p>Explora el catálogo y encuentra el mueble que se adapta a lo que imaginas.</p></div>
        <div class="step reveal"><div class="n">02</div><h3>Personaliza</h3><p>Define medidas, material y acabado según tu espacio y estilo.</p></div>
        <div class="step reveal"><div class="n">03</div><h3>Recibe tu cotización</h3><p>Preparamos un presupuesto claro y sin compromiso para tu proyecto.</p></div>
        <div class="step reveal"><div class="n">04</div><h3>Fabricamos y entregamos</h3><p>Construimos tu pieza a mano y coordinamos la entrega contigo.</p></div>
      </div>
    </section>
    <section id="nosotros" class="section tight container">
      <div class="about reveal">
        <div>
          <div class="eyebrow">Sobre el taller</div>
          <h2>Cada proyecto se cotiza alrededor de tus necesidades exactas.</h2>
          <p>Elige un producto, cuéntanos tus medidas, materiales y acabados preferidos, y prepararemos una cotización profesional pensada para tu espacio.</p>
        </div>
        <div class="about-stats">
          <div><b>${products.length}</b><span>piezas en catálogo</span></div>
          <div><b>100%</b><span>fabricación artesanal</span></div>
        </div>
      </div>
    </section>
    <section class="section container">
      <div class="cta-banner reveal">
        <div class="eyebrow" style="justify-content:center">Empecemos</div>
        <h2>¿Tienes un proyecto en mente?</h2>
        <a class="btn accent" href="#catalogo">Explorar catálogo</a>
      </div>
    </section>
  </main>${footer()}`;
}
function footer() {
  return `<footer class="footer"><div class="container">
    <div class="footer-grid">
      <div>
        <a class="brand" href="#/">MADERA&nbsp;CON&nbsp;ARTE<span></span></a>
        <p>Taller de carpintería dedicado a muebles hechos a mano, a la medida de tu espacio y tu estilo.</p>
      </div>
      <div>
        <h4>Explorar</h4>
        <ul><li><a href="#catalogo">Catálogo</a></li><li><a href="#proceso">Cómo trabajamos</a></li><li><a href="#nosotros">Nosotros</a></li></ul>
      </div>
      <div>
        <h4>Contacto</h4>
        <ul>
          <li><a href="mailto:hola@maderaconarte.mx">hola@maderaconarte.mx</a></li>
          <li><a href="#catalogo">Solicitar cotización</a></li>
          <li><a href="/admin.html" style="opacity:.5;font-size:13px">Admin</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom"><span>© ${new Date().getFullYear()} Madera con Arte. Todos los derechos reservados.</span><span>Hecho a mano, con cuidado.</span></div>
  </div></footer>`;
}
function productCard(p, i) {
  const img = Array.isArray(p.images) && p.images.length ? imageUrl(p.images[0]) : imageUrl();
  return `<a class="card" style="animation-delay:${Math.min(i * 60, 300)}ms" href="#producto/${p.id}"><div class="product-img"><img loading="lazy" src="${esc(img)}" alt="${esc(p.name)}"></div><div class="card-body"><div class="card-title">${esc(p.name)}</div><div class="card-meta">${esc(p.categories?.name || "Mueble a medida")}</div>${p.starting_price ? `<div class="price">Desde ${money(p.starting_price)}</div>` : `<div class="price">Solicitar cotización</div>`}</div></a>`;
}
async function productPage(id) {
  const { data: p, error } = await supabase.from("products").select("*, categories(name), product_options(*, option_values(*))").eq("id", id).eq("is_published", true).single();
  if (error) { app.innerHTML = shell() + `<main class="container section"><div class="empty">No encontramos esta pieza.</div></main>` + footer(); return }
  const { data: materials } = await supabase.from("materials").select("*").eq("is_active", true).order("name");
  const { data: finishes } = await supabase.from("finishes").select("*").eq("is_active", true).order("name");
  const imgs = Array.isArray(p.images) && p.images.length ? p.images : [imageUrl()];
  app.innerHTML = shell() + `<main class="container detail"><div><a class="back-link" href="#catalogo">← Volver al catálogo</a><div class="detail-gallery">${imgs.map(x => `<img src="${esc(imageUrl(x))}" alt="${esc(p.name)}">`).join("")}</div></div>
  <aside class="detail-panel"><div class="eyebrow">${esc(p.categories?.name || "Personalizado")}</div><h1>${esc(p.name)}</h1><p class="muted">${esc(p.description || "Hecho a la medida, con materiales, dimensiones y acabados configurables.")}</p>
  <div class="specs">${p.width ? spec("Ancho", p.width) : ""}${p.depth ? spec("Profundidad", p.depth) : ""}${p.height ? spec("Alto", p.height) : ""}${p.lead_time ? spec("Tiempo de entrega", p.lead_time) : ""}</div>
  ${p.starting_price ? `<div class="detail-price">Desde ${money(p.starting_price)}</div>` : ""}
  <button id="quoteBtn" class="btn accent" style="width:100%">Solicitar cotización</button></aside></main>${footer()}`;
  document.querySelector("#quoteBtn").onclick = () => openQuote(p, materials || [], finishes || []);
}
function spec(label, value) { return `<div class="spec"><small>${esc(label)}</small><b>${esc(value)}</b></div>` }
function openQuote(p, materials, finishes) {
  const backdrop = document.createElement("div"); backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `<div class="modal"><div class="modal-head"><div><div class="eyebrow">Solicitud de cotización</div><h2 style="margin:4px 0">${esc(p.name)}</h2></div><button class="close" aria-label="Cerrar">×</button></div>
  <form class="form" id="quoteForm">
    <div class="form-grid"><div class="field"><label>Nombre *</label><input name="customer_name" required></div><div class="field"><label>Teléfono *</label><input name="customer_phone" required></div></div>
    <div class="form-grid"><div class="field"><label>Correo electrónico</label><input type="email" name="customer_email"></div><div class="field"><label>Ciudad / zona</label><input name="location"></div></div>
    <div class="form-grid"><div class="field"><label>Ancho</label><input name="width" placeholder="ej. 180 cm"></div><div class="field"><label>Profundidad</label><input name="depth" placeholder="ej. 90 cm"></div></div>
    <div class="form-grid"><div class="field"><label>Alto</label><input name="height" placeholder="ej. 75 cm"></div><div class="field"><label>Material preferido</label><select name="material_id"><option value="">Elegir</option>${materials.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></div></div>
    <div class="field"><label>Acabado / color</label><select name="finish_id"><option value="">Elegir</option>${finishes.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</select></div>
    <div class="field"><label>Detalles del proyecto</label><textarea name="message" placeholder="Cuéntanos qué tienes en mente…"></textarea></div>
    <div class="field"><label>Foto de referencia (opcional)</label><input type="file" name="attachment" accept="image/*"></div>
    <button class="btn accent" type="submit">Enviar solicitud</button><div class="form-note">Revisaremos tu solicitud y te contactaremos con una cotización profesional.</div>
  </form></div>`;
  document.body.append(backdrop); backdrop.querySelector(".close").onclick = () => backdrop.remove();
  backdrop.addEventListener("click", e => { if (e.target === backdrop) backdrop.remove(); });
  backdrop.querySelector("#quoteForm").onsubmit = async e => {
    e.preventDefault(); const btn = e.submitter; btn.disabled = true; btn.textContent = "Enviando…";
    try {
      const fd = new FormData(e.currentTarget); let attachment_path = null;
      const file = fd.get("attachment");
      const { data: quote, error } = await supabase.from("quote_requests").insert({
        product_id: p.id,
        customer_name: fd.get("customer_name"),
        customer_phone: fd.get("customer_phone"),
        customer_email: fd.get("customer_email") || null,
        location: fd.get("location") || null,
        width: fd.get("width") || null,
        depth: fd.get("depth") || null,
        height: fd.get("height") || null,
        material_id: fd.get("material_id") || null,
        finish_id: fd.get("finish_id") || null,
        message: fd.get("message") || null
      }).select("id").single();
      if (error) throw error;
      if (file?.size) {
        const path = `${quote.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const up = await supabase.storage.from("quote-attachments").upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
        await supabase.from("quote_attachments").insert({ quote_id: quote.id, path, file_name: file.name, mime_type: file.type, size_bytes: file.size });
      }
      backdrop.remove(); toast("Solicitud enviada. Nos pondremos en contacto contigo."); window.location.hash = "#catalogo";
    } catch (err) { console.error(err); toast(err.message || "No se pudo enviar la solicitud."); btn.disabled = false; btn.textContent = "Enviar solicitud"; }
  };
}
function setupReveal() {
  const els = document.querySelectorAll(".reveal");
  if (!els.length) return;
  if (!("IntersectionObserver" in window)) { els.forEach(el => el.classList.add("in")); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add("in"); io.unobserve(entry.target); } });
  }, { threshold: 0.15 });
  els.forEach(el => io.observe(el));
}
function bindFilters() {
  document.querySelectorAll("[data-cat]").forEach(b => b.onclick = () => {
    activeCategory = b.dataset.cat; app.innerHTML = home(); bindFilters(); setupReveal();
  });
}
async function router(opts = {}) {
  const force = !!opts.force;
  try {
    if (force || !categories.length) await loadCatalog(force);
    const hash = location.hash || "#/";
    if (hash.startsWith("#producto/")) { await productPage(hash.split("/")[1]); setupReveal(); }
    else { app.innerHTML = home(); bindFilters(); setupReveal(); }
    bindThemeToggle();
    const slot = document.querySelector("#installSlot"); if (slot) mountInstallButton(slot, { className: "btn light" });
  } catch (e) {
    console.error(e);
    const msg = !navigator.onLine
      ? "Sin conexión. Revisa tu internet e intenta de nuevo."
      : "No se pudo conectar con el servidor. Suele pasar al reabrir la app tras un rato.";
    app.innerHTML = `<main class="container section"><div class="empty" style="display:grid;gap:16px;justify-items:center;max-width:420px;margin:40px auto;text-align:center">
      <div>${esc(msg)}</div>
      <button class="btn accent" id="retryLoad">Reintentar</button>
    </div></main>`;
    document.getElementById("retryLoad")?.addEventListener("click", () => {
      app.innerHTML = `<main class="container section"><div class="empty">Conectando…</div></main>`;
      router({ force: true });
    });
  }
}

window.addEventListener("hashchange", () => router());
window.addEventListener("online", () => router({ force: true }));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    const stale = Date.now() - catalogLoadedAt > 5 * 60 * 1000;
    if (stale || !categories.length) router({ force: true });
  }
});
window.addEventListener("pageshow", e => {
  if (e.persisted) router({ force: true });
});

router();