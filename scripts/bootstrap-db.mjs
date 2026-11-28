import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, linkSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

import { createClient } from '@supabase/supabase-js';

import personas from '../src/lib/demo-personas.json' with { type: 'json' };

const projectFile = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const migration = 'supabase/migrations/0001_initial_schema.sql';
const demoProfileMigration = 'supabase/migrations/0002_sync_demo_profiles.sql';
const seed = 'supabase/seed.sql';
const bucket = 'campus-attachments';
const labNotice = '20260000-0000-4000-8000-000000000001';
const noticePrefix = '20260000-0000-4000-8000-00000000000';
const tables = [
  'departments', 'courses', 'categories', 'profiles', 'announcements', 'announcement_versions',
  'announcement_attachments', 'saved_deadlines', 'announcement_reads', 'student_queries',
];


const forms = [
  {
    notice: `${noticePrefix}4`,
    name: 'Exam Registration Form.pdf',
    object: 'demo/exam-registration.pdf',
    lines: ['CampusPulse | Exam Registration Form', 'Full name: ___________________________________', 'Campus ID: __________________  Semester: _____', 'Course: ______________________________________', 'Exam subjects: _______________________________', 'Student signature: ___________ Date: __________', 'Submit this form with your campus ID to the Examination Cell.'],
  },
  {
    notice: `${noticePrefix}5`,
    name: 'Fee Receipt Cover Sheet.pdf',
    object: 'demo/fee-receipt-cover-sheet.pdf',
    lines: ['CampusPulse | Fee Receipt Cover Sheet', 'Full name: ___________________________________', 'Campus ID: __________________  Semester: _____', 'Receipt number: _____________  Date: __________', 'Attach a copy of the receipt from the campus fee counter.', 'Student signature: ____________________________', 'Submit the cover sheet and receipt to Student Services.'],
  },
];

function readEnvironment(path) {
  try {
    return parseEnv(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

function getConfiguration() {
  const local = readEnvironment(projectFile('.env'));
  const fallback = readEnvironment(projectFile('secrets.txt'));
  const env = { ...local, ...process.env };
  return {
    projectUrl: env.EXPO_PUBLIC_SUPABASE_URL || fallback.SUPABASE_URL,
    publicKey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY || fallback.SUPABASE_PUBLISHABLE_KEY || fallback.SUPABASE_ANON_KEY,
    secretKey: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY ||
      fallback.SUPABASE_SECRET_KEY || fallback.SUPABASE_SERVICE_ROLE_KEY,
    dbUrl: env.SUPABASE_DB_URL || fallback.SUPABASE_DB_URL || fallback.Connection_string,
    dbPassword: env.SUPABASE_DB_PASSWORD || fallback.SUPABASE_DB_PASSWORD || fallback.password,
    demoSeed: env.CAMPUS_DEMO_PASSWORD_SEED,
  };
}

function sqlRunner({ projectUrl, dbUrl, dbPassword }) {
  if (!dbUrl) return null;

  const connection = new URL(dbUrl);
  const user = decodeURIComponent(connection.username);
  const reference = projectUrl.hostname.split('.')[0];
  const direct = connection.hostname === `db.${projectUrl.hostname}` && user === 'postgres';
  const pooler = connection.hostname.endsWith('.pooler.supabase.com') && user === `postgres.${reference}`;
  const sslmode = connection.searchParams.get('sslmode') || process.env.PGSSLMODE || 'require';
  if (!['postgres:', 'postgresql:'].includes(connection.protocol) || (!direct && !pooler) ||
      (connection.port && connection.port !== '5432') || !['require', 'verify-ca', 'verify-full'].includes(sslmode)) {
    throw new Error('Use an SSL-enabled direct or session-pooler PostgreSQL URL for the same Supabase project.');
  }

  const embeddedPassword = decodeURIComponent(connection.password);
  const password = embeddedPassword && !/^\[YOUR[-_ ](?:DATABASE[-_ ])?PASSWORD\]$/i.test(embeddedPassword)
    ? embeddedPassword : dbPassword;
  if (!password) throw new Error('The PostgreSQL URL requires a database password.');

  return (file) => {
    const result = spawnSync('psql', ['-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1', '-f', projectFile(file)], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PGHOST: connection.hostname,
        PGHOSTADDR: '',
        PGPORT: '5432',
        PGUSER: user,
        PGDATABASE: decodeURIComponent(connection.pathname.slice(1)) || 'postgres',
        PGPASSWORD: password,
        PGSSLMODE: sslmode,
        PGCONNECT_TIMEOUT: '10',
      },
    });
    if (result.error?.code === 'ENOENT') throw new Error('Install psql or apply the SQL files in Supabase SQL Editor.');
    if (result.status !== 0) {
      const details = (result.stderr || result.error?.message || 'unknown failure').trim().replaceAll(password, '[redacted]');
      const recovery = direct && /network is unreachable|could not connect|timeout expired/i.test(details)
        ? ' Copy the Session pooler URL from Supabase Dashboard → Connect into SUPABASE_DB_URL and retry.'
        : '';
      throw new Error(`${file} failed. ${details}${recovery}`);
    }
    console.log(`Applied ${file}`);
  };
}

function createSupabaseClient(projectUrl, key) {
  return createClient(projectUrl.href, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) }) },
  });
}

