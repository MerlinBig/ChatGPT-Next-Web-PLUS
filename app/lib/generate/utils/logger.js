import fs from 'fs';
import path from 'path';

const logsDir = path.resolve(process.cwd(), 'logs');

function ensureDir() {
  try {
    if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
  } catch (_) {
    // ignore
  }
}

function dateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function ts(d = new Date()) {
  return d.toISOString();
}

function formatError(err) {
  if (!err) return '';
  if (err instanceof Error) {
    return `${err.name}: ${err.message}\n${err.stack || ''}`;
  }
  try { return JSON.stringify(err); } catch (_) { return String(err); }
}

export function writeErrorLog(message, err) {
  ensureDir();
  const file = path.join(logsDir, `error-${dateStr()}.log`);
  const line = `[${ts()}] ${message}${err ? ' | ' + formatError(err) : ''}\n`;
  try {
    fs.appendFileSync(file, line, 'utf8');
  } catch (_) {
    // last resort: console
    // eslint-disable-next-line no-console
    console.error('Failed to write error log:', line);
  }
}

export const logger = {
  error: (msg, err) => writeErrorLog(msg, err),
  info: (msg) => {
    ensureDir();
    const file = path.join(logsDir, `app-${dateStr()}.log`);
    const line = `[${ts()}] ${msg}\n`;
    try { fs.appendFileSync(file, line, 'utf8'); } catch (_) { /* ignore */ }
  },
};
