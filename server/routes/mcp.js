// ══════════════════════════════════════════════════════════════
// SERVEUR MCP (Model Context Protocol)
//
// Copilot, Claude ou l'agent maison d'une entreprise se branchent sur
// Pear sans développement : ils voient les opérations de
// services/ai-ops.js comme des outils MCP.
//
// Transport « Streamable HTTP » sans état : chaque POST porte un message
// JSON-RPC (ou un lot), la réponse est du JSON. Pas de flux SSE, pas de
// session : l'IA est authentifiée à chaque appel par son jeton
// (routes/api-v1.js, requireAgent), et ne voit que les outils que ses
// droits permettent.
// ══════════════════════════════════════════════════════════════
const ops = require('../services/ai-ops');

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const pkg = (() => { try { return require('../../package.json'); } catch { return { version: '0.0.0' }; } })();

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });

const INSTRUCTIONS = [
  "Pear est l'outil de pilotage d'équipe de cette organisation.",
  'Commencez par whoami pour connaître vos droits et vos sites.',
  "Les personnes sont désignées par leur nom (list_people), les équipes par leur id (list_teams), les indicateurs par leur id (list_metrics).",
  "Une IA ne supprime ni personne, ni membre, ni indicateur, ni valeur saisie, et ne touche pas aux propriétaires ni aux administrateurs : proposez ces actions à une personne.",
  "Chaque modification est enregistrée dans le journal de l'organisation, à votre nom.",
].join(' ');

function toolOf(o) {
  return { name: o.name, description: o.description, inputSchema: o.input,
    annotations: { readOnlyHint: !o.scope || o.scope.endsWith(':read'), destructiveHint: o.name === 'delete_team', openWorldHint: o.name === 'invite_member' } };
}

async function handleOne(req, msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg && msg.id, -32600, 'Requête JSON-RPC invalide');
  const isNotification = msg.id === undefined || msg.id === null;
  const { id, method, params = {} } = msg;
  if (isNotification) return null;                    // notifications/initialized, cancelled…
  switch (method) {
    case 'initialize': {
      const asked = params && params.protocolVersion;
      return rpcResult(id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'pear', title: 'Pear', version: pkg.version },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping': return rpcResult(id, {});
    case 'tools/list': return rpcResult(id, { tools: ops.opsFor(req.aiAgent).map(toolOf) });
    case 'tools/call': {
      const name = params && params.name;
      if (!ops.OPS.some(o => o.name === name)) return rpcError(id, -32602, `Outil inconnu : ${name}`);
      try {
        const out = await ops.run(name, req, (params && params.arguments) || {});
        return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
      } catch (e) {
        if (!e.status) console.error('[mcp]', e);
        return rpcResult(id, { content: [{ type: 'text', text: e.status ? e.message : 'Erreur interne de Pear.' }], isError: true });
      }
    }
    case 'resources/list': return rpcResult(id, { resources: [] });
    case 'prompts/list': return rpcResult(id, { prompts: [] });
    default: return rpcError(id, -32601, `Méthode non prise en charge : ${method}`);
  }
}

async function handler(req, res) {
  req.aiVia = 'mcp';
  const body = req.body;
  if (body == null || (typeof body !== 'object')) return res.status(400).json(rpcError(null, -32700, 'Corps JSON attendu'));
  if (Array.isArray(body)) {
    if (!body.length) return res.status(400).json(rpcError(null, -32600, 'Lot vide'));
    const out = (await Promise.all(body.slice(0, 50).map(m => handleOne(req, m)))).filter(Boolean);
    return out.length ? res.json(out) : res.status(202).end();
  }
  const r = await handleOne(req, body);
  if (!r) return res.status(202).end();
  res.json(r);
}

module.exports = { handler, VERSIONS };
