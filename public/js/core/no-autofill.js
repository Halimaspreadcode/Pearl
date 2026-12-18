/* Champs de recherche : le navigateur ne doit jamais les remplir.
 *
 * Chrome range un e-mail enregistré dans le premier champ texte qu'il
 * trouve près d'un mot de passe, même avec autocomplete="off". On protège
 * donc tous les champs de recherche de l'app, ceux d'aujourd'hui et ceux
 * que les pages ajoutent ensuite :
 *   · attributs qui écartent Chrome et les gestionnaires de mots de passe ;
 *   · lecture seule jusqu'au premier clic ou focus (Chrome ne remplit pas
 *     un champ en lecture seule) ;
 *   · et, en dernier recours, on vide une valeur posée par le navigateur.
 */
(function () {
  const SEL = 'input[type="search"], input[role="searchbox"], input[data-search], input[placeholder*="echerch"], input[placeholder*="earch"], input[placeholder*="iltrer"], input[placeholder*="ilter"]';
  const isAuto = el => { try { return el.matches(':autofill') || el.matches(':-webkit-autofill'); } catch (e) { return false; } };
  const looksLikeEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  function purge(el) {
    if (el.value && (isAuto(el) || (!el.dataset.typed && looksLikeEmail(el.value)))) {
      el.value = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function guard(el) {
    if (el.dataset.noAutofill || el.type === 'password' || el.type === 'email') return;
    el.dataset.noAutofill = '1';
    el.setAttribute('autocomplete', 'off');
    el.setAttribute('data-1p-ignore', '');
    el.setAttribute('data-lpignore', 'true');
    el.setAttribute('data-form-type', 'other');
    if (!el.name) el.name = 'pear-q-' + Math.random().toString(36).slice(2, 8);
    if (document.activeElement !== el && !el.readOnly) {
      el.readOnly = true;
      el.dataset.roGuard = '1';
    }
    const unlock = () => { if (el.dataset.roGuard) { el.readOnly = false; delete el.dataset.roGuard; } };
    el.addEventListener('pointerdown', unlock);
    el.addEventListener('focus', unlock);
    el.addEventListener('keydown', () => { el.dataset.typed = '1'; });
    el.addEventListener('paste', () => { el.dataset.typed = '1'; });
    el.addEventListener('drop', () => { el.dataset.typed = '1'; });
    el.addEventListener('input', ev => { if (!ev.isTrusted || !el.dataset.typed) purge(el); });
    purge(el);
    setTimeout(() => purge(el), 800);
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches(SEL)) guard(root);
    root.querySelectorAll(SEL).forEach(guard);
  }

  const start = () => {
    scan(document);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && scan(n))))
      .observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('pageshow', () => document.querySelectorAll('[data-no-autofill]').forEach(purge));
})();
