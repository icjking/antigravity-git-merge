import { describe, it, expect } from 'vitest';
import iconv from 'iconv-lite';
import {
  decodeFileBuffer,
  encodeFileBuffer,
  detectEol,
  normalizeToLf,
  applyEol,
  isBinaryBuffer,
  sha256Buffer,
  sha256Text,
} from '../../src/core/encoding';

describe('encoding and EOL engine', () => {
  it('round-trips UTF-8 without BOM and LF including Chinese text', () => {
    const src = 'const label = "任务名称";\nconst desc = "描述";\n';
    const buf = Buffer.from(src, 'utf8');
    const decoded = decodeFileBuffer(buf);

    expect(decoded.encoding).toEqual({ encoding: 'utf8', bom: false, isBinary: false });
    expect(decoded.eol).toBe('LF');
    expect(decoded.hasTrailingNewline).toBe(true);
    expect(decoded.text).toBe(src);

    const encoded = encodeFileBuffer(decoded.text, decoded.eol, decoded.encoding);
    expect(encoded.equals(buf)).toBe(true);
  });

  it('preserves UTF-8 BOM and CRLF losslessly', () => {
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const body = Buffer.from('span: 8,\r\ncomponent: "el-input",\r\n', 'utf8');
    const buf = Buffer.concat([bom, body]);

    const decoded = decodeFileBuffer(buf);
    expect(decoded.encoding).toEqual({ encoding: 'utf8', bom: true, isBinary: false });
    expect(decoded.eol).toBe('CRLF');
    expect(decoded.hasTrailingNewline).toBe(true);
    expect(decoded.text).toBe('span: 8,\ncomponent: "el-input",\n');

    const encoded = encodeFileBuffer(decoded.text, 'CRLF', decoded.encoding);
    expect(encoded.equals(buf)).toBe(true);
  });

  it('preserves UTF-16 LE and UTF-16 BE BOM losslessly', () => {
    const sample = 'label: "路径"\r\n';
    const leBuf = Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode(sample, 'utf16-le')]);
    const leDecoded = decodeFileBuffer(leBuf);
    expect(leDecoded.encoding).toEqual({ encoding: 'utf16-le', bom: true, isBinary: false });
    expect(leDecoded.text).toBe('label: "路径"\n');
    expect(encodeFileBuffer(leDecoded.text, 'CRLF', leDecoded.encoding).equals(leBuf)).toBe(true);

    const beBuf = Buffer.concat([Buffer.from([0xfe, 0xff]), iconv.encode(sample, 'utf16-be')]);
    const beDecoded = decodeFileBuffer(beBuf);
    expect(beDecoded.encoding).toEqual({ encoding: 'utf16-be', bom: true, isBinary: false });
    expect(beDecoded.text).toBe('label: "路径"\n');
    expect(encodeFileBuffer(beDecoded.text, 'CRLF', beDecoded.encoding).equals(beBuf)).toBe(true);
  });

  it('decodes legacy GB18030 Chinese bytes and never misidentifies valid UTF-8 as GBK', () => {
    const gbkBuf = iconv.encode('审批流配置\r\n表单名称\r\n', 'gb18030');
    const decoded = decodeFileBuffer(gbkBuf);
    expect(decoded.encoding).toEqual({ encoding: 'gb18030', bom: false, isBinary: false });
    expect(decoded.eol).toBe('CRLF');
    expect(decoded.text).toBe('审批流配置\n表单名称\n');
    expect(encodeFileBuffer(decoded.text, 'CRLF', decoded.encoding).equals(gbkBuf)).toBe(true);

    const utf8Chinese = Buffer.from('审批流配置\n', 'utf8');
    const utf8Decoded = decodeFileBuffer(utf8Chinese, 'gbk');
    expect(utf8Decoded.encoding.encoding).toBe('utf8');
  });

  it('detects binary files via NUL bytes while excluding UTF-16 BOM files', () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    expect(isBinaryBuffer(pngHeader)).toBe(true);
    const decoded = decodeFileBuffer(pngHeader);
    expect(decoded.encoding.isBinary).toBe(true);

    const utf16WithNul = Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode('abc', 'utf16-le')]);
    expect(decodeFileBuffer(utf16WithNul).encoding.isBinary).toBe(false);
  });

  it('handles files without trailing newline and mixed CRLF/LF without phantom newlines', () => {
    const raw = 'line1\r\nline2';
    const decoded = decodeFileBuffer(Buffer.from(raw, 'utf8'));
    expect(decoded.eol).toBe('CRLF');
    expect(decoded.hasTrailingNewline).toBe(false);
    expect(decoded.text).toBe('line1\nline2');
    expect(detectEol(raw)).toBe('CRLF');
    expect(normalizeToLf(raw)).toBe('line1\nline2');
    expect(applyEol('line1\nline2', 'CRLF')).toBe('line1\r\nline2');
    expect(applyEol('line1\nline2', 'LF')).toBe('line1\nline2');

    const emptyDecoded = decodeFileBuffer(Buffer.alloc(0));
    expect(emptyDecoded.text).toBe('');
    expect(emptyDecoded.eol).toBe('LF');
    expect(emptyDecoded.hasTrailingNewline).toBe(false);
  });

  it('computes deterministic SHA-256 checksums for buffers and text', () => {
    const a = sha256Text('hello\n世界');
    const b = sha256Buffer(Buffer.from('hello\n世界', 'utf8'));
    expect(a).toBe(b);
    expect(a).toHaveLength(64);
    expect(sha256Text('different')).not.toBe(a);
  });
});
