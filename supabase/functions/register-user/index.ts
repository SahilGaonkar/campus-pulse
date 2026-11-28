import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '600',
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  const json = (body: { ok: true } | { error: string }, status = 200) =>
    Response.json(body, { status, headers: corsHeaders });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Use POST to register.' }, 405);

  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return json({ error: 'Enter valid registration details.' }, 400);
  }

  const { email, password, full_name, department_id, course_id, semester } = input as Record<string, unknown>;
  if (typeof email !== 'string' || email.trim().length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
    || typeof password !== 'string' || password.length < 8 || new TextEncoder().encode(password).length > 72
    || typeof full_name !== 'string' || !full_name.trim() || full_name.trim().length > 160
    || typeof department_id !== 'string' || !uuid.test(department_id)
    || typeof course_id !== 'string' || !uuid.test(course_id)
    || typeof semester !== 'number' || !Number.isInteger(semester) || semester < 1 || semester > 8) {
    return json({ error: 'Check your name, email, password, department, course, and semester.' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return json({ error: 'Registration is temporarily unavailable.' }, 503);

  const supabaseAdmin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data: course, error: courseError } = await supabaseAdmin.from('courses')
      .select('total_semesters').eq('id', course_id).eq('department_id', department_id).maybeSingle();
    if (courseError) return json({ error: 'Registration is temporarily unavailable.' }, 503);
    if (!course || semester > course.total_semesters) {
      return json({ error: 'Select a valid department, course, and semester.' }, 400);
    }

    const { error } = await supabaseAdmin.auth.admin.createUser({
      email: email.trim(),
      password,
      email_confirm: true,
      user_metadata: { full_name: full_name.trim(), department_id, course_id, semester },
    });
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
      return json({ error: 'If you already have a campus account, use the sign-in page.' }, 409);
    }
    if (error?.code === 'weak_password') return json({ error: 'Choose a stronger password.' }, 400);
    if (error) return json({ error: 'Registration is temporarily unavailable.' }, 503);
    return json({ ok: true });
  } catch {
    return json({ error: 'Registration is temporarily unavailable.' }, 503);
  }
});