function requireData(result, label) {
  if (result.error) {
    const code = result.error.code || result.error.status || result.error.name || 'unknown error';
    throw new Error(`${label} failed (${code}).`);
  }
  return result.data;
}

async function getCatalogState(client) {
  const responses = await Promise.all(tables.map(async (table) => ({
    table, ...await client.from(table).select('*').limit(0),
  })));
  const unexpected = responses.find(({ error }) => error && !['PGRST205', '42P01'].includes(error.code));
  if (unexpected) requireData(unexpected, `Checking ${unexpected.table}`);
  return responses.filter(({ error }) => error).map(({ table }) => table);
}

async function waitForSchema(client) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const missing = await getCatalogState(client);
    if (!missing.length) return;
    await delay(1000);
  }
  throw new Error('PostgREST did not expose the migrated tables. Check the public schema and reload its cache.');
}

async function findPersonaAccounts(client) {
  const expected = new Set(personas.map(({ email }) => email));
  const found = new Map();
  const perPage = 100;

  for (let page = 1; found.size < expected.size; page += 1) {
    const { users } = requireData(
      await client.auth.admin.listUsers({ page, perPage }),
      'Supabase Auth Admin connection',
    );
    for (const account of users) {
      const email = account.email?.toLowerCase();
      if (expected.has(email)) found.set(email, account);
    }
    if (users.length < perPage) break;
  }

  return found;
}

function assertPersona(account, persona) {
  if (account.app_metadata?.campus_demo !== true ||
      account.app_metadata?.campus_persona !== persona.id ||
      account.app_metadata?.campus_role !== persona.role || !account.email_confirmed_at) {
    throw new Error(`The existing ${persona.id} account does not match the trusted demo identity. Review it in Supabase Auth before retrying.`);
  }
}

function getDemoSeed(configured) {
  if (configured) return configured;
  const path = projectFile('.env.demo');
  let existing = readEnvironment(path).CAMPUS_DEMO_PASSWORD_SEED;
  if (existing) return existing;

  const candidate = randomBytes(32).toString('hex');
  const temporary = `${path}.${randomBytes(8).toString('hex')}`;
  writeFileSync(temporary, `CAMPUS_DEMO_PASSWORD_SEED=${candidate}\n`, { flag: 'wx', mode: 0o600 });
  try {
    linkSync(temporary, path);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    unlinkSync(temporary);
  }

  existing = readEnvironment(path).CAMPUS_DEMO_PASSWORD_SEED;
  if (!existing) throw new Error('The private .env.demo file is missing its password seed.');
  return existing;
}

function personaPassword(seedValue, persona) {
  const digest = createHmac('sha256', seedValue).update(persona.id).digest('base64url');
  return `Cp1!${digest}`;
}

async function provisionPersonas(client, accounts, seedValue) {
  for (const persona of personas) {
    const existing = accounts.get(persona.email);
    if (existing) {
      assertPersona(existing, persona);
      continue;
    }

    const result = await client.auth.admin.createUser({
      email: persona.email,
      password: personaPassword(seedValue, persona),
      email_confirm: true,
      app_metadata: { campus_demo: true, campus_persona: persona.id, campus_role: persona.role },
      user_metadata: {
        full_name: persona.name, department_code: persona.department, course_code: persona.course,
        semester: persona.semester, designation: persona.designation,
      },
    });
    if (result.error?.code === 'email_exists' || result.error?.code === 'user_already_exists') {
      const matching = (await findPersonaAccounts(client)).get(persona.email);
      if (matching) {
        assertPersona(matching, persona);
        accounts.set(persona.email, matching);
        continue;
      }
    }

    const { user } = requireData(result, `Creating demo account ${persona.id}`);
    assertPersona(user, persona);
    accounts.set(persona.email, user);
  }
}

