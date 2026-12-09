// Painel do administrador: usuários (online, último acesso, uso de hoje), uso das APIs e exclusão de usuário.
import { sendError, httpError } from './_lib.js';
import { admin, requireAdmin, adminConfigurado } from './_admin.js';

const ONLINE_MS = 3 * 60_000; // visto nos últimos 3 minutos = online

export default async function handler(req, res) {
  try {
    const eu = await requireAdmin(req);
    res.setHeader('Cache-Control', 'no-store');
    if (!adminConfigurado()) {
      res.status(200).json({ configurado: false });
      return;
    }
    const a = await admin();

    if (req.method === 'POST') {
      const { acao, uid } = req.body || {};
      if (acao !== 'excluir' || typeof uid !== 'string' || !/^[\w-]{6,128}$/.test(uid)) throw httpError(400, 'Pedido inválido.');
      if (uid === eu.uid) throw httpError(400, 'Você não pode excluir a sua própria conta de administrador.');
      await a.auth.deleteUser(uid).catch((e) => { if (e.code !== 'auth/user-not-found') throw e; });
      await a.db.ref(`users/${uid}`).remove();
      res.status(200).json({ ok: true });
      return;
    }

    const dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const [lista, stats] = await Promise.all([
      a.auth.listUsers(1000),
      a.db.ref('stats').once('value').then((s) => s.val() || {}),
    ]);
    const contas = lista.users.slice(0, 500);
    const extras = await Promise.all(contas.map(async (u) => {
      const [perfil, online, uso] = await Promise.all([
        a.db.ref(`users/${u.uid}/profile`).once('value').then((s) => s.val()).catch(() => null),
        a.db.ref(`users/${u.uid}/online`).once('value').then((s) => s.val()).catch(() => null),
        a.db.ref(`users/${u.uid}/uso/${dia}`).once('value').then((s) => s.val()).catch(() => null),
      ]);
      return { perfil, online, uso };
    }));
    const agora = Date.now();
    const usuarios = contas.map((u, i) => {
      const { perfil, online, uso } = extras[i];
      const visto = Number(online?.em) || 0;
      return {
        uid: u.uid,
        email: u.email || '',
        nome: perfil ? `${perfil.nome || ''} ${perfil.sobrenome || ''}`.trim() : (u.displayName || ''),
        idiomas: perfil?.idiomas || [],
        humor: perfil?.humor || null,
        criado: u.metadata.creationTime,
        ultimoLogin: u.metadata.lastSignInTime,
        vistoEm: visto || null,
        online: !!visto && agora - visto < ONLINE_MS,
        pagina: online?.pagina || '',
        usoHojeSeg: Number(uso) || 0,
        admin: u.uid === eu.uid,
      };
    }).sort((x, y) => (y.online - x.online) || ((y.vistoEm || 0) - (x.vistoEm || 0)));

    const dias = Object.entries(stats.dias || {}).sort(([x], [y]) => (x < y ? 1 : -1)).slice(0, 31);
    res.status(200).json({
      configurado: true,
      dia,
      usuarios,
      total: stats.total || {},
      dias: Object.fromEntries(dias),
    });
  } catch (err) {
    sendError(res, err);
  }
}
