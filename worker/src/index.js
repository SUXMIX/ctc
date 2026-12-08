const PBKDF2_ITERATIONS = 100000;
const SESSION_COOKIE_NAME = "ctc_session";

// ============================================================
// CONFIGURAÇÕES
// ============================================================

// FRONTEND_ORIGIN aceita várias origens separadas por vírgula.
function getFrontendOrigins(env) {
  return (env.FRONTEND_ORIGIN || "https://suxmix.github.io")
    .split(",")
    .map(item => item.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

function isAllowedOrigin(origin, env) {
  return Boolean(origin) && getFrontendOrigins(env).includes(origin);
}

// ============================================================
// RESPOSTAS / CORS
// ============================================================

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");

  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
  };

  if (isAllowedOrigin(origin, env)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

function response(request, env, data, status = 200, extraHeaders = {}) {
  return json(data, status, {
    ...corsHeaders(request, env),
    ...extraHeaders,
  });
}

// ============================================================
// COOKIE
// ============================================================

function createSessionCookie(token, maxAge) {
  return [
    `${SESSION_COOKIE_NAME}=${token}`,
    `Max-Age=${maxAge}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=None",
  ].join("; ");
}

function createExpiredSessionCookie() {
  return [
    `${SESSION_COOKIE_NAME}=`,
    "Max-Age=0",
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=None",
  ].join("; ");
}

function getCookie(request, name) {
  const cookieHeader = request.headers.get("Cookie");

  if (!cookieHeader) {
    return null;
  }

  const cookies = cookieHeader.split(";");

  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const key = cookie.slice(0, separator).trim();
    const value = cookie.slice(separator + 1).trim();

    if (key === name) {
      return value;
    }
  }

  return null;
}

// ============================================================
// CRIPTOGRAFIA / SENHAS
// ============================================================

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex) {
  if (!hex || hex.length % 2 !== 0) {
    throw new Error("Hexadecimal inválido.");
  }

  const bytes = new Uint8Array(hex.length / 2);

  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(
      hex.slice(i * 2, i * 2 + 2),
      16
    );
  }

  return bytes;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) {
    return false;
  }

  let result = 0;

  for (let i = 0; i < a.length; i++) {
    result |= a[i] ^ b[i];
  }

  return result === 0;
}

async function derivePasswordHash(
  password,
  salt,
  iterations
) {
  const encoder = new TextEncoder();

  const keyMaterial =
    await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );

  const derivedBits =
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations,
        hash: "SHA-256",
      },
      keyMaterial,
      256
    );

  return new Uint8Array(derivedBits);
}

async function createPasswordHash(password) {
  const salt =
    crypto.getRandomValues(
      new Uint8Array(16)
    );

  const hash =
    await derivePasswordHash(
      password,
      salt,
      PBKDF2_ITERATIONS
    );

  return [
    "pbkdf2",
    PBKDF2_ITERATIONS,
    bytesToHex(salt),
    bytesToHex(hash),
  ].join("$");
}

async function verifyPassword(
  password,
  storedHash
) {
  try {
    if (
      typeof storedHash !== "string"
    ) {
      return false;
    }

    const parts =
      storedHash.split("$");

    if (parts.length !== 4) {
      return false;
    }

    const algorithm = parts[0];
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const hashHex = parts[3];

    if (algorithm !== "pbkdf2") {
      return false;
    }

    if (
      !Number.isInteger(iterations) ||
      iterations <= 0
    ) {
      return false;
    }

    const salt =
      hexToBytes(saltHex);

    const expectedHash =
      hexToBytes(hashHex);

    const actualHash =
      await derivePasswordHash(
        password,
        salt,
        iterations
      );

    return constantTimeEqual(
      actualHash,
      expectedHash
    );
  } catch {
    return false;
  }
}

// ============================================================
// SESSÃO
// ============================================================

function generateSessionToken() {
  const bytes =
    crypto.getRandomValues(
      new Uint8Array(32)
    );

  return bytesToHex(bytes);
}

async function createSession(
  env,
  userId
) {
  const token =
    generateSessionToken();

  const sessionDays =
    Number(env.SESSION_DAYS || 7);

  const maxAge = Math.max(
    1,
    sessionDays * 24 * 60 * 60
  );

  const expiresAt =
    Math.floor(Date.now() / 1000) +
    maxAge;

  await env.DB.prepare(
    `
    INSERT INTO sessions
      (id, user_id, expires_at)
    VALUES (?, ?, ?)
    `
  )
    .bind(
      token,
      userId,
      expiresAt
    )
    .run();

  return {
    token,
    maxAge,
    expiresAt,
  };
}

async function getAuthenticatedUser(
  request,
  env
) {
  const token =
    getCookie(
      request,
      SESSION_COOKIE_NAME
    );

  if (!token) {
    return null;
  }

  const now =
    Math.floor(
      Date.now() / 1000
    );

  const result =
    await env.DB.prepare(
      `
      SELECT
        users.id,
        users.name,
        users.email,
        users.role
      FROM sessions
      INNER JOIN users
        ON users.id = sessions.user_id
      WHERE sessions.id = ?
        AND sessions.expires_at > ?
      LIMIT 1
      `
    )
      .bind(
        token,
        now
      )
      .first();

  return result || null;
}

async function deleteSession(
  request,
  env
) {
  const token =
    getCookie(
      request,
      SESSION_COOKIE_NAME
    );

  if (!token) {
    return;
  }

  await env.DB.prepare(
    `
    DELETE FROM sessions
    WHERE id = ?
    `
  )
    .bind(token)
    .run();
}

// ============================================================
// AUXILIARES
// ============================================================

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function isValidEmail(email) {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      email
    )
  );
}

// ============================================================
// HEALTH CHECK
// ============================================================

async function handleRoot(
  request,
  env
) {
  return response(
    request,
    env,
    {
      ok: true,
      service: "ctc-api",
      message:
        "API do CTC funcionando.",
    }
  );
}

// ============================================================
// LOGIN
// ============================================================

async function handleLogin(
  request,
  env
) {
  const body =
    await readJson(request);

  if (!body) {
    return response(
      request,
      env,
      {
        error: "JSON inválido.",
      },
      400
    );
  }

  const email =
    typeof body.email === "string"
      ? body.email
          .trim()
          .toLowerCase()
      : "";

  const password =
    typeof body.password === "string"
      ? body.password
      : "";

  if (
    !isValidEmail(email) ||
    !password
  ) {
    return response(
      request,
      env,
      {
        error:
          "Email ou senha inválidos.",
      },
      400
    );
  }

  const ip = request.headers.get("CF-Connecting-IP") || "local";

  if (!(await registerLoginAttempt(env, email, ip))) {
    return response(request, env, { error: "Muitas tentativas. Aguarde 15 minutos." }, 429);
  }

  const user =
    await env.DB.prepare(
      `
      SELECT
        id,
        name,
        email,
        password_hash,
        role
      FROM users
      WHERE LOWER(email) = ?
      LIMIT 1
      `
    )
      .bind(email)
      .first();

  if (!user) {
    return response(
      request,
      env,
      {
        error:
          "Email ou senha inválidos.",
      },
      401
    );
  }

  const validPassword =
    await verifyPassword(
      password,
      user.password_hash
    );

  if (!validPassword) {
    return response(
      request,
      env,
      {
        error:
          "Email ou senha inválidos.",
      },
      401
    );
  }

  await clearLoginAttempts(env, email, ip);

  // Remove sessões antigas.
  await env.DB.prepare(
    `
    DELETE FROM sessions
    WHERE user_id = ?
    `
  )
    .bind(user.id)
    .run();

  const session =
    await createSession(
      env,
      user.id
    );

  return response(
    request,
    env,
    {
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    },
    200,
    {
      "Set-Cookie":
        createSessionCookie(
          session.token,
          session.maxAge
        ),
    }
  );
}

// ============================================================
// ME
// ============================================================

async function handleMe(
  request,
  env
) {
  const user =
    await getAuthenticatedUser(
      request,
      env
    );

  if (!user) {
    return response(
      request,
      env,
      {
        authenticated: false,
      }
    );
  }

  return response(
    request,
    env,
    {
      authenticated: true,
      user: { ...user, permissions: await getPermissions(env, user) },
    }
  );
}

// ============================================================
// LOGOUT
// ============================================================

async function handleLogout(
  request,
  env
) {
  await deleteSession(
    request,
    env
  );

  return response(
    request,
    env,
    {
      ok: true,
    },
    200,
    {
      "Set-Cookie":
        createExpiredSessionCookie(),
    }
  );
}

// ============================================================
// OLIMPÍADAS — LISTAR
// ============================================================

async function handleListOlympiads(
  request,
  env
) {
  const result =
    await env.DB.prepare(
      `
      SELECT
        id,
        acronym,
        name,
        area,
        modality,
        registration_method,
        registration_deadline,
        number_of_phases,
        phase_1_date,
        phase_2_date,
        phase_3_date,
        phase_4_date,
        phase_5_date,
        phase_6_date,
        phase_7_date,
        phase_8_date,
        phase_9_date,
        phase_10_date,
        official_url,
        rules_url,
        registration_start,
        status,
        extra,
        created_at,
        updated_at
      FROM olympiads
      ORDER BY
        position IS NULL,
        position ASC,
        registration_deadline IS NULL,
        registration_deadline ASC,
        acronym ASC
      `
    ).all();

  return response(
    request,
    env,
    {
      olympiads:
        result.results || [],
    }
  );
}

// ============================================================
// OLIMPÍADAS — UMA
// ============================================================

async function handleGetOlympiad(
  request,
  env,
  id
) {
  const olympiad =
    await env.DB.prepare(
      `
      SELECT
        id,
        acronym,
        name,
        area,
        modality,
        registration_method,
        registration_deadline,
        number_of_phases,
        phase_1_date,
        phase_2_date,
        phase_3_date,
        phase_4_date,
        phase_5_date,
        phase_6_date,
        phase_7_date,
        phase_8_date,
        phase_9_date,
        phase_10_date,
        official_url,
        rules_url,
        registration_start,
        status,
        extra,
        created_at,
        updated_at
      FROM olympiads
      WHERE id = ?
      LIMIT 1
      `
    )
      .bind(id)
      .first();

  if (!olympiad) {
    return response(
      request,
      env,
      {
        error:
          "Olimpíada não encontrada.",
      },
      404
    );
  }

  return response(
    request,
    env,
    {
      olympiad,
    }
  );
}

// ============================================================
// OLIMPÍADAS — CRIAR
// ============================================================

async function handleCreateOlympiad(
  request,
  env
) {
  const user =
    await getAuthenticatedUser(
      request,
      env
    );

  if (!(await can(env, user, "olympiads"))) {
    return response(
      request,
      env,
      {
        error:
          "Acesso não autorizado.",
      },
      401
    );
  }

  const body =
    await readJson(request);

  if (!body) {
    return response(
      request,
      env,
      {
        error: "JSON inválido.",
      },
      400
    );
  }

  const acronym =
    body.acronym || "";

  const name =
    body.name || "";

  const area =
    body.area || "";

  const modality =
    body.modality || "";

  const registrationMethod =
    body.registration_method || "";

  const registrationDeadline =
    body.registration_deadline ||
    null;

  const numberOfPhases =
    body.number_of_phases !==
      undefined &&
    body.number_of_phases !==
      null &&
    body.number_of_phases !== ""
      ? Number(
          body.number_of_phases
        )
      : null;

  const phase1 =
    body.phase_1_date || null;

  const phase2 =
    body.phase_2_date || null;

  const phase3 =
    body.phase_3_date || null;

  const phase4 =
    body.phase_4_date || null;

  const status =
    body.status || "";

  if (invalidPhaseCount(numberOfPhases)) {
    return response(request, env, { error: "O número de fases deve ser de 0 a 10." }, 400);
  }

  if (invalidLinks(body)) {
    return response(request, env, { error: "Os links devem começar com http:// ou https://" }, 400);
  }

  {
    const problem = periodError(body.registration_start, registrationDeadline);
    if (problem) return response(request, env, { error: problem }, 400);
  }

  const extra =
    body.extra || "";

  if (!acronym || !name) {
    return response(
      request,
      env,
      {
        error:
          "A sigla e o nome da olimpíada são obrigatórios.",
      },
      400
    );
  }

  const now =
    new Date().toISOString();

  const result =
    await env.DB.prepare(
      `
      INSERT INTO olympiads (
        acronym,
        name,
        area,
        modality,
        registration_method,
        registration_deadline,
        number_of_phases,
        phase_1_date,
        phase_2_date,
        phase_3_date,
        phase_4_date,
        status,
        extra,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
    )
      .bind(
        acronym,
        name,
        area,
        modality,
        registrationMethod,
        registrationDeadline,
        numberOfPhases,
        phase1,
        phase2,
        phase3,
        phase4,
        status,
        extra,
        now,
        now
      )
      .run();

  await saveExtraPhases(env, result.meta.last_row_id, body, null);

  return response(
    request,
    env,
    {
      ok: true,
      id:
        result.meta.last_row_id,
    },
    201
  );
}

// ============================================================
// OLIMPÍADAS — EDITAR
// ============================================================

async function handleUpdateOlympiad(
  request,
  env,
  id
) {
  const user =
    await getAuthenticatedUser(
      request,
      env
    );

  if (!(await can(env, user, "olympiads"))) {
    return response(
      request,
      env,
      {
        error:
          "Acesso não autorizado.",
      },
      401
    );
  }

  const body =
    await readJson(request);

  if (!body) {
    return response(
      request,
      env,
      {
        error: "JSON inválido.",
      },
      400
    );
  }

  const existing =
    await env.DB.prepare(
      `
      SELECT *
      FROM olympiads
      WHERE id = ?
      LIMIT 1
      `
    )
      .bind(id)
      .first();

  if (!existing) {
    return response(
      request,
      env,
      {
        error:
          "Olimpíada não encontrada.",
      },
      404
    );
  }

  const acronym =
    body.acronym ??
    existing.acronym;

  const name =
    body.name ??
    existing.name;

  const area =
    body.area ??
    existing.area;

  const modality =
    body.modality ??
    existing.modality;

  const registrationMethod =
    body.registration_method ??
    existing.registration_method;

  const registrationDeadline =
    body.registration_deadline ??
    existing.registration_deadline;

  const numberOfPhases =
    body.number_of_phases !==
      undefined
      ? (
          body.number_of_phases ===
            null ||
          body.number_of_phases ===
            ""
            ? null
            : Number(
                body.number_of_phases
              )
        )
      : existing.number_of_phases;

  const phase1 =
    body.phase_1_date ??
    existing.phase_1_date;

  const phase2 =
    body.phase_2_date ??
    existing.phase_2_date;

  const phase3 =
    body.phase_3_date ??
    existing.phase_3_date;

  const phase4 =
    body.phase_4_date ??
    existing.phase_4_date;

  const status =
    body.status ??
    existing.status;

  const extra =
    body.extra ??
    existing.extra;

  if (invalidPhaseCount(numberOfPhases)) {
    return response(request, env, { error: "O número de fases deve ser de 0 a 10." }, 400);
  }

  if (invalidLinks(body)) {
    return response(request, env, { error: "Os links devem começar com http:// ou https://" }, 400);
  }

  {
    const problem = periodError(
      body.registration_start === undefined ? existing.registration_start : body.registration_start,
      registrationDeadline
    );
    if (problem) return response(request, env, { error: problem }, 400);
  }

  const updatedAt =
    new Date().toISOString();

  await env.DB.prepare(
    `
    UPDATE olympiads
    SET
      acronym = ?,
      name = ?,
      area = ?,
      modality = ?,
      registration_method = ?,
      registration_deadline = ?,
      number_of_phases = ?,
      phase_1_date = ?,
      phase_2_date = ?,
      phase_3_date = ?,
      phase_4_date = ?,
      status = ?,
      extra = ?,
      updated_at = ?
    WHERE id = ?
    `
  )
    .bind(
      acronym,
      name,
      area,
      modality,
      registrationMethod,
      registrationDeadline,
      numberOfPhases,
      phase1,
      phase2,
      phase3,
      phase4,
      status,
      extra,
      updatedAt,
      id
    )
    .run();

  await saveExtraPhases(env, id, body, existing);

  return response(
    request,
    env,
    {
      ok: true,
    }
  );
}

// ============================================================
// OLIMPÍADAS — EXCLUIR
// ============================================================

async function handleDeleteOlympiad(
  request,
  env,
  id
) {
  const user =
    await getAuthenticatedUser(
      request,
      env
    );

  if (!(await can(env, user, "olympiads_delete"))) {
    return response(
      request,
      env,
      {
        error:
          "Você não tem permissão para excluir.",
      },
      403
    );
  }

  const result =
    await env.DB.prepare(
      `
      DELETE FROM olympiads
      WHERE id = ?
      `
    )
      .bind(id)
      .run();

  if (!result.meta.changes) {
    return response(
      request,
      env,
      {
        error:
          "Olimpíada não encontrada.",
      },
      404
    );
  }

  return response(
    request,
    env,
    {
      ok: true,
    }
  );
}

// ============================================================
// LIMPEZA DE SESSÕES
// ============================================================

async function cleanupExpiredSessions(
  env
) {
  const now =
    Math.floor(
      Date.now() / 1000
    );

  try {
    await env.DB.prepare(
      `
      DELETE FROM sessions
      WHERE expires_at <= ?
      `
    )
      .bind(now)
      .run();
  } catch {
    // Não interromper a requisição.
  }
}

// ============================================================
// ACESSOS, MATERIAIS E LIMITE DE LOGIN
// ============================================================

// Permissões, usuários, materiais e limite de tentativas de login.

const PERMISSIONS = ["olympiads", "olympiads_delete", "documents", "members", "instagram"];
const CATEGORIES = ["regimento", "processo", "estudo"];
const CHUNK = 900000; // o D1 limita o tamanho de cada linha
const MAX_FILE = 5 * 1024 * 1024;
const TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
};

const MAX_PHASES = 10;
let schemaReady = false;

// Datas das fases 5 a 10; "" apaga e, no PUT, o que não vier fica como está.
async function saveExtraPhases(env, id, body, existing) {
  const columns = [], values = [];
  for (let n = 5; n <= MAX_PHASES; n++) {
    const key = `phase_${n}_date`;
    const value = body[key] === undefined ? (existing?.[key] ?? null) : (body[key] || null);
    columns.push(`${key} = ?`);
    values.push(value);
  }
  for (const key of [...LINK_FIELDS, "registration_start"]) {
    columns.push(`${key} = ?`);
    values.push(body[key] === undefined ? (existing?.[key] ?? null) : (String(body[key]).trim() || null));
  }
  await env.DB.prepare(`UPDATE olympiads SET ${columns.join(", ")} WHERE id = ?`).bind(...values, id).run();
}

const LINK_FIELDS = ["official_url", "rules_url"];

function invalidLinks(body) {
  return LINK_FIELDS.some((key) => {
    const value = body[key];
    return typeof value === "string" && value.trim() !== "" &&
      (value.length > 500 || !/^https?:\/\/\S+$/i.test(value.trim()));
  });
}

function realDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

// Retorna a mensagem de erro do período de inscrição (ou "" se estiver certo).
function periodError(start, end) {
  const dates = [start, end].map((value) => (value ? String(value).trim() : ""));
  if (dates.some((value) => value && !realDate(value))) return "Informe datas válidas.";
  if (dates[0] && dates[1] && dates[0] > dates[1]) return "O início das inscrições deve ser antes do fim.";
  return "";
}

function invalidPhaseCount(n) {
  return n !== null && (!Number.isInteger(n) || n < 0 || n > MAX_PHASES);
}

// Cria as tabelas novas na primeira requisição (não altera as existentes).
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    `CREATE TABLE IF NOT EXISTS user_permissions (
      user_id INTEGER NOT NULL, permission TEXT NOT NULL,
      PRIMARY KEY (user_id, permission))`,
    `CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL, title TEXT NOT NULL,
      description TEXT, url TEXT, file_name TEXT, mime TEXT, size INTEGER,
      created_by INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS document_chunks (
      document_id INTEGER NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY (document_id, idx))`,
    `CREATE TABLE IF NOT EXISTS document_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL, name TEXT NOT NULL,
      mime TEXT NOT NULL, size INTEGER NOT NULL, position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS document_file_chunks (
      file_id INTEGER NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY (file_id, idx))`,
    `CREATE TABLE IF NOT EXISTS document_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL, label TEXT,
      url TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS login_attempts (
      email TEXT NOT NULL, ip TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL, bio TEXT,
      photo_mime TEXT, position INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS member_photo_chunks (
      member_id INTEGER NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL,
      PRIMARY KEY (member_id, idx))`,
    `CREATE TABLE IF NOT EXISTS instagram_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL, kind TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE, position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  ].map((sql) => env.DB.prepare(sql)));

  // Fases 5 a 10 das olimpíadas (as colunas 1 a 4 já existem)
  const { results } = await env.DB.prepare("PRAGMA table_info(olympiads)").all();
  const have = new Set(results.map((column) => column.name));
  for (let n = 5; n <= MAX_PHASES; n++) {
    if (have.has(`phase_${n}_date`)) continue;
    try {
      await env.DB.prepare(`ALTER TABLE olympiads ADD COLUMN phase_${n}_date TEXT`).run();
    } catch (error) {
      if (!/duplicate column/i.test(String(error))) throw error;
    }
  }

  const olympiadColumns = new Set(results.map((column) => column.name));
  const documentColumns = new Set(
    (await env.DB.prepare("PRAGMA table_info(documents)").all()).results.map((column) => column.name)
  );
  const additions = [
    ["olympiads", "official_url", olympiadColumns],
    ["olympiads", "rules_url", olympiadColumns],
    ["documents", "subtitle", documentColumns],
    ["olympiads", "registration_start", olympiadColumns],
    ["olympiads", "position", olympiadColumns],
    ["documents", "position", documentColumns],
  ];
  for (const [table, column, known] of additions) {
    if (known.has(column)) continue;
    try {
      await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${column === "position" ? "INTEGER" : "TEXT"}`).run();
    } catch (error) {
      if (!/duplicate column/i.test(String(error))) throw error;
    }
  }

  // Materiais antigos tinham um arquivo e um link na própria linha: passam para as tabelas novas (uma vez só).
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO document_files (document_id, name, mime, size, position)
      SELECT id, file_name, mime, size, 0 FROM documents WHERE file_name IS NOT NULL`),
    env.DB.prepare(`INSERT INTO document_file_chunks (file_id, idx, data)
      SELECT f.id, c.idx, c.data FROM document_chunks c JOIN document_files f ON f.document_id = c.document_id
      WHERE c.document_id IN (SELECT id FROM documents WHERE file_name IS NOT NULL)`),
    env.DB.prepare(`DELETE FROM document_chunks WHERE document_id IN (SELECT id FROM documents WHERE file_name IS NOT NULL)`),
    env.DB.prepare(`INSERT INTO document_links (document_id, label, url, position)
      SELECT id, 'Abrir link', url, 0 FROM documents WHERE url IS NOT NULL AND url != ''`),
    env.DB.prepare(`UPDATE documents SET file_name = NULL, mime = NULL, size = NULL, url = NULL
      WHERE file_name IS NOT NULL OR url IS NOT NULL`),
  ]);
  schemaReady = true;
}

async function getPermissions(env, user) {
  if (!user) return [];
  if (user.role === "admin") return [...PERMISSIONS];
  const { results } = await env.DB.prepare(
    "SELECT permission FROM user_permissions WHERE user_id = ?"
  ).bind(user.id).all();
  return results.map((row) => row.permission);
}

async function can(env, user, permission) {
  return (await getPermissions(env, user)).includes(permission);
}

// ---------------- limite de tentativas de login ----------------

const WINDOW = 15 * 60;

async function registerLoginAttempt(env, email, ip) {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM login_attempts WHERE created_at < ?").bind(now - WINDOW).run();
  await env.DB.prepare("INSERT INTO login_attempts (email, ip, created_at) VALUES (?, ?, ?)")
    .bind(email, ip, now).run();
  const row = await env.DB.prepare(
    `SELECT SUM(email = ?1 AND ip = ?2) AS pair, SUM(ip = ?2) AS address
     FROM login_attempts WHERE ip = ?2`
  ).bind(email, ip).first();
  return row.pair <= 5 && row.address <= 20;
}

async function clearLoginAttempts(env, email, ip) {
  await env.DB.prepare("DELETE FROM login_attempts WHERE email = ? AND ip = ?").bind(email, ip).run();
}

// ---------------- usuários (somente administrador) ----------------

function cleanPermissions(list) {
  return Array.isArray(list) ? PERMISSIONS.filter((p) => list.includes(p)) : [];
}

function permissionStatements(env, userId, permissions) {
  return [
    env.DB.prepare("DELETE FROM user_permissions WHERE user_id = ?").bind(userId),
    ...permissions.map((p) =>
      env.DB.prepare("INSERT INTO user_permissions (user_id, permission) VALUES (?, ?)").bind(userId, p)),
  ];
}

async function handleUsers(request, env, id, tools) {
  const { user, reply, readJson, isValidEmail, createPasswordHash } = tools;
  if (!user) return reply({ error: "Faça login para continuar." }, 401);
  if (user.role !== "admin") return reply({ error: "Apenas o administrador gerencia acessos." }, 403);

  if (request.method === "GET" && !id) {
    const { results } = await env.DB.prepare(
      "SELECT id, name, email, role FROM users ORDER BY name"
    ).all();
    for (const row of results) row.permissions = await getPermissions(env, row);
    return reply({ users: results });
  }

  if (request.method === "POST" && !id) {
    const body = (await readJson(request)) || {};
    const name = String(body.name || "").trim().slice(0, 100);
    const email = String(body.email || "").trim().toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const permissions = cleanPermissions(body.permissions);
    if (!name || !isValidEmail(email)) return reply({ error: "Informe nome e e-mail válidos." }, 400);
    if (password.length < 12 || password.length > 200) return reply({ error: "A senha deve ter de 12 a 200 caracteres." }, 400);
    const exists = await env.DB.prepare("SELECT id FROM users WHERE LOWER(email) = ?").bind(email).first();
    if (exists) return reply({ error: "Já existe um usuário com esse e-mail." }, 409);
    const result = await env.DB.prepare(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)"
    ).bind(name, email, await createPasswordHash(password), permissions.length ? "editor" : "viewer").run();
    await env.DB.batch(permissionStatements(env, result.meta.last_row_id, permissions));
    return reply({ ok: true, id: result.meta.last_row_id }, 201);
  }

  const target = id && (await env.DB.prepare("SELECT id, role FROM users WHERE id = ?").bind(id).first());
  if (!target) return reply({ error: "Usuário não encontrado." }, 404);
  if (target.role === "admin") return reply({ error: "O administrador não pode ser alterado por aqui." }, 403);
  const endSessions = env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id);

  if (request.method === "PUT") {
    const body = (await readJson(request)) || {};
    const permissions = cleanPermissions(body.permissions);
    const password = typeof body.password === "string" ? body.password : "";
    if (password && (password.length < 12 || password.length > 200)) {
      return reply({ error: "A senha deve ter de 12 a 200 caracteres." }, 400);
    }
    const statements = [
      ...permissionStatements(env, id, permissions),
      env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(permissions.length ? "editor" : "viewer", id),
    ];
    if (password) {
      statements.push(
        env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await createPasswordHash(password), id),
        endSessions);
    }
    await env.DB.batch(statements);
    return reply({ ok: true });
  }

  if (request.method === "DELETE") {
    await env.DB.batch([
      endSessions,
      env.DB.prepare("DELETE FROM user_permissions WHERE user_id = ?").bind(id),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id),
    ]);
    return reply({ ok: true });
  }

  return reply({ error: "Método não permitido." }, 405);
}

// ---------------- materiais ----------------

// Todos veem e baixam; "estudo" só é cadastrado e excluído pelo administrador.
async function canManage(env, user, category) {
  if (!user) return false;
  if (category === "estudo") return user.role === "admin";
  return can(env, user, "documents");
}

const MAX_DOC_FILES = 10;
const MAX_DOC_LINKS = 10;

function cleanLinks(raw) {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length > MAX_DOC_LINKS) return { error: `Use no máximo ${MAX_DOC_LINKS} links.` };
  const links = [];
  for (const item of list) {
    const url = String(item?.url || "").trim();
    if (!url) continue;
    if (!/^https:\/\//i.test(url) || url.length > 500) return { error: "Cada link deve começar com https://" };
    links.push({ label: String(item?.label || "").trim().slice(0, 80), url });
  }
  return { links };
}

function replaceLinks(env, docId, links) {
  return [
    env.DB.prepare("DELETE FROM document_links WHERE document_id = ?").bind(docId),
    ...links.map((link, i) =>
      env.DB.prepare("INSERT INTO document_links (document_id, label, url, position) VALUES (?, ?, ?, ?)")
        .bind(docId, link.label, link.url, i)),
  ];
}

async function streamFile(env, file, cors, inline) {
  let index = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      const row = await env.DB.prepare("SELECT data FROM document_file_chunks WHERE file_id = ? AND idx = ?")
        .bind(file.id, index++).first();
      if (row) controller.enqueue(new Uint8Array(row.data));
      else controller.close();
    },
  });
  const viewable = ["application/pdf", "image/png", "image/jpeg"].includes(file.mime);
  const disposition = inline && viewable ? "inline" : "attachment";
  return new Response(stream, {
    headers: {
      ...cors,
      "Content-Type": file.mime,
      "Content-Length": String(file.size),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

async function handleDocuments(request, env, id, wantsFile, tools, fileRoute) {
  const { user, reply, cors } = tools;

  if (request.method === "GET" && !id) {
    const { results } = await env.DB.prepare(
      `SELECT id, category, title, subtitle, description, created_at FROM documents
       ORDER BY position IS NULL, position, id DESC`
    ).all();
    const files = (await env.DB.prepare(
      "SELECT id, document_id, name, size FROM document_files ORDER BY position, id").all()).results;
    const links = (await env.DB.prepare(
      "SELECT id, document_id, label, url FROM document_links ORDER BY position, id").all()).results;
    return reply({
      documents: results.map((d) => ({
        ...d,
        files: files.filter((f) => f.document_id === d.id).map(({ id, name, size }) => ({ id, name, size })),
        links: links.filter((l) => l.document_id === d.id).map(({ id, label, url }) => ({ id, label, url })),
      })),
    });
  }

  if (request.method === "POST" && !id) {
    if (!user) return reply({ error: "Faça login para continuar." }, 401);
    let body;
    try { body = await request.json(); } catch { return reply({ error: "Dados inválidos." }, 400); }
    const category = body.category;
    const title = String(body.title || "").trim().slice(0, 150);
    const subtitle = String(body.subtitle || "").trim().slice(0, 160);
    const description = String(body.description || "").trim().slice(0, 2000);
    if (!CATEGORIES.includes(category)) return reply({ error: "Categoria inválida." }, 400);
    if (!(await canManage(env, user, category))) return reply({ error: "Você não tem permissão para este material." }, 403);
    if (!title) return reply({ error: "Informe o título." }, 400);
    const checked = cleanLinks(body.links);
    if (checked.error) return reply({ error: checked.error }, 400);
    const result = await env.DB.prepare(
      "INSERT INTO documents (category, title, subtitle, description, created_by) VALUES (?, ?, ?, ?, ?)"
    ).bind(category, title, subtitle, description, user.id).run();
    const newId = result.meta.last_row_id;
    if (checked.links.length) await env.DB.batch(replaceLinks(env, newId, checked.links));
    return reply({ ok: true, id: newId }, 201);
  }

  const doc = id && (await env.DB.prepare("SELECT * FROM documents WHERE id = ?").bind(id).first());
  if (!doc) return reply({ error: "Material não encontrado." }, 404);

  // ---- arquivos de um material ----
  if (fileRoute) {
    const fileId = fileRoute.fileId;
    if (request.method === "GET" && fileId) {
      const file = await env.DB.prepare("SELECT * FROM document_files WHERE id = ? AND document_id = ?").bind(fileId, id).first();
      if (!file) return reply({ error: "Arquivo não encontrado." }, 404);
      return streamFile(env, file, cors, new URL(request.url).searchParams.get("inline") === "1");
    }
    if (!user) return reply({ error: "Faça login para continuar." }, 401);
    if (!(await canManage(env, user, doc.category))) return reply({ error: "Você não tem permissão para este material." }, 403);

    if (request.method === "POST" && !fileId) {
      const fileName = (new URL(request.url).searchParams.get("name") || "").replace(/[\\/\u0000-\u001f"]/g, "_").slice(-120);
      const mime = TYPES[fileName.split(".").pop().toLowerCase()];
      if (!mime) return reply({ error: "Tipo de arquivo não aceito." }, 400);
      const tooBig = () => reply({ error: "Cada arquivo deve ter no máximo 5 MB." }, 413);
      if (Number(request.headers.get("Content-Length")) > MAX_FILE) return tooBig();
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength > MAX_FILE) return tooBig();
      if (!bytes.byteLength) return reply({ error: "O arquivo está vazio." }, 400);
      const count = (await env.DB.prepare("SELECT COUNT(*) AS n FROM document_files WHERE document_id = ?").bind(id).first()).n;
      if (count >= MAX_DOC_FILES) return reply({ error: `Use no máximo ${MAX_DOC_FILES} arquivos por material.` }, 400);
      const result = await env.DB.prepare(
        "INSERT INTO document_files (document_id, name, mime, size, position) VALUES (?, ?, ?, ?, ?)"
      ).bind(id, fileName, mime, bytes.byteLength, count).run();
      const fid = result.meta.last_row_id;
      try {
        for (let i = 0; i * CHUNK < bytes.byteLength; i++) {
          await env.DB.prepare("INSERT INTO document_file_chunks (file_id, idx, data) VALUES (?, ?, ?)")
            .bind(fid, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK)).run();
        }
      } catch (error) {
        await removeFile(env, fid);
        throw error;
      }
      return reply({ ok: true, id: fid }, 201);
    }

    if (request.method === "DELETE" && fileId) {
      const file = await env.DB.prepare("SELECT id FROM document_files WHERE id = ? AND document_id = ?").bind(fileId, id).first();
      if (!file) return reply({ error: "Arquivo não encontrado." }, 404);
      await removeFile(env, fileId);
      return reply({ ok: true });
    }
    return reply({ error: "Rota não encontrada." }, 404);
  }

  // rota antiga: primeiro arquivo do material
  if (request.method === "GET" && wantsFile) {
    const file = await env.DB.prepare("SELECT * FROM document_files WHERE document_id = ? ORDER BY position, id LIMIT 1").bind(id).first();
    if (!file) return reply({ error: "Arquivo não encontrado." }, 404);
    return streamFile(env, file, cors, false);
  }

  if (request.method === "PUT") {
    if (!user) return reply({ error: "Faça login para continuar." }, 401);
    if (!(await canManage(env, user, doc.category))) return reply({ error: "Você não tem permissão para editar." }, 403);
    let body;
    try { body = await request.json(); } catch { return reply({ error: "Dados inválidos." }, 400); }
    const title = String(body.title || "").trim().slice(0, 150);
    if (!title) return reply({ error: "Informe o título." }, 400);
    const checked = cleanLinks(body.links);
    if (checked.error) return reply({ error: checked.error }, 400);
    await env.DB.batch([
      env.DB.prepare("UPDATE documents SET title = ?, subtitle = ?, description = ? WHERE id = ?")
        .bind(title, String(body.subtitle || "").trim().slice(0, 160), String(body.description || "").trim().slice(0, 2000), id),
      ...replaceLinks(env, id, checked.links),
    ]);
    return reply({ ok: true });
  }

  if (request.method === "DELETE" && !wantsFile) {
    if (!(await canManage(env, user, doc.category))) return reply({ error: "Você não tem permissão para excluir." }, 403);
    await removeDocument(env, id);
    return reply({ ok: true });
  }

  return reply({ error: "Rota não encontrada." }, 404);
}

function removeFile(env, fileId) {
  return env.DB.batch([
    env.DB.prepare("DELETE FROM document_file_chunks WHERE file_id = ?").bind(fileId),
    env.DB.prepare("DELETE FROM document_files WHERE id = ?").bind(fileId),
  ]);
}

function removeDocument(env, id) {
  return env.DB.batch([
    env.DB.prepare("DELETE FROM document_file_chunks WHERE file_id IN (SELECT id FROM document_files WHERE document_id = ?)").bind(id),
    env.DB.prepare("DELETE FROM document_files WHERE document_id = ?").bind(id),
    env.DB.prepare("DELETE FROM document_links WHERE document_id = ?").bind(id),
    env.DB.prepare("DELETE FROM document_chunks WHERE document_id = ?").bind(id),
    env.DB.prepare("DELETE FROM documents WHERE id = ?").bind(id),
  ]);
}

// ---------------- integrantes ----------------

const MEMBER_ROLES = [
  "Presidente", "Vice-presidente", "Comunicador", "Comunicadora", "Pesquisador", "Pesquisadora",
  "Media designer", "Secretário", "Secretária", "Redator", "Redatora",
];
const MAX_PHOTO = 1.5 * 1024 * 1024;

function imageType(buffer) {
  const b = new Uint8Array(buffer.slice(0, 12));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return "";
}

async function saveChunks(env, table, column, id, bytes) {
  await env.DB.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).bind(id).run();
  for (let i = 0; i * CHUNK < bytes.byteLength; i++) {
    await env.DB.prepare(`INSERT INTO ${table} (${column}, idx, data) VALUES (?, ?, ?)`)
      .bind(id, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK)).run();
  }
}

async function handleMembers(request, env, id, wantsPhoto, tools) {
  const { user, reply, cors } = tools;

  if (request.method === "GET" && !id) {
    const { results } = await env.DB.prepare(
      `SELECT id, name, role, bio, photo_mime IS NOT NULL AS has_photo, updated_at
       FROM members ORDER BY position, id`
    ).all();
    return reply({ members: results });
  }

  if (request.method === "GET" && id && wantsPhoto) {
    const member = await env.DB.prepare("SELECT photo_mime FROM members WHERE id = ?").bind(id).first();
    if (!member?.photo_mime) return reply({ error: "Foto não encontrada." }, 404);
    let index = 0;
    const stream = new ReadableStream({
      async pull(controller) {
        const row = await env.DB.prepare("SELECT data FROM member_photo_chunks WHERE member_id = ? AND idx = ?")
          .bind(id, index++).first();
        if (row) controller.enqueue(new Uint8Array(row.data));
        else controller.close();
      },
    });
    return new Response(stream, {
      headers: { ...cors, "Content-Type": member.photo_mime, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
  }

  if (!user) return reply({ error: "Faça login para continuar." }, 401);
  if (!(await can(env, user, "members"))) return reply({ error: "Você não tem permissão para gerenciar integrantes." }, 403);

  const writes = (request.method === "POST" && !id) || (request.method === "PUT" && id && !wantsPhoto);
  if (writes) {
    const query = new URL(request.url).searchParams;
    const name = (query.get("name") || "").trim().slice(0, 100);
    const role = query.get("role") || "";
    const bio = (query.get("bio") || "").trim().slice(0, 200);
    if (!name) return reply({ error: "Informe o nome." }, 400);
    if (!MEMBER_ROLES.includes(role)) return reply({ error: "Escolha um cargo válido." }, 400);

    const tooBig = () => reply({ error: "A foto deve ter no máximo 1,5 MB." }, 413);
    if (Number(request.headers.get("Content-Length")) > MAX_PHOTO) return tooBig();
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_PHOTO) return tooBig();
    const mime = bytes.byteLength ? imageType(bytes) : "";
    if (bytes.byteLength && !mime) return reply({ error: "A foto deve ser PNG, JPG ou WebP." }, 400);
    const now = new Date().toISOString();

    if (request.method === "POST") {
      const result = await env.DB.prepare(
        `INSERT INTO members (name, role, bio, photo_mime, position, updated_at)
         VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM members), ?)`
      ).bind(name, role, bio, mime || null, now).run();
      const newId = result.meta.last_row_id;
      if (bytes.byteLength) {
        try {
          await saveChunks(env, "member_photo_chunks", "member_id", newId, bytes);
        } catch (error) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM member_photo_chunks WHERE member_id = ?").bind(newId),
            env.DB.prepare("DELETE FROM members WHERE id = ?").bind(newId),
          ]);
          throw error;
        }
      }
      return reply({ ok: true, id: newId }, 201);
    }

    const existing = await env.DB.prepare("SELECT id FROM members WHERE id = ?").bind(id).first();
    if (!existing) return reply({ error: "Integrante não encontrado." }, 404);
    await env.DB.prepare("UPDATE members SET name = ?, role = ?, bio = ?, updated_at = ? WHERE id = ?")
      .bind(name, role, bio, now, id).run();
    if (bytes.byteLength) {
      await saveChunks(env, "member_photo_chunks", "member_id", id, bytes);
      await env.DB.prepare("UPDATE members SET photo_mime = ? WHERE id = ?").bind(mime, id).run();
    } else if (query.get("remove_photo") === "1") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM member_photo_chunks WHERE member_id = ?").bind(id),
        env.DB.prepare("UPDATE members SET photo_mime = NULL WHERE id = ?").bind(id),
      ]);
    }
    return reply({ ok: true });
  }

  if (request.method === "DELETE" && id) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM member_photo_chunks WHERE member_id = ?").bind(id),
      env.DB.prepare("DELETE FROM members WHERE id = ?").bind(id),
    ]);
    return reply({ ok: true });
  }

  return reply({ error: "Rota não encontrada." }, 404);
}

// ---------------- postagens do Instagram ----------------

const INSTAGRAM_URL = /^https:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reel|tv)\/([A-Za-z0-9_-]{5,40})\/?(?:[?#].*)?$/;

async function handleInstagram(request, env, id, tools) {
  const { user, reply, readJson } = tools;

  if (request.method === "GET" && !id) {
    const { results } = await env.DB.prepare(
      "SELECT id, url, kind, code FROM instagram_posts ORDER BY position, id DESC"
    ).all();
    return reply({ posts: results });
  }

  if (!user) return reply({ error: "Faça login para continuar." }, 401);
  if (!(await can(env, user, "instagram"))) return reply({ error: "Você não tem permissão para gerenciar o Instagram." }, 403);

  if (request.method === "POST" && !id) {
    const body = (await readJson(request)) || {};
    const match = String(body.url || "").trim().match(INSTAGRAM_URL);
    if (!match) return reply({ error: "Cole o link de uma postagem ou reel, como instagram.com/p/…" }, 400);
    const kind = match[1] === "p" ? "p" : "reel";
    const code = match[2];
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM instagram_posts").first();
    if (n >= 30) return reply({ error: "Limite de 30 postagens. Remova alguma antes." }, 400);
    if (await env.DB.prepare("SELECT id FROM instagram_posts WHERE code = ?").bind(code).first()) {
      return reply({ error: "Essa postagem já foi adicionada." }, 409);
    }
    const result = await env.DB.prepare(
      `INSERT INTO instagram_posts (url, kind, code, position)
       VALUES (?, ?, ?, (SELECT COALESCE(MIN(position), 1) - 1 FROM instagram_posts))`
    ).bind(`https://www.instagram.com/${kind}/${code}/`, kind, code).run();
    return reply({ ok: true, id: result.meta.last_row_id }, 201);
  }

  if (request.method === "DELETE" && id) {
    await env.DB.prepare("DELETE FROM instagram_posts WHERE id = ?").bind(id).run();
    return reply({ ok: true });
  }

  return reply({ error: "Rota não encontrada." }, 404);
}

