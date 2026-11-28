import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '600',
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ALLOWED_STUDENT_COURSE_CODES = new Set(['MSCI-DS', 'MSC-DS', 'MSC-AI', 'MCA']);

Deno.serve(async (request) => {
  const json = (body: { ok: true } | { error: string }, status = 200) =>
    Response.json(body, { status, headers: corsHeaders });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Use POST to register.' }, 405);

  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return json({ error: 'Enter valid registration details.' }, 400);
  }

  const body = input as Record<string, unknown>;
  const { email, password, full_name } = body;
  const accountType = typeof body.account_type === 'string' ? body.account_type : 'student';

  if (
    typeof email !== 'string' || email.trim().length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
    || typeof password !== 'string' || password.length < 8 || new TextEncoder().encode(password).length > 72
    || typeof full_name !== 'string' || !full_name.trim() || full_name.trim().length > 160
    || !['student', 'faculty', 'office_staff'].includes(accountType)
  ) {
    return json({ error: 'Check your name, email, password, and role.' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return json({ error: 'Registration is temporarily unavailable.' }, 503);

  const supabaseAdmin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    if (accountType === 'student') {
      const { course_id, year } = body;
      if (typeof course_id !== 'string' || !uuid.test(course_id)
        || typeof year !== 'number' || !Number.isInteger(year) || year < 1 || year > 5) {
        return json({ error: 'Select a valid course and year.' }, 400);
      }

      const { data: course, error: courseError } = await supabaseAdmin
        .from('courses')
        .select('id, code, department_id, total_semesters')
        .eq('id', course_id)
        .maybeSingle();

      if (courseError) return json({ error: 'Registration is temporarily unavailable.' }, 503);
      if (!course || !ALLOWED_STUDENT_COURSE_CODES.has(course.code)) {
        return json({ error: 'Select one of the eligible student courses.' }, 400);
      }

      const maxYears = course.code === 'MSCI-DS' ? 5 : 2;
      if (year > maxYears) {
        return json({ error: `Select a valid year (1 to ${maxYears}) for ${course.code}.` }, 400);
      }

      const semester = (year - 1) * 2 + 1;
      const { error } = await supabaseAdmin.auth.admin.createUser({
        email: email.trim(),
        password,
        email_confirm: true,
        user_metadata: {
          role: 'student',
          full_name: full_name.trim(),
          department_id: course.department_id,
          course_id: course.id,
          year,
          semester,
        },
      });

      if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
        return json({ error: 'If you already have a campus account, use the sign-in page.' }, 409);
      }
      if (error?.code === 'weak_password') return json({ error: 'Choose a stronger password.' }, 400);
      if (error) return json({ error: 'Registration is temporarily unavailable.' }, 503);
      return json({ ok: true });
    }

    // Faculty or Office Staff registration -> creates unverified account + routes to Admin role_requests queue
    const { department_id, staff_id, designation, scope_details } = body;
    if (
      typeof department_id !== 'string' || !uuid.test(department_id)
      || typeof staff_id !== 'string' || !staff_id.trim() || staff_id.trim().length > 160
      || typeof designation !== 'string' || !designation.trim() || designation.trim().length > 160
      || typeof scope_details !== 'string' || !scope_details.trim() || scope_details.trim().length > 500
    ) {
      return json({ error: 'Enter your department, staff ID, designation, and requested access scope.' }, 400);
    }

    const { data: dept, error: deptError } = await supabaseAdmin
      .from('departments')
      .select('id')
      .eq('id', department_id)
      .maybeSingle();
    if (deptError) return json({ error: 'Registration is temporarily unavailable.' }, 503);
    if (!dept) return json({ error: 'Select a valid department.' }, 400);

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: email.trim(),
      password,
      email_confirm: true,
      user_metadata: {
        role: accountType,
        full_name: full_name.trim(),
        department_id,
        designation: designation.trim(),
      },
    });

    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
      return json({ error: 'If you already have a campus account, use the sign-in page.' }, 409);
    }
    if (error?.code === 'weak_password') return json({ error: 'Choose a stronger password.' }, 400);
    if (error || !created.user) return json({ error: 'Registration is temporarily unavailable.' }, 503);

    const { error: reqError } = await supabaseAdmin.from('role_requests').insert({
      user_id: created.user.id,
      requested_role: accountType,
      staff_id: staff_id.trim(),
      designation: designation.trim(),
      department_id,
      scope_details: scope_details.trim(),
      status: 'pending',
    });

    if (reqError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id).catch(() => null);
      return json({ error: 'Could not submit your staff access request. Please try again.' }, 503);
    }

    return json({ ok: true });
  } catch {
    return json({ error: 'Registration is temporarily unavailable.' }, 503);
  }
});
