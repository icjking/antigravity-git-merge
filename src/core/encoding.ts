import crypto from 'node:crypto';
import iconv from 'iconv-lite';
import type { EolType, FileEncodingInfo } from '../shared/types';

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const UTF16_LE_BOM = Buffer.from([0xff, 0xfe]);
const UTF16_BE_BOM = Buffer.from([0xfe, 0xff]);
const BINARY_CHECK_BYTES = 8192;

export function isBinaryBuffer(buf: Buffer): boolean {
  const limit = Math.min(buf.length, BINARY_CHECK_BYTES);
  for (let i = 0; i < limit; i++) {
    if (buf[i] === 0x00) {
      return true;
    }
  }
  return false;
}

export function detectEol(text: string): EolType {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 13) {
      if (i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
        crlf++;
        i++;
      } else {
        cr++;
      }
    } else if (ch === 10) {
      lf++;
    }
  }
  if (crlf === 0 && lf === 0 && cr === 0) {
    return 'LF';
  }
  if (crlf >= lf && crlf >= cr) {
    return 'CRLF';
  }
  if (lf >= cr) {
    return 'LF';
  }
  return 'CR';
}

export function normalizeToLf(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function applyEol(lfText: string, eol: EolType): string {
  const normalized = normalizeToLf(lfText);
  if (eol === 'CRLF') {
    return normalized.replace(/\n/g, '\r\n');
  }
  if (eol === 'CR') {
    return normalized.replace(/\n/g, '\r');
  }
  return normalized;
}

function normalizeConfiguredEncoding(configuredEncoding?: string): string | null {
  if (!configuredEncoding) {
    return null;
  }
  const cleaned = configuredEncoding.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!cleaned || cleaned === 'utf8' || cleaned === 'utf8bom') {
    return null;
  }
  if (cleaned === 'gbk' || cleaned === 'gb2312' || cleaned === 'gb18030') {
    return 'gb18030';
  }
  if (iconv.encodingExists(configuredEncoding)) {
    return configuredEncoding;
  }
  if (iconv.encodingExists(cleaned)) {
    return cleaned;
  }
  return null;
}

export function decodeFileBuffer(
  buf: Buffer,
  configuredEncoding?: string,
): {
  text: string;
  eol: EolType;
  hasTrailingNewline: boolean;
  encoding: FileEncodingInfo;
} {
  if (buf.length === 0) {
    return {
      text: '',
      eol: 'LF',
      hasTrailingNewline: false,
      encoding: { encoding: 'utf8', bom: false, isBinary: false },
    };
  }

  let rawText: string;
  let encoding: FileEncodingInfo;

  if (buf.length >= 3 && buf.subarray(0, 3).equals(UTF8_BOM)) {
    rawText = buf.subarray(3).toString('utf8');
    encoding = { encoding: 'utf8', bom: true, isBinary: false };
  } else if (buf.length >= 2 && buf.subarray(0, 2).equals(UTF16_LE_BOM)) {
    rawText = iconv.decode(buf.subarray(2), 'utf16-le');
    encoding = { encoding: 'utf16-le', bom: true, isBinary: false };
  } else if (buf.length >= 2 && buf.subarray(0, 2).equals(UTF16_BE_BOM)) {
    rawText = iconv.decode(buf.subarray(2), 'utf16-be');
    encoding = { encoding: 'utf16-be', bom: true, isBinary: false };
  } else if (isBinaryBuffer(buf)) {
    return {
      text: '',
      eol: 'LF',
      hasTrailingNewline: false,
      encoding: { encoding: 'binary', bom: false, isBinary: true },
    };
  } else {
    try {
      rawText = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      encoding = { encoding: 'utf8', bom: false, isBinary: false };
    } catch {
      const fallbackEnc = normalizeConfiguredEncoding(configuredEncoding) ?? 'gb18030';
      rawText = iconv.decode(buf, fallbackEnc);
      encoding = { encoding: fallbackEnc, bom: false, isBinary: false };
    }
  }

  const eol = detectEol(rawText);
  const text = normalizeToLf(rawText);
  const hasTrailingNewline = text.endsWith('\n');

  return { text, eol, hasTrailingNewline, encoding };
}

export function encodeFileBuffer(
  text: string,
  eol: EolType,
  encoding: FileEncodingInfo,
): Buffer {
  const withEol = applyEol(text, eol);
  const encLower = encoding.encoding.toLowerCase();

  let body: Buffer;
  let bomPrefix: Buffer | null = null;

  if (encLower === 'utf8' || encLower === 'utf-8') {
    body = Buffer.from(withEol, 'utf8');
    if (encoding.bom) {
      bomPrefix = UTF8_BOM;
    }
  } else if (encLower === 'utf16-le' || encLower === 'utf16le') {
    body = iconv.encode(withEol, 'utf16-le');
    if (encoding.bom) {
      bomPrefix = UTF16_LE_BOM;
    }
  } else if (encLower === 'utf16-be' || encLower === 'utf16be') {
    body = iconv.encode(withEol, 'utf16-be');
    if (encoding.bom) {
      bomPrefix = UTF16_BE_BOM;
    }
  } else if (iconv.encodingExists(encoding.encoding)) {
    body = iconv.encode(withEol, encoding.encoding);
  } else {
    body = Buffer.from(withEol, 'utf8');
  }

  return bomPrefix ? Buffer.concat([bomPrefix, body]) : body;
}

export function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function sha256Text(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}