function compilePdf(lines) {
  const escapedLines = lines.map((line) => line.replace(/[\\()]/g, '\\$&'));
  const body = `BT /F1 12 Tf 17 TL 54 750 Td ${escapedLines.map((line) => `(${line}) Tj T*`).join('\n')} ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}endstream`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, '0') + ' 00000 n \n';
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.join('')}trailer\n`;
  pdf += `<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

async function publishAttachments(client) {
  const storage = client.storage.from(bucket);
  for (const form of forms) {
    const pdf = compilePdf(form.lines);
    requireData(await storage.upload(form.object, pdf, { contentType: 'application/pdf', upsert: true }), 'Uploading campus PDF');
    requireData(await client.from('announcement_attachments').upsert({
      announcement_id: form.notice,
      file_name: form.name,
      file_url: storage.getPublicUrl(form.object).data.publicUrl,
      file_size_bytes: pdf.length,
      mime_type: 'application/pdf',
    }, { onConflict: 'announcement_id,file_url' }), 'Linking campus PDF');
  }
}

async function verifySeed(client, accounts) {
  const expectedAccounts = personas.map((persona) => {
    const account = accounts.get(persona.email);
    if (!account) throw new Error(`Demo account ${persona.id} has not been provisioned.`);
    assertPersona(account, persona);
    return { persona, id: account.id };
  });

  const [profiles, history, conflicts, deadlines, attachments, storageBucket] = (await Promise.all([
    client.from('profiles').select('id,role,is_verified').in('id', expectedAccounts.map(({ id }) => id)),
    client.from('announcement_versions').select('version_number,diff_json,snapshot').eq('announcement_id', labNotice).in('version_number', [1, 2]),
    client.from('announcements').select('event_date,authority_level').in('id', [`${noticePrefix}2`, `${noticePrefix}3`]).eq('conflict_key', 'sem5-internal-assessment'),
    client.from('announcements').select('id,deadline_at').in('id', [`${noticePrefix}4`, `${noticePrefix}5`, `${noticePrefix}6`]).not('deadline_at', 'is', null),
    client.from('announcement_attachments').select('announcement_id,file_url').in('announcement_id', forms.map(({ notice }) => notice)).eq('mime_type', 'application/pdf'),
    client.storage.getBucket(bucket),
  ])).map((result, index) => requireData(result, ['Demo profiles', 'Lab history', 'Exam conflicts', 'Deadlines', 'Form attachments', 'Storage bucket'][index]));

  for (const { persona, id } of expectedAccounts) {
    if (!profiles.some((profile) => profile.id === id && profile.role === persona.role && profile.is_verified)) {
      throw new Error(`Demo profile ${persona.id} is missing or its role or verification has changed.`);
    }
  }

  const original = history.find(({ version_number: version }) => version === 1);
  const update = history.find(({ version_number: version }) => version === 2);
  const roomDiff = update?.diff_json?.location;
  if (original?.snapshot?.location !== 'B-204' || roomDiff?.old !== 'B-204' || roomDiff?.new !== 'C-301') {
    throw new Error('The seeded lab announcement is missing its expected v1 → v2 room history.');
  }

  if (conflicts.length !== 2 || new Set(conflicts.map(({ event_date: date }) => date)).size !== 2 ||
      ![1, 4].every((level) => conflicts.some(({ authority_level: authority }) => authority === level))) {
    throw new Error('The seeded exam notices do not have conflicting dates and the expected authority levels.');
  }

  if (deadlines.length !== 3 || !storageBucket.public) {
    throw new Error('The seed deadlines or public campus attachment bucket are missing.');
  }

  const storage = client.storage.from(bucket);
  for (const { object, notice } of forms) {
    const url = storage.getPublicUrl(object).data.publicUrl;
    if (!attachments.some((attachment) => attachment.announcement_id === notice && attachment.file_url === url)) {
      throw new Error('A seeded campus form is missing its attachment record.');
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok || !Buffer.from(await response.arrayBuffer()).subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new Error('A seeded campus form could not be downloaded as a PDF.');
    }
  }
}

