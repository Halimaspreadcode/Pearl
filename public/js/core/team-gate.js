/* Connexion d'équipe et identité (voir server/auth/team-gate.js et
   server/auth/identity.js).

   · Quand un mot de passe d'équipe est défini, l'API répond 401 avec
     l'en-tête X-Team-Auth à toute requête sans session : on part sur la
     page de connexion (/login).
   · L'identité vient de la session (ID employé + code personnel), plus d'un
     choix fait dans le navigateur. Le mot de passe d'équipe ne donne que la
     consultation : une écriture répond 403 + X-Identity, et on propose la
     connexion par code. */
(function () {
  'use strict';
  var montre = false;
  var fetchOrig = window.fetch.bind(window);

  window.fetch = function () {
    return fetchOrig.apply(null, arguments).then(function (r) {
      if (r.status === 401 && r.headers.get('X-Team-Auth') === 'required') afficher(false);
      else if (r.status === 403 && r.headers.get('X-Identity') === 'required')
        afficher(true);
      return r;
    });
  };

  function style() {
    if (document.getElementById('tg-style')) return;
    var s = document.createElement('style');
    s.id = 'tg-style';
    s.textContent =
      '.tg-ro{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9999;display:flex;gap:10px;align-items:center;' +
      'background:var(--white,#fff);color:var(--dark,#1F2328);border:1px solid var(--line,#D0D7DE);border-radius:999px;' +
      'padding:7px 8px 7px 14px;font:600 12.5px Quicksand,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.12)}' +
      '.tg-ro button{border:0;border-radius:999px;background:#111214;color:#fff;font-weight:600;padding:5px 12px;cursor:pointer;font-family:inherit}' +
      'html[data-theme="dark"] .tg-ro button{background:#F4F4F5;color:#111}';
    document.head.appendChild(s);
  }

  // Connexion : une vraie page (/login, public/login.html), plus un écran
  // posé par-dessus l'app. On y part avec l'adresse courante pour revenir
  // au même endroit une fois connecté. `ecrire` : la page reste lisible,
  // la connexion sert à modifier (la page de connexion propose « Retour »).
  function afficher(ecrire) {
    if (montre) return;
    montre = true;
    if (/^\/(login|connexion)\b/.test(location.pathname)) return;
    var next = location.pathname + location.search + location.hash;
    location.href = '/login?next=' + encodeURIComponent(next) + (ecrire ? '&ecrire=1' : '');
  }

  // Bandeau discret en consultation seule : on sait pourquoi rien ne
  // s'enregistre, et on peut se connecter d'un clic.
  function bandeauLecture() {
    var go = function () {
      if (document.querySelector('.tg-ro')) return;
      style();
      var b = document.createElement('div');
      b.className = 'tg-ro';
      b.innerHTML = '<span>View only</span><button type="button">Sign in</button>';
      b.querySelector('button').addEventListener('click', function () { afficher(true); });
      document.body.appendChild(b);
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }

  // Identité de la session, lue au chargement. identity.js l'applique
  // (applyServerIdentity) dès qu'il est chargé, ou tout de suite s'il l'est.
  // `codes` : au moins un code personnel existe — la connexion par code
  // remplace alors le choix du nom. `exige` : écrire demande ce code.
  window.TeamIdentity = { actif: false, exige: false, codes: false, user: null, lecture: false, admin: false, pret: false };
  fetchOrig('/api/team/session', { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      window.TeamIdentity = { actif: !!j.actif, exige: !!j.exige, codes: !!j.codes, user: j.user || null,
        lecture: !!j.lecture, admin: !!j.admin, accounts: !!j.accounts, pret: true };
      if (j && j.actif && !j.ok) { afficher(false); return; }
      if (!j.user && !j.admin && (j.exige || (j.actif && j.lecture))) bandeauLecture();
      if (typeof window.applyServerIdentity === 'function') window.applyServerIdentity(window.TeamIdentity);
      // La barre dépend de qui l'on est (vue « Non connecté » comprise) :
      // on la redessine dès que la session est connue, quel que soit le mode.
      if (typeof window.applyNavMode === 'function') { try { window.applyNavMode(); } catch (e) {} }
    })
    .catch(function () { window.TeamIdentity.pret = true; if (typeof window.applyNavMode === 'function') { try { window.applyNavMode(); } catch (e) {} } });

  window.teamLogin = function () { afficher(true); };
  window.teamLogout = function () {
    try { localStorage.removeItem('fo-user'); } catch (e) {}
    var url = window.TeamIdentity && window.TeamIdentity.accounts ? '/api/team/account-logout' : '/api/team/logout';
    return fetchOrig(url, { method: 'POST', credentials: 'same-origin' })
      .then(function () { location.reload(); });
  };
})();
