const { randomUUID } = require('node:crypto');
const { json, fail, method, db, env, userAuth, guardOrigin } = require('../lib/api');
const ALLOWED_SLOT_KEYS = new Set(['used', 'enabled', 'start', 'stop']);

function validSlots(slots) {
  return Array.isArray(slots) && slots.length === 34 && slots.every(s => s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).every(key => ALLOWED_SLOT_KEYS.has(key)) && typeof s.enabled === 'boolean' && (s.used === undefined || typeof s.used === 'boolean') && typeof s.start === 'string' && typeof s.stop === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.start) && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.stop) && (s.used === false || s.start !== s.stop));
}
module.exports = async (req, res) => {
  if (!method(req, res, 'POST')) return;
  if (!guardOrigin(req, res)) return;
  try {
    const user = await userAuth(req, res); if (!user) return;
    const { action, payload, idempotencyKey } = req.body || {};
    const allowed = ['on', 'off', 'auto', 'schedules'];
    if (!allowed.includes(action) || (action === 'schedules' && !validSlots(payload))) return fail(res, 400, 'Comando ou programação inválida.');
    // Único payload permitido fora da agenda: {halt:true} no "off" (desligar a placa ESP32 e o relé).
    const haltOnly = action === 'off' && payload && typeof payload === 'object' && !Array.isArray(payload) && Object.keys(payload).length === 1 && payload.halt === true;
    if (action !== 'schedules' && payload != null && !haltOnly) return fail(res, 400, 'O comando não aceita payload.');
    const key = typeof idempotencyKey === 'string' && /^[0-9a-f-]{36}$/i.test(idempotencyKey) ? idempotencyKey : randomUUID();
    const previous = await db(`commands?idempotency_key=eq.${encodeURIComponent(key)}&select=id,status&limit=1`);
    if (previous.length) return json(res, 200, { ...previous[0], message: 'Solicitação já registrada anteriormente.' });
    const id = randomUUID(); const expiresAt = new Date(Date.now() + (action === 'schedules' ? 7 * 24 * 60 * 60 * 1000 : 90000)).toISOString();
    // A solicitação mais recente substitui comandos pendentes do mesmo tipo (manual x manual,
    // agenda x agenda): ligar/desligar não apaga mais uma agenda que ainda espera a ESP32;
    // comandos expirados nunca ficam disponíveis após reconexões tardias.
    const device = env('DEVICE_ID') || 'hidroponia-adib-01';
    const sameKind = action === 'schedules' ? 'eq.schedules' : 'in.(on,off,auto)';
    await db(`commands?device_id=eq.${encodeURIComponent(device)}&action=${sameKind}&status=in.(pending,received)`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'superseded', result: { reason: 'Substituído por solicitação mais recente.' } }) });
    const rows = await db('commands', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify([{ id, device_id: device, action, payload: payload || {}, status: 'pending', idempotency_key: key, created_by: user.username, expires_at: expiresAt }]) });
    json(res, 202, { id: rows?.[0]?.id || id, status: 'pending', message: 'Aguardando o ESP32 buscar e confirmar a execução.' });
  } catch { fail(res, 503, 'Não foi possível registrar o comando.'); }
};
