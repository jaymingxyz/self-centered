import fs from 'node:fs';
import path from 'node:path';
import * as auth from './auth.js';
import { ROOT } from './config.js';
import { getSetting } from './db.js';
import { today as localToday } from './lib/dates.js';
import { Safe } from './lib/html.js';
import { fmtMoney } from './lib/money.js';
import authRoutes from './routes/auth.js';
import checklistRoutes from './routes/checklists.js';
import wealthRoutes from './routes/wealth.js';
import goalRoutes from './routes/goals.js';
import incomeRoutes from './routes/income.js';
import wellnessRoutes from './routes/wellness.js';
import overviewRoutes from './routes/overview.js';
import settingsRoutes from './routes/settings.js';
import { createUpdateChecker } from './updates.js';
import { errorPage } from './views/error.js';

const PUBLIC_DIR = path.join(ROOT, 'public');
const STATIC_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};
const FONT_FILES = {
  '/fonts/inter.woff2': 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  '/fonts/space-grotesk.woff2':
    'node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2',
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; " +
    "font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
};
const FLASH_COOKIE = 'sc_flash';
const MAX_FORM = 1024 * 1024;
const MAX_UPLOAD = 25 * 1024 * 1024;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function notFound(what = 'That page') {
  return new HttpError(404, `${what} doesn't exist. It may have been deleted.`);
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // Ignore cookies that aren't valid URI-encoded text.
    }
  }
  return out;
}

// Light or dark is a per-device choice kept in a cookie, so the server can
// render the right theme on the first paint.
export const THEME_COOKIE = 'sc_theme';

