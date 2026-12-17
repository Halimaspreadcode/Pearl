// ══════════════════════════════════════════════════════════════
// BOUTON « ŒIL » SUR TOUS LES CHAMPS MOT DE PASSE
// Traité globalement plutôt que champ par champ : plusieurs écrans
// (modales, pages admin) créent leurs champs à la volée, et un
// MutationObserver les couvre sans avoir à modifier chaque appel.
// ══════════════════════════════════════════════════════════════
const PW_EYE_OPEN = '<svg class="ion" viewBox="0 0 512 512" aria-hidden="true"><path d="M255.66 112c-77.94 0-157.89 45.11-220.83 135.33a16 16 0 0 0-.27 17.77C82.92 340.8 161.8 400 255.66 400c92.84 0 173.34-59.38 221.79-135.25a16.14 16.14 0 0 0 0-17.47C428.89 172.28 347.8 112 255.66 112" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><circle cx="256" cy="256" r="80" fill="none" stroke="currentColor" stroke-miterlimit="10" stroke-width="32"/></svg>';
const PW_EYE_OFF  = '<svg class="ion" viewBox="0 0 512 512" aria-hidden="true"><path d="M432 448a15.92 15.92 0 0 1-11.31-4.69l-352-352a16 16 0 0 1 22.62-22.62l352 352A16 16 0 0 1 432 448M255.66 384c-41.49 0-81.5-12.28-118.92-36.5-34.07-22-64.74-53.51-88.7-91v-.08c19.94-28.57 41.78-52.73 65.24-72.21a2 2 0 0 0 .14-2.94L93.5 161.38a2 2 0 0 0-2.71-.12c-24.92 21-48.05 46.76-69.08 76.92a31.92 31.92 0 0 0-.64 35.54c26.41 41.33 60.4 76.14 98.28 100.65C162 402 207.9 416 255.66 416a239.1 239.1 0 0 0 75.8-12.58 2 2 0 0 0 .77-3.31l-21.58-21.58a4 4 0 0 0-3.83-1 204.8 204.8 0 0 1-51.16 6.47M490.84 238.6c-26.46-40.92-60.79-75.68-99.27-100.53C349 110.55 302 96 255.66 96a227.3 227.3 0 0 0-74.89 12.83 2 2 0 0 0-.75 3.31l21.55 21.55a4 4 0 0 0 3.88 1 192.8 192.8 0 0 1 50.21-6.69c40.69 0 80.58 12.43 118.55 37 34.71 22.4 65.74 53.88 89.76 91a.13.13 0 0 1 0 .16 310.7 310.7 0 0 1-64.12 72.73 2 2 0 0 0-.15 2.95l19.9 19.89a2 2 0 0 0 2.7.13 343.5 343.5 0 0 0 68.64-78.48 32.2 32.2 0 0 0-.1-34.78"/><path d="M256 160a96 96 0 0 0-21.37 2.4 2 2 0 0 0-1 3.38l112.59 112.56a2 2 0 0 0 3.38-1A96 96 0 0 0 256 160M165.78 233.66a2 2 0 0 0-3.38 1 96 96 0 0 0 115 115 2 2 0 0 0 1-3.38Z"/></svg>';

function attachPwEye(input) {
  if (!input || input.dataset.pwEye === '1') return;
  // Un champ déjà enveloppé (re-render partiel) ne doit pas l'être deux fois.
  if (input.parentElement?.classList.contains('pw-wrap')) { input.dataset.pwEye = '1'; return; }
  input.dataset.pwEye = '1';

  const wrap = document.createElement('span');
  wrap.className = 'pw-wrap';
  // Le conteneur reprend les contraintes de mise en page du champ
  // (flex:1, largeurs) : sinon un champ en ligne perdrait son gabarit.
  const cs = input.style;
  if (cs.flex)     { wrap.style.flex = cs.flex; cs.flex = ''; }
  if (cs.width)    { wrap.style.width = cs.width; }
  if (cs.maxWidth) { wrap.style.maxWidth = cs.maxWidth; cs.maxWidth = ''; }
  if (cs.minWidth) { wrap.style.minWidth = cs.minWidth; cs.minWidth = ''; }
  if (cs.marginBottom) { wrap.style.marginBottom = cs.marginBottom; cs.marginBottom = ''; }

  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pw-eye';
  btn.innerHTML = PW_EYE_OPEN;
  btn.setAttribute('aria-label', 'Show password');
  btn.title = 'Show password';
  btn.tabIndex = -1; // ne coupe pas l'enchaînement champ → bouton de validation

  btn.addEventListener('click', e => {
    e.preventDefault();
    const shown = input.type === 'text';
    input.type = shown ? 'password' : 'text';
    btn.innerHTML = shown ? PW_EYE_OPEN : PW_EYE_OFF;
    const label = shown ? 'Show password' : 'Hide password';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    input.focus();
  });

  wrap.appendChild(btn);
}

function scanPwFields(root) {
  (root || document).querySelectorAll('input[type="password"]').forEach(attachPwEye);
}

document.addEventListener('DOMContentLoaded', () => {
  scanPwFields();
  // Les champs créés après coup (modales, rendus dynamiques) sont
  // équipés à leur arrivée dans le document.
  new MutationObserver(muts => {
    for (const m of muts)
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches?.('input[type="password"]')) attachPwEye(n);
        else scanPwFields(n);
      }
  }).observe(document.body, { childList: true, subtree: true });
});