// ---------------- ordem manual ----------------

const ORDER_PERMISSION = { olympiads: "olympiads", documents: "documents", members: "members", instagram: "instagram" };

async function handleReorder(request, env, table, tools) {
  const { user, reply, readJson } = tools;
  if (!user) return reply({ error: "Faça login para continuar." }, 401);
  if (!(await can(env, user, ORDER_PERMISSION[table]))) return reply({ error: "Você não tem permissão para mudar a ordem." }, 403);

  const body = (await readJson(request)) || {};
  const ids = Array.isArray(body.ids) ? body.ids.map(Number) : [];
  if (!ids.length || ids.length > 500 || ids.some((n) => !Number.isInteger(n) || n < 1) || new Set(ids).size !== ids.length) {
    return reply({ error: "Lista de ordem inválida." }, 400);
  }

  if (table === "documents" && user.role !== "admin") {
    const { results } = await env.DB.prepare(
      `SELECT id FROM documents WHERE category = 'estudo' AND id IN (${ids.map(() => "?").join(",")})`
    ).bind(...ids).all();
    if (results.length) return reply({ error: "Somente o administrador muda a ordem dos materiais de estudo." }, 403);
  }

  await env.DB.batch(ids.map((id, index) =>
    env.DB.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(index + 1, id)));
  return reply({ ok: true });
}