function themeFrom(cookies) {
  const theme = cookies[THEME_COOKIE];
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function cookie(name, value, { maxAge, secure } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`;
  if (secure) c += '; Secure';
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  return c;
}

function readBody(req, limit, tooLarge) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, tooLarge));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Minimal multipart/form-data parser for the backup upload: text fields
// become URLSearchParams and file fields become { filename, data }.
export function parseMultipart(body, boundary) {
  const fields = new URLSearchParams();
  const files = {};
  const delimiter = Buffer.from(`--${boundary}`);
  let pos = body.indexOf(delimiter);
  while (pos !== -1) {
    const start = pos + delimiter.length;
    if (body.subarray(start, start + 2).toString() === '--') break;
    const headerEnd = body.indexOf('\r\n\r\n', start);
    if (headerEnd === -1) break;
    const next = body.indexOf(delimiter, headerEnd + 4);
    if (next === -1) break;
    const headers = body.subarray(start + 2, headerEnd).toString('utf8');
    const content = body.subarray(headerEnd + 4, next - 2);
    const name = /\bname="([^"]*)"/i.exec(headers)?.[1];
    const filename = /\bfilename="([^"]*)"/i.exec(headers)?.[1];
    if (name !== undefined) {
      if (filename !== undefined) files[name] = { filename, data: content };
      else fields.append(name, content.toString('utf8'));
    }
    pos = next;
  }
  return { fields, files };
}

function serveFile(res, file, type, cacheSeconds) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': `public, max-age=${cacheSeconds}`,
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(file).pipe(res);
  });
}

function tryStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (FONT_FILES[pathname]) {
    serveFile(res, path.join(ROOT, FONT_FILES[pathname]), 'font/woff2', 31536000);
    return true;
  }
  if (!pathname.startsWith('/static/')) return false;
  const file = path.resolve(PUBLIC_DIR, `.${decodeURIComponent(pathname.slice('/static'.length))}`);
  const type = STATIC_TYPES[path.extname(file)];
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !type) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return true;
  }
  serveFile(res, file, type, 3600);
  return true;
}

function sameOrigin(req, config) {
  const source = req.headers.origin || req.headers.referer;
  if (!source) return true;
  let host;
  try {
    host = new URL(source).host;
  } catch {
    return false;
  }
  if (host === req.headers.host) return true;
  return config.trustProxy && host === req.headers['x-forwarded-host'];
}

export function createApp({ db, config, updates = createUpdateChecker({ enabled: false }) }) {
  const routes = [];
  const route = (method, pattern, handler, options = {}) => {
    const keys = [];
    const source = pattern.replace(/:(\w+)/g, (_, k) => {
      keys.push(k);
      return '([^/]+)';
    });
    routes.push({ method, re: new RegExp(`^${source}/?$`), keys, handler, public: !!options.public });
  };
  for (const register of [authRoutes, overviewRoutes, wealthRoutes, incomeRoutes, wellnessRoutes, goalRoutes, checklistRoutes, settingsRoutes]) {
    register(route);
  }

  function authState(cookies) {
    if (config.auth === 'off') return 'open';
    if (!config.envPassword && !auth.storedPasswordHash(db)) return 'setup';
    return auth.isValidSessionToken(auth.sessionSecret(db), cookies[auth.SESSION_COOKIE]) ? 'in' : 'out';
  }

  function respond(ctx, result) {
    const { res } = ctx;
    const headers = { ...SECURITY_HEADERS };
    if (ctx.cookiesOut.length) headers['Set-Cookie'] = ctx.cookiesOut;

    if (result && typeof result === 'object' && !(result instanceof Safe)) {
      if (result.redirect) {
        res.writeHead(303, { ...headers, Location: result.redirect });
        return res.end();
      }
      if (result.download) {
        const { filename, type, body } = result.download;
        res.writeHead(200, {
          ...headers,
          'Content-Type': type,
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        });
        return res.end(body);
      }
      if (result.html !== undefined) {
        res.writeHead(result.status ?? 200, {
          ...headers,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        return res.end(String(result.html));
      }
    }
    res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(String(result ?? ''));
  }

  async function dispatch(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;

    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      return res.end('ok');
    }
    if (tryStatic(req, res, pathname)) return;

    const method = req.method === 'HEAD' ? 'GET' : req.method;
    let match = null;
    let pathMatched = false;
    for (const r of routes) {
      const m = r.re.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      match = { route: r, params };
      break;
    }

    const cookies = parseCookies(req.headers.cookie);
    const secure = req.socket.encrypted || (config.trustProxy && req.headers['x-forwarded-proto'] === 'https');
    const forwarded = config.trustProxy && req.headers['x-forwarded-for'];
    const ctx = {
      req,
      res,
      db,
      config,
      method,
      path: pathname,
      url,
      query: url.searchParams,
      params: match?.params ?? {},
      form: null,
      files: {},
      cookies,
      secure,
      ip: forwarded ? forwarded.split(',')[0].trim() : req.socket.remoteAddress,
      today: localToday(),
      currency: getSetting(db, 'currency', 'USD'),
      theme: themeFrom(cookies),
      updates,
      cookiesOut: [],
      flash: null,
      authState: authState(cookies),
      money(cents, options) {
        return fmtMoney(cents, this.currency, options);
      },
      setCookie(name, value, options) {
        this.cookiesOut.push(cookie(name, value, { secure, ...options }));
      },
      setFlash(message) {
        this.setCookie(FLASH_COOKIE, message, { maxAge: 60 });
      },
      returnTo(fallback) {
        const target = this.form?.get('return_to') || '';
        return target.startsWith('/') && !target.startsWith('//') ? target : fallback;
      },
    };

    if (!match) {
      throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'That action is not allowed here.' : "That page doesn't exist.");
    }

    if (method === 'POST' && !sameOrigin(req, config)) {
      throw new HttpError(403, 'That form came from another site, so it was ignored.');
    }

    if (!match.route.public) {
      if (ctx.authState === 'setup') return respond(ctx, { redirect: '/setup' });
      if (ctx.authState === 'out') {
        const next = method === 'GET' ? `?next=${encodeURIComponent(pathname + url.search)}` : '';
        return respond(ctx, { redirect: `/login${next}` });
      }
    }

    if (method === 'POST') {
      const type = req.headers['content-type'] || '';
      if (type.startsWith('multipart/form-data')) {
        const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(type);
        if (!boundary) throw new HttpError(400, "That upload couldn't be read. Try choosing the file again.");
        const body = await readBody(req, MAX_UPLOAD, 'That file is too large. The limit is 25 MB.');
        const parsed = parseMultipart(body, boundary[1] || boundary[2]);
        ctx.form = parsed.fields;
        ctx.files = parsed.files;
      } else {
        const body = await readBody(req, MAX_FORM, 'That form was too large to save.');
        ctx.form = type.includes('application/x-www-form-urlencoded') ? new URLSearchParams(body.toString('utf8')) : new URLSearchParams();
      }
    }

    if (method === 'GET' && cookies[FLASH_COOKIE]) {
      ctx.flash = cookies[FLASH_COOKIE];
      ctx.setCookie(FLASH_COOKIE, '', { maxAge: 0 });
    }

    const result = await match.route.handler(ctx);
    if (!res.headersSent) respond(ctx, result);
  }

  return async function handle(req, res) {
    try {
      await dispatch(req, res);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (res.headersSent) return res.end();
      const message = status === 500 ? 'Something went wrong on the server. The details are in the logs.' : err.message;
      res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(String(errorPage(config, status, message, themeFrom(parseCookies(req.headers.cookie)))));
    }
  };
}
