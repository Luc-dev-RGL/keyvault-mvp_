import { HttpError } from './httpError.js';

export const ENV_IMPORT_MAX_BYTES = 100 * 1024;
export const ENV_IMPORT_MAX_ENTRIES = 500;
export const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface EnvEntry {
  key: string;
  value: string;
}

type ParsedLine = { key: string; value: string; line: number; end: number };

function invalid(line: number, message: string): never {
  throw new HttpError(422, 'INVALID_ENV_FILE', message, { content: `Ligne ${line}.` });
}

function decodeDoubleQuoted(raw: string, line: number): string {
  let value = '';
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index];
    if (character !== '\\') {
      value += character;
      continue;
    }

    index += 1;
    if (index >= raw.length) invalid(line, 'Séquence d’échappement incomplète.');
    const escaped = raw[index];
    const simple: Record<string, string> = {
      n: '\n',
      r: '\r',
      t: '\t',
      b: '\b',
      f: '\f',
      v: '\v',
      '0': '\0',
      '"': '"',
      '\\': '\\',
      '/': '/',
      $: '$',
    };
    if (escaped === 'u') {
      const hexadecimal = raw.slice(index + 1, index + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(hexadecimal)) {
        invalid(line, 'Séquence Unicode invalide.');
      }
      value += String.fromCharCode(Number.parseInt(hexadecimal, 16));
      index += 4;
    } else {
      value += simple[escaped] ?? `\\${escaped}`;
    }
  }
  return value;
}

function parseAssignment(source: string, start: number, line: number): ParsedLine | null {
  let cursor = start;
  while (source[cursor] === ' ' || source[cursor] === '\t') cursor += 1;
  if (source[cursor] === '#' || source[cursor] === '\n' || source[cursor] === '\r' || cursor >= source.length) {
    return null;
  }

  if (source.startsWith('export', cursor) && /[ \t]/.test(source[cursor + 6] ?? '')) {
    cursor += 6;
    while (source[cursor] === ' ' || source[cursor] === '\t') cursor += 1;
  }

  const keyStart = cursor;
  while (cursor < source.length && /[A-Za-z0-9_]/.test(source[cursor])) cursor += 1;
  const key = source.slice(keyStart, cursor);
  if (!ENV_KEY_PATTERN.test(key)) invalid(line, 'Nom de variable invalide.');
  if (key.length > 256) invalid(line, 'Nom de variable trop long.');

  while (source[cursor] === ' ' || source[cursor] === '\t') cursor += 1;
  if (source[cursor] !== '=') invalid(line, 'Signe « = » attendu.');
  cursor += 1;
  while (source[cursor] === ' ' || source[cursor] === '\t') cursor += 1;

  let value = '';
  if (source[cursor] === "'") {
    cursor += 1;
    const valueStart = cursor;
    while (cursor < source.length && source[cursor] !== "'") {
      if (source[cursor] === '\n' || source[cursor] === '\r') {
        invalid(line, 'Une valeur entre guillemets simples ne peut pas être multiligne.');
      }
      cursor += 1;
    }
    if (source[cursor] !== "'") invalid(line, 'Guillemet simple fermant attendu.');
    value = source.slice(valueStart, cursor);
    cursor += 1;
  } else if (source[cursor] === '"') {
    cursor += 1;
    let raw = '';
    let closed = false;
    while (cursor < source.length) {
      const character = source[cursor];
      if (character === '"') {
        closed = true;
        cursor += 1;
        break;
      }
      if (character === '\\') {
        raw += character;
        cursor += 1;
        if (cursor >= source.length) invalid(line, 'Séquence d’échappement incomplète.');
        raw += source[cursor];
        if (source[cursor] === 'u') {
          raw += source.slice(cursor + 1, cursor + 5);
          cursor += 5;
        } else {
          cursor += 1;
        }
        continue;
      }
      raw += character;
      if (character === '\n') line += 1;
      cursor += 1;
    }
    if (!closed) invalid(line, 'Guillemet double fermant attendu.');
    value = decodeDoubleQuoted(raw, line);
  } else {
    const valueStart = cursor;
    while (cursor < source.length && source[cursor] !== '\n' && source[cursor] !== '\r') {
      if (source[cursor] === '#' && (cursor === valueStart || /[ \t]/.test(source[cursor - 1]))) break;
      cursor += 1;
    }
    value = source.slice(valueStart, cursor).trimEnd();
  }

  while (source[cursor] === ' ' || source[cursor] === '\t') cursor += 1;
  if (source[cursor] === '#') {
    while (source[cursor] !== '\n' && source[cursor] !== '\r' && cursor < source.length) cursor += 1;
  }
  if (source[cursor] !== '\n' && source[cursor] !== '\r' && cursor < source.length) {
    invalid(line, 'Contenu inattendu après la valeur.');
  }

  return { key, value, line, end: cursor };
}

/**
 * Analyse un fichier .env sans interpolation ni exécution. Les doublons suivent
 * la convention dotenv : la dernière affectation remplace la précédente.
 */
export function parseEnvFile(content: string): EnvEntry[] {
  if (typeof content !== 'string') invalid(1, 'Contenu invalide.');
  if (Buffer.byteLength(content, 'utf8') > ENV_IMPORT_MAX_BYTES) {
    throw new HttpError(422, 'ENV_FILE_TOO_LARGE', 'Le fichier dépasse la limite de 100 Ko.');
  }

  const source = content.replace(/^\uFEFF/, '');
  const values = new Map<string, string>();
  let assignmentCount = 0;
  let cursor = 0;
  let line = 1;

  while (cursor < source.length) {
    const parsed = parseAssignment(source, cursor, line);
    if (parsed) {
      assignmentCount += 1;
      if (assignmentCount > ENV_IMPORT_MAX_ENTRIES) {
        throw new HttpError(422, 'ENV_FILE_TOO_MANY_ENTRIES', 'Le fichier dépasse la limite de 500 variables.');
      }
      values.set(parsed.key, parsed.value);
      line = parsed.line;
      cursor = parsed.end;
    }

    while (cursor < source.length && source[cursor] !== '\n' && source[cursor] !== '\r') cursor += 1;
    if (source[cursor] === '\r' && source[cursor + 1] === '\n') cursor += 2;
    else if (source[cursor] === '\r' || source[cursor] === '\n') cursor += 1;
    line += 1;
  }

  return Array.from(values, ([key, value]) => ({ key, value }));
}

function validKey(key: string): asserts key is string {
  if (!ENV_KEY_PATTERN.test(key) || key.length > 256) {
    throw new HttpError(422, 'INVALID_ENV_KEY', 'Nom de variable invalide.');
  }
}

/** Sérialise les valeurs avec des guillemets doubles JSON, sans interpolation. */
export function serializeEnvFile(entries: readonly EnvEntry[]): string {
  return entries
    .map(({ key, value }) => {
      validKey(key);
      return `${key}=${JSON.stringify(value)}\n`;
    })
    .join('');
}