async function buildTools(request, env) {
  return {
    user: await getAuthenticatedUser(request, env),
    reply: (data, status) => response(request, env, data, status, { "Cache-Control": "no-store" }),
    cors: corsHeaders(request, env),
    readJson, isValidEmail, createPasswordHash,
  };
}

// ============================================================
// ROTEADOR PRINCIPAL
// ============================================================

export default {
  async fetch(request, env) {
    try {
      // --------------------------------------------------------
      // CORS
      // --------------------------------------------------------

      if (
        request.method ===
        "OPTIONS"
      ) {
        return new Response(
          null,
          {
            status: 204,
            headers:
              corsHeaders(
                request,
                env
              ),
          }
        );
      }

      const url =
        new URL(request.url);

      const path =
        url.pathname;

      // Bloqueia alterações vindas de outros sites (CSRF).
      if (
        request.method !== "GET" &&
        !isAllowedOrigin(request.headers.get("Origin"), env)
      ) {
        return response(request, env, { error: "Origem não permitida." }, 403);
      }

      await ensureSchema(env);

      const orderRoute = path.match(/^\/api\/(olympiads|documents|members|instagram)\/order$/);

      if (orderRoute && request.method === "PUT") {
        return await handleReorder(request, env, orderRoute[1], await buildTools(request, env));
      }

      const fileRoute = path.match(/^\/api\/documents\/(\d+)\/files(?:\/(\d+))?$/);

      if (fileRoute) {
        return await handleDocuments(
          request, env, Number(fileRoute[1]), false, await buildTools(request, env),
          { fileId: fileRoute[2] ? Number(fileRoute[2]) : null }
        );
      }

      const resource = path.match(/^\/api\/(users|documents|members|instagram)(?:\/(\d+))?(\/file|\/photo)?$/);

      if (resource) {
        const [, kind, rawId, extra] = resource;
        const id = rawId ? Number(rawId) : null;
        const tools = await buildTools(request, env);

        if (kind === "documents") return await handleDocuments(request, env, id, extra === "/file", tools);
        if (kind === "members") return await handleMembers(request, env, id, extra === "/photo", tools);
        if (kind === "instagram" && !extra) return await handleInstagram(request, env, id, tools);
        if (kind === "users" && !extra) return await handleUsers(request, env, id, tools);
      }

      // --------------------------------------------------------
      // HOME
      // --------------------------------------------------------

      if (
        path === "/" &&
        request.method ===
          "GET"
      ) {
        return handleRoot(
          request,
          env
        );
      }

      // --------------------------------------------------------
      // LOGIN
      // --------------------------------------------------------

      if (
        path ===
          "/api/login" &&
        request.method ===
          "POST"
      ) {
        return await handleLogin(
          request,
          env
        );
      }

      // --------------------------------------------------------
      // LOGOUT
      // --------------------------------------------------------

      if (
        path ===
          "/api/logout" &&
        request.method ===
          "POST"
      ) {
        return await handleLogout(
          request,
          env
        );
      }

      // --------------------------------------------------------
      // ME
      // --------------------------------------------------------

      if (
        path === "/api/me" &&
        request.method ===
          "GET"
      ) {
        return await handleMe(
          request,
          env
        );
      }

      // --------------------------------------------------------
      // OLIMPÍADAS — LISTAR
      // --------------------------------------------------------

      if (
        path ===
          "/api/olympiads" &&
        request.method ===
          "GET"
      ) {
        return await handleListOlympiads(
          request,
          env
        );
      }

      // --------------------------------------------------------
      // OLIMPÍADAS — CRIAR
      // --------------------------------------------------------

      if (
        path ===
          "/api/olympiads" &&
        request.method ===
          "POST"
      ) {
        return await handleCreateOlympiad(
          request,
          env
        );
      }

      // --------------------------------------------------------
      // OLIMPÍADA ESPECÍFICA
      // --------------------------------------------------------

      const olympiadMatch =
        path.match(
          /^\/api\/olympiads\/(\d+)$/
        );

      if (olympiadMatch) {
        const id =
          Number(
            olympiadMatch[1]
          );

        if (
          request.method ===
          "GET"
        ) {
          return await handleGetOlympiad(
            request,
            env,
            id
          );
        }

        if (
          request.method ===
          "PUT"
        ) {
          return await handleUpdateOlympiad(
            request,
            env,
            id
          );
        }

        if (
          request.method ===
          "DELETE"
        ) {
          return await handleDeleteOlympiad(
            request,
            env,
            id
          );
        }
      }

      // --------------------------------------------------------
      // LIMPEZA
      // --------------------------------------------------------

      await cleanupExpiredSessions(
        env
      );

      // --------------------------------------------------------
      // 404
      // --------------------------------------------------------

      return response(
        request,
        env,
        {
          error:
            "Rota não encontrada.",
        },
        404
      );
    } catch (error) {
      console.error(error);

      return response(
        request,
        env,
        {
          error:
            "Erro interno do servidor.",
        },
        500
      );
    }
  },
};
