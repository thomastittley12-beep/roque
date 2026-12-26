import { createClient } from '@supabase/supabase-js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const ouvrir = (cle: string) => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get(cle)!, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = ouvrir('SUPABASE_SERVICE_ROLE_KEY');

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'methode' });
  const body = await req.json().catch(() => null) as { action?: unknown; pseudo?: unknown; password?: unknown } | null;
  if (!body || typeof body !== 'object') return reply(400, { error: 'format' });
  const password = typeof body.password === 'string' ? body.password : '';

  if (body.action === 'supprimer') {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const { data, error } = await admin.auth.getUser(token);
    // Le projet Supabase peut servir à d'autres apps : cette fonction ne supprime que les comptes de Roque.
    if (error || data.user?.app_metadata?.roque !== 'oui') return reply(401, { error: 'session' });
    // Une session ouverte ne suffit pas : effacer un compte est sans retour. Client à part, car se connecter avec « admin » lui retirerait ses droits.
    const essai = await ouvrir('SUPABASE_ANON_KEY').auth.signInWithPassword({ email: data.user.email!, password });
    if (essai.error) return essai.error.code === 'invalid_credentials' || !password ? reply(403, { error: 'mot-de-passe-actuel' }) : reply(500, { error: 'suppression' });
    const gone = await admin.auth.admin.deleteUser(data.user.id);
    return gone.error ? reply(500, { error: 'suppression' }) : reply(200, { ok: true });
  }

  const nom = typeof body.pseudo === 'string' ? body.pseudo.trim() : '';
  // Vérifié tel qu'il est tapé : certains signes étrangers deviennent une lettre permise une fois en minuscules.
  if (!/^[a-zA-Z0-9_-]{3,20}$/.test(nom)) return reply(400, { error: 'pseudo' });
  const pseudo = nom.toLowerCase();
  if (password.length < 8 || password.length > 72) return reply(400, { error: 'mot-de-passe' });

  const slot = await admin.from('accounts').insert({ pseudo, nom });
  if (slot.error) {
    if (slot.error.code === '23505') return reply(409, { error: 'pris' });
    if (slot.error.code === 'P0001') return reply(403, { error: 'complet' });
    if (slot.error.code === 'P0002') return reply(429, { error: 'trop-vite' });
    return reply(500, { error: 'serveur' });
  }
  const inscrire = () => admin.auth.admin.createUser({
    email: `${pseudo}@roque.invalid`, password, email_confirm: true, app_metadata: { roque: 'oui' },
  });
  let { data, error } = await inscrire();
  if (error?.code === 'email_exists') {
    // L'inscription directe de Supabase, sans passer par ici, permet à n'importe qui de prendre cette adresse et de bloquer le pseudo.
    await admin.rpc('liberer_pseudo', { nom: pseudo });
    ({ data, error } = await inscrire());
  }
  if (error || !data.user) {
    await admin.from('accounts').delete().eq('pseudo', pseudo);
    if (error?.code === 'email_exists') return reply(409, { error: 'pris' });
    return reply(error?.status === 422 ? 400 : 500, { error: error?.code === 'weak_password' ? 'mot-de-passe' : 'serveur' });
  }
  const lien = await admin.from('accounts').update({ user_id: data.user.id }).eq('pseudo', pseudo).select('pseudo').maybeSingle();
  if (lien.error || !lien.data) {
    // Sans ce lien, le compte serait introuvable et sa place perdue pour toujours : on défait tout.
    await admin.auth.admin.deleteUser(data.user.id);
    await admin.from('accounts').delete().eq('pseudo', pseudo);
    return reply(500, { error: 'serveur' });
  }
  return reply(200, { ok: true });
});
