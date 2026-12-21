import { createHash } from 'node:crypto'
import logoSvg from '../renderer/src/assets/logo.svg?raw'

export interface LaunchArtwork { title: string; hero?: string; cover?: string; logo?: string; accent?: string }
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const imageUrl = (value?: string) => value && /^(?:https:\/\/|appjeux:\/\/img\/)/i.test(value) ? escapeHtml(value) : ''

const SCRIPT = `
const api = window.launchScreen;
document.querySelectorAll('[data-dismiss]').forEach(b => b.addEventListener('click', () => api.dismiss()));
document.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); api.dismiss(); } });
document.querySelectorAll('img').forEach(img => {
  const loaded = () => img.classList.add('loaded');
  const failed = () => { img.hidden = true; if (img.classList.contains('logo')) document.querySelector('h1').hidden = false; };
  img.addEventListener('load', loaded); img.addEventListener('error', failed);
  if (img.complete) { if (img.naturalWidth) loaded(); else failed(); }
});
api.onState(state => {
  if (state === 'waiting') { document.querySelector('.waiting').hidden = false; document.querySelector('.status').textContent = 'Démarrage en cours…'; }
  if (state === 'leaving') document.body.classList.add('leaving');
});
// Seul Retour/B est lu ici. Relâcher le bouton avant de l'utiliser sur ce nouvel écran.
const held = new Map(); let active = true;
const readPads = () => {
  if (!active) return;
  if (!document.hasFocus()) { held.clear(); requestAnimationFrame(readPads); return; }
  for (const p of navigator.getGamepads?.() || []) {
    if (!p) continue;
    const down = !!p.buttons[1]?.pressed;
    if (held.has(p.index) && down && !held.get(p.index)) api.dismiss();
    held.set(p.index, down);
  }
  requestAnimationFrame(readPads);
};
document.addEventListener('visibilitychange', () => { if (document.hidden) held.clear(); });
window.addEventListener('pagehide', () => { active = false; });
requestAnimationFrame(() => { readPads(); requestAnimationFrame(() => api.ready()); });
`

/** Page autonome : pas de framework, réseau limité aux images et aucun accès à l'API principale. */
export function launchTransitionPage(art: LaunchArtwork): string {
  const hero = imageUrl(art.hero) || imageUrl(art.cover)
  const cover = imageUrl(art.cover)
  const logo = imageUrl(art.logo)
  const accent = /^#[0-9a-f]{6}$/i.test(art.accent ?? '') ? art.accent : '#8062ff'
  const scriptHash = createHash('sha256').update(SCRIPT).digest('base64')
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src appjeux: https:; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'; base-uri 'none'; form-action 'none'">
<title>Lancement — ${escapeHtml(art.title)}</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#080b13;color:#f5f5fc;font-family:'Segoe UI',sans-serif}body{--accent:${accent};animation:appear .2s ease-out}button{font:inherit}button:focus-visible{outline:2px solid var(--accent);outline-offset:6px}[hidden]{display:none!important}
.background{position:absolute;inset:-2%;width:104%;height:104%;object-fit:cover;opacity:0;filter:saturate(.72);transform:scale(1.015);animation:drift 35s ease-in-out infinite alternate;transition:opacity .7s ease}.background.loaded{opacity:.52}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,11,19,.2),rgba(8,11,19,.16) 30%,rgba(8,11,19,.92)),radial-gradient(ellipse at center,transparent 12%,rgba(8,11,19,.65) 100%)}
main{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8vh 8vw;text-align:center;gap:36px}h1{font-size:clamp(32px,4.5vw,76px);font-weight:650;letter-spacing:-.035em;max-width:1000px;margin:0;text-wrap:balance;text-shadow:0 3px 25px #0008}.logo{max-width:min(600px,64vw);max-height:28vh;object-fit:contain;filter:drop-shadow(0 8px 20px #0008);opacity:0;transition:opacity .4s}.logo.loaded{opacity:1}.cover{width:clamp(95px,11vw,180px);max-height:32vh;object-fit:cover;border-radius:12px;box-shadow:0 18px 60px #0008;opacity:0;transition:opacity .4s}.cover.loaded{opacity:1}
.loading{display:flex;flex-direction:column;align-items:center;gap:17px}.status{font-size:15px;font-weight:500;color:#e6e5f0;letter-spacing:.02em}.loader{width:100px;height:3px;position:relative;border-radius:9px;overflow:hidden;background:#ffffff18}.loader:after{content:'';position:absolute;inset:0;width:44%;border-radius:9px;background:var(--accent);animation:load 1.6s ease-in-out infinite alternate}
.waiting{font-size:14px;color:#bbb9ca}.waiting p{margin:0 0 14px}.waiting button{padding:10px 17px;color:white;border:1px solid #ffffff30;background:#ffffff12;border-radius:9px;cursor:pointer}.dismiss{position:absolute;right:38px;bottom:30px;background:none;border:0;color:#c2bfd0;font-size:13px;padding:12px;cursor:pointer}.dismiss span{opacity:.65;margin-left:10px}.brand{position:absolute;left:45px;bottom:42px;display:flex;align-items:center;gap:10px;letter-spacing:.04em;font-weight:600;color:#b6b1c8;font-size:13px}.leaving main,.leaving .brand,.leaving .dismiss{opacity:0;transition:opacity .18s ease}
@keyframes load{from{transform:translateX(-20%)}to{transform:translateX(150%)}}@keyframes drift{to{transform:scale(1.055) translateX(.5%)}}@keyframes appear{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:reduce){body,.background{animation:none}.loader:after{animation:none;width:100%;opacity:.65}}@media(max-height:600px){main{gap:22px}.logo{max-height:24vh}.cover{max-height:24vh}.dismiss{bottom:12px}.brand{bottom:24px}}
.brand svg{width:26px;height:26px}</style></head><body>${hero ? `<img class="background" src="${hero}" alt="" draggable="false">` : ''}<div class="shade"></div><main>
${logo ? `<img class="logo" src="${logo}" alt="${escapeHtml(art.title)}" draggable="false">` : cover ? `<img class="cover" src="${cover}" alt="" draggable="false">` : ''}
<h1${logo ? ' hidden' : ''}>${escapeHtml(art.title)}</h1><div class="loading" role="status"><div class="loader" aria-hidden="true"></div><span class="status">Lancement…</span></div>
<div class="waiting" hidden><p>Le démarrage prend un peu de temps.</p><button data-dismiss>Afficher les fenêtres</button></div></main><div class="brand" aria-hidden="true">${logoSvg}AppJeux</div><button class="dismiss" data-dismiss>Masquer<span>Échap · B / Retour</span></button><script>${SCRIPT}</script></body></html>`
}
