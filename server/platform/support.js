// ══════════════════════════════════════════════════════════════
// AIDE : contacts de l'équipe Pear, réglés par l'exploitant
//
//   PEAR_SUPPORT_EMAIL     adresse de contact (défaut : contact@pear.app,
//                          celle du pied de page du site)
//   PEAR_SUPPORT_WHATSAPP  numéro WhatsApp au format international, sans
//                          « + » ni espaces (ex. 221770000000) ; absent =
//                          pas de bouton WhatsApp
//   PEAR_SUPPORT_URL       centre d'aide en ligne (facultatif)
//
// Lisible sans être connecté : sur le site comme sur l'écran de connexion.
// ══════════════════════════════════════════════════════════════
function supportInfo() {
  const e = process.env;
  const email = String(e.PEAR_SUPPORT_EMAIL || 'contact@pear.app').trim();
  const wa = String(e.PEAR_SUPPORT_WHATSAPP || '').replace(/[^\d]/g, '');
  const url = String(e.PEAR_SUPPORT_URL || '').trim();
  return {
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null,
    whatsapp: wa.length >= 8 && wa.length <= 15 ? wa : null,
    url: /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null,
  };
}

const router = require('express').Router();
router.get('/api/platform/support', (req, res) => res.json(supportInfo()));

module.exports = router;
module.exports.supportInfo = supportInfo;