async function verifyDemoPasswords(client, accounts, seedValue) {
  for (const persona of personas) {
    const { user } = requireData(await client.auth.signInWithPassword({
      email: persona.email,
      password: personaPassword(seedValue, persona),
    }), `Signing in as ${persona.id} with the local demo seed`);
    if (user?.id !== accounts.get(persona.email).id) {
      throw new Error(`Unexpected Auth identity for ${persona.id}.`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const verifyOnly = args.length === 1 && args[0] === '--verify-only';
  const manualSql = args.length === 1 && args[0] === '--manual-sql';
  if (args.length && !verifyOnly && !manualSql) {
    throw new Error('Usage: node scripts/bootstrap-db.mjs [--verify-only | --manual-sql]');
  }

  const configuration = getConfiguration();
  const { projectUrl: endpoint, publicKey, secretKey, demoSeed } = configuration;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(endpoint || '') || !publicKey || !secretKey) {
    throw new Error('Set the Supabase project URL, publishable key, and server-side secret key in .env or secrets.txt.');
  }

  const projectUrl = new URL(endpoint);
  const client = createSupabaseClient(projectUrl, secretKey);
  if (!verifyOnly) {
    const roleRequests = await client.from('role_requests').select('id').limit(0);
    if (!roleRequests.error) throw new Error('Demo provisioning is disabled after staff role approvals are enabled.');
    if (!['PGRST205', '42P01'].includes(roleRequests.error.code)) requireData(roleRequests, 'Checking staff role migration');
  }
  const health = await fetch(new URL('/auth/v1/health', projectUrl), {
    headers: { apikey: publicKey },
    signal: AbortSignal.timeout(10000),
  });
  if (!health.ok) throw new Error(`Supabase public credentials failed the Auth health check (HTTP ${health.status}).`);

  const accounts = await findPersonaAccounts(client);
  for (const persona of personas) {
    const account = accounts.get(persona.email);
    if (account) assertPersona(account, persona);
  }
  console.log('Supabase Auth checks passed with the public and private keys.');

  const missing = await getCatalogState(client);
  if (verifyOnly) {
    if (missing.length) throw new Error(`Missing CampusPulse tables: ${missing.join(', ')}.`);
    await verifySeed(client, accounts);
  } else {
    const runSql = manualSql ? null : sqlRunner({ ...configuration, projectUrl });
    if (missing.length === tables.length && runSql) {
      runSql(migration);
      await waitForSchema(client);
    } else if (missing.length) {
      const instructions = missing.length === tables.length
        ? `Apply ${migration} with psql, or run it and ${seed} in Supabase SQL Editor and retry with --manual-sql.`
        : `Partial CampusPulse schema. Review these tables before applying migrations: ${missing.join(', ')}.`;
      throw new Error(instructions);
    }

    runSql?.(demoProfileMigration);
    runSql?.(seed);
    const catalog = requireData(await client.from('departments').select('code')
      .in('code', ['CS', 'EXAM', 'SERVICES', 'IT']), 'Checking campus catalog');
    if (catalog.length !== 4) throw new Error(`Apply ${seed} before provisioning demo accounts.`);

    const seedValue = getDemoSeed(demoSeed);
    await provisionPersonas(client, accounts, seedValue);
    runSql?.(seed);
    const lab = requireData(await client.from('announcements').select('id').eq('id', labNotice)
      .maybeSingle(), 'Checking seeded notices');
    if (!lab) throw new Error(`Demo accounts are ready. Run ${seed} again to publish their notices, then rerun bootstrap.`);

    await publishAttachments(client);
    await verifySeed(client, accounts);
    await verifyDemoPasswords(createSupabaseClient(projectUrl, publicKey), accounts, seedValue);
    console.log('Verified password sign-in for all 7 demo accounts.');
  }
  console.log('Verified 10 tables, 7 confirmed demo profiles, notice history, exam conflicts, deadlines, and 2 downloadable forms.');
}

main().catch((error) => {
  console.error(`Bootstrap stopped: ${error.message}`);
  process.exitCode = 1;
});
