import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'methode' });
  let body: { action?: unknown; pseudo?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'format' });
  }

  if (body.action === 'supprimer') {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return reply(401, { error: 'session' });
    const gone = await admin.auth.admin.deleteUser(data.user.id);
    return gone.error ? reply(500, { error: 'suppression' }) : reply(200, { ok: true });
  }

  const nom = typeof body.pseudo === 'string' ? body.pseudo.trim() : '';
  const pseudo = nom.toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^[a-z0-9_-]{3,20}$/.test(pseudo)) return reply(400, { error: 'pseudo' });
  if (password.length < 8 || password.length > 72) return reply(400, { error: 'mot-de-passe' });

  const slot = await admin.from('accounts').insert({ pseudo, nom });
  if (slot.error) {
    if (slot.error.code === '23505') return reply(409, { error: 'pris' });
    if (slot.error.code === 'P0001') return reply(403, { error: 'complet' });
    if (slot.error.code === 'P0002') return reply(429, { error: 'trop-vite' });
    return reply(500, { error: 'serveur' });
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: `${pseudo}@roque.invalid`, password, email_confirm: true, app_metadata: { roque: 'oui' },
  });
  if (error || !data.user) {
    await admin.from('accounts').delete().eq('pseudo', pseudo);
    return reply(error?.status === 422 ? 400 : 500, { error: error?.code === 'weak_password' ? 'mot-de-passe' : 'serveur' });
  }
  await admin.from('accounts').update({ user_id: data.user.id }).eq('pseudo', pseudo);
  return reply(200, { ok: true });
});
