// Shared PWA helper: registers the service worker on every page and
// exposes a reusable "Instalar app" install button.
let deferredPrompt = null;
const listeners = [];

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(console.error);
}

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredPrompt = e;
  listeners.forEach(fn => fn(true));
});
window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  listeners.forEach(fn => fn(false));
});

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * Mounts an "Instalar app" button into `container` (an existing DOM node).
 * Shows/hides itself automatically based on installability.
 */
export function mountInstallButton(container, { className = "btn light" } = {}) {
  if (isStandalone()) return; // already installed, nothing to do
  const btn = document.createElement("button");
  btn.className = className;
  btn.textContent = "Instalar app";
  btn.style.display = deferredPrompt ? "inline-flex" : (isIOS() ? "inline-flex" : "none");
  btn.onclick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      btn.style.display = "none";
    } else if (isIOS()) {
      alert("Para instalar: toca el ícono de compartir en Safari y elige \"Añadir a pantalla de inicio\".");
    }
  };
  listeners.push(show => { btn.style.display = show ? "inline-flex" : "none" });
  container.appendChild(btn);
  return btn;
}
