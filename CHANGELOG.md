# Changelog

## IA connectées

- Une IA d'entreprise (Copilot, Claude, agent maison) peut piloter Pear :
  accès créé dans Paramètres › IA connectées, droits par domaine (équipes,
  membres, indicateurs, modules) et par site, jeton qui expire et se révoque.
- API publique `/api/v1` et serveur MCP `/api/v1/mcp` sur les mêmes
  opérations (voir `docs/API-IA.md`).
- Garde-fous : pas de suppression, pas de propriétaire ni d'administrateur,
  pas d'absences pour une IA.
- Journal avant / après de chaque changement d'équipes, personnes,
  indicateurs, modules et accès IA, qu'il vienne d'une personne ou d'une IA.

## 0.1.0 — Pear

Point de départ de Pear, issu d'un outil interne de pilotage d'équipe.

- Renommage de l'application en **Pear** (interface, documents générés,
  mails, scripts, service système).
- Suppression de toutes les données et contenus propres à l'organisation
  d'origine : formations et banques de quiz métier, connecteur de ticketing
  externe, démonstrations et captures, scripts de migration de l'ancienne
  installation, noms de personnes dans le code et les tests.
- Plus de mot de passe d'approbation connu par défaut.
- Assistant IA : fournisseur par défaut neutre (API compatible OpenAI).
- `npm test` corrigé pour Node 22.
