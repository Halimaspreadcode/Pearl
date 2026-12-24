# IA connectées : API publique et serveur MCP

Dans les grandes entreprises, une IA (Copilot, Claude, un agent maison) pilote
souvent les outils. Pear lui ouvre un accès à part, réglé par un
administrateur dans **Paramètres › IA connectées**.

## L'accès

- **Nom** : il signe chaque action de l'IA dans le journal (« IA · Copilot RH »).
- **Droits par domaine**, chacun à *aucun*, *lire* ou *modifier* :
  équipes et personnes, membres et rôles, indicateurs, modules.
- **Sites** : tous, ou une liste. L'IA ne voit et ne modifie que ceux-là.
- **Jeton** `pear_<organisation>_<secret>` : montré une seule fois, il expire
  (30 jours, 90 jours ou 1 an) et se révoque d'un clic. Pear ne garde que son
  empreinte SHA-256.
- Seuls le propriétaire et les administrateurs gèrent ces accès (pas les
  managers).

## Garde-fous

Quels que soient ses droits, une IA :

- ne supprime ni personne, ni membre, ni indicateur, ni valeur saisie ;
- ne nomme, ne modifie ni ne retire de propriétaire ou d'administrateur
  (rôles permis : manager, agent, observer) ;
- n'a aucun accès aux absences (données RH).

Chaque écriture est enregistrée dans le journal de l'organisation, avec
l'état avant et après (`Paramètres › IA connectées › Activité des IA`, et
`Organisation › Journal`, filtre « IA »). Les changements faits par les
personnes sur les équipes, les sites et les indicateurs y figurent aussi.

## API REST

`Authorization: Bearer pear_…` sur chaque appel. Le jeton suffit à désigner
l'organisation (pas de cookie, pas de sous-domaine requis).

| Méthode | Chemin | Droit |
|---|---|---|
| GET | `/api/v1` | liste des opérations permises |
| GET | `/api/v1/me` | — |
| GET | `/api/v1/sites` | équipes : lire |
| GET, POST | `/api/v1/teams` | équipes : lire / modifier |
| PATCH, DELETE | `/api/v1/teams/:id` | équipes : modifier |
| GET, POST | `/api/v1/people` | équipes : lire / modifier |
| PATCH | `/api/v1/people/:nom` | équipes : modifier |
| GET | `/api/v1/members` | membres : lire |
| POST | `/api/v1/members/invites` | membres : modifier |
| PATCH | `/api/v1/members/:user_id` | membres : modifier |
| GET, POST | `/api/v1/metrics` | indicateurs : lire / modifier |
| PATCH | `/api/v1/metrics/:id` | indicateurs : modifier |
| POST | `/api/v1/metrics/:id/entries` | indicateurs : modifier |
| GET | `/api/v1/modules` | modules : lire |
| PUT | `/api/v1/modules/:id` `{ "active": true }` | modules : modifier |

Les suppressions de personnes, membres, indicateurs et valeurs répondent 403.

## Serveur MCP

`POST /api/v1/mcp`, transport HTTP « streamable » sans état (réponses JSON,
pas de flux). L'IA ne voit que les outils que ses droits permettent.

```json
{
  "mcpServers": {
    "pear": {
      "type": "http",
      "url": "https://<votre-espace>/api/v1/mcp",
      "headers": { "Authorization": "Bearer pear_…" }
    }
  }
}
```

Outils : `whoami`, `list_sites`, `list_teams`, `create_team`, `update_team`,
`delete_team`, `list_people`, `add_person`, `update_person`, `list_members`,
`invite_member`, `update_member`, `list_metrics`, `create_metric`,
`update_metric`, `add_metric_entries`, `list_modules`, `set_module`.

## Code

- `server/platform/ai-agents.js` : accès, jetons, droits.
- `server/services/ai-ops.js` : les opérations et leurs garde-fous (communes à l'API et au MCP).
- `server/routes/api-v1.js` : API REST et gestion des accès ; `server/routes/mcp.js` : MCP.
- `server/core/journal.js` : journal avant / après, personnes et IA.
- `public/js/pages/config/ai-agents.js` : l'écran.
