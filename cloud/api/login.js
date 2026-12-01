const { createHmac, randomBytes, pbkdf2 } = require('node:crypto');
const { promisify } = require('node:util');
const { json, fail, method, env, db, constantEqual, guardOrigin, clientIp } = require('../lib/api');

const derive = promisify(pbkdf2);
const SESSION_MS = 8 * 60 * 60 * 1000;
// Limite de tentativas erradas por IP, agora centralizado na tabela login_attempts do
// Supabase: o contador é compartilhado entre todas as instâncias da Function, ao
// contrário do Map em memória anterior (que só valia por instância).
const MAX_FAILURES = 8, WINDOW_MS = 10 * 60 * 1000;

// Verifica se o IP excedeu o limite de falhas dentro da janela de tempo.
// Também apaga, best-effort, tentativas antigas do mesmo IP (fora da janela),
// para a tabela não crescer indefinidamente. Falha de limpeza nunca bloqueia o login.
async function tooMany(ip) {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  try {
    const rows = await db(`login_attempts?ip=eq.${encodeURIComponent(ip)}&attempted_at=gte.${encodeURIComponent(since)}&select=id`);
    return Array.isArray(rows) && rows.length >= MAX_FAILURES;
  } catch {
    // Se o backend estiver indisponível, falha "aberta" para não trancar logins legítimos
    // por uma falha de infraestrutura — mas a tentativa de autenticação ainda roda normalmente.
    return false;
  }
}

async function recordFailure(ip) {
  try {
    await db('login_attempts', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify([{ ip }])
    });
  } catch {
    // Não derruba o fluxo de login se o registro da tentativa falhar.
  }
}

// Ao logar com sucesso, limpa as tentativas antigas desse IP (não é essencial para a
// segurança, mas mantém a tabela menor e evita que um sucesso conte para o limite).
async function clearFailures(ip) {
  try {
    await db(`login_attempts?ip=eq.${encodeURIComponent(ip)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  } catch {
    // Melhor esforço; nunca bloqueia o fluxo.
  }
}

module.exports = async (req, res) => {
  if (!method(req, res, 'POST')) return;
  if (!guardOrigin(req, res)) return;
  const ip = clientIp(req);
  if (await tooMany(ip)) { res.setHeader('Retry-After', '600'); return fail(res, 429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'); }
  const username = env('REMOTE_USERNAME');
  const saltText = env('REMOTE_PASSWORD_SALT');
  const expectedText = env('REMOTE_PASSWORD_HASH');
  const sessionSecret = env('REMOTE_SESSION_SECRET');
  if (!username || !saltText || !expectedText || sessionSecret.length < 32) return fail(res, 503, 'Autenticação do painel ainda não foi configurada.');

  const body = req.body || {};
  if (typeof body.username !== 'string' || body.username.length < 1 || body.username.length > 64 || typeof body.password !== 'string' || body.password.length > 256) return fail(res, 400, 'Informe usuário e senha válidos.');
  const salt = Buffer.from(saltText, 'base64');
  const expected = Buffer.from(expectedText, 'base64');
  if (salt.length < 16 || expected.length !== 32) return fail(res, 503, 'Configuração de autenticação inválida.');

  const actual = await derive(body.password, salt, 210000, 32, 'sha256');
  const userOk = constantEqual(body.username, username); const passOk = constantEqual(actual, expected);
  if (!(userOk && passOk)) { await recordFailure(ip); return fail(res, 401, 'Usuário ou senha incorretos.'); }
  await clearFailures(ip);

  const expiresAt = Date.now() + SESSION_MS;
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt, nonce: randomBytes(18).toString('hex') })).toString('base64url');
  const signature = createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  res.setHeader('Set-Cookie', `hidro_session=${payload}.${signature}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`);
  json(res, 200, { ok: true, expiresAt });
};
