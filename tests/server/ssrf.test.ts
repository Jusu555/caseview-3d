import { describe, expect, it } from 'vitest';
import { assertPublicUrl, checkUrlShape, isPrivateIp } from '../../server/lib/ssrf';
import { UnsafeUrlError } from '../../server/lib/errors';
import { BodyTooLargeError } from '../../server/lib/net';
import { mockNet } from './helpers';

describe('isPrivateIp', () => {
  it('flags private, loopback, link-local and reserved IPv4', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '255.255.255.255', '198.18.0.1']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });
  it('allows public IPv4', () => {
    for (const ip of ['8.8.8.8', '93.184.216.34', '172.32.0.1', '1.1.1.1']) expect(isPrivateIp(ip), ip).toBe(false);
  });
  it('handles IPv6 incl. mapped/NAT64 forms', () => {
    for (const ip of ['::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', 'ff02::1', '2001:db8::1']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
    expect(isPrivateIp('2606:4700:4700::1111')).toBe(false);
    expect(isPrivateIp('::ffff:8.8.8.8')).toBe(false);
  });
});

describe('checkUrlShape / assertPublicUrl', () => {
  it('rejects bad schemes, credentials, ports and local hostnames', () => {
    for (const u of ['file:///etc/passwd', 'gopher://x.com/', 'http://user:pw@example.com/', 'http://example.com:22/', 'http://localhost/', 'http://foo.localhost/', 'http://printer.local/', 'http://metadata.google.internal/', 'http://intranet/']) {
      expect(() => checkUrlShape(u), u).toThrow(UnsafeUrlError);
    }
  });
  it('rejects literal private IPs in any notation (WHATWG normalises decimal/hex)', () => {
    for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://[::1]/', 'http://[::ffff:169.254.169.254]/', 'http://169.254.169.254/latest/meta-data']) {
      expect(() => checkUrlShape(u), u).toThrow(UnsafeUrlError);
    }
  });
  it('resolves DNS and rejects if any address is private', async () => {
    await expect(assertPublicUrl('https://rebind.example.com/', async () => ['93.184.216.34', '127.0.0.1'])).rejects.toThrow(UnsafeUrlError);
    await expect(assertPublicUrl('https://ok.example.com/', async () => ['93.184.216.34'])).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('https://nx.example.com/', async () => { throw new Error('ENOTFOUND'); })).rejects.toThrow(UnsafeUrlError);
  });
});

describe('net.request', () => {
  it('follows redirects manually and blocks redirects into private space', async () => {
    const { net } = mockNet({
      'https://cdn.example.com/a.jpg': { status: 302, headers: { location: 'http://127.0.0.1:8080/secret' } },
    });
    await expect(net.request('https://cdn.example.com/a.jpg')).rejects.toThrow(UnsafeUrlError);
  });
  it('enforces body size limits', async () => {
    const { net } = mockNet({
      'https://cdn.example.com/big.jpg': { status: 200, body: Buffer.alloc(2048), headers: { 'content-type': 'image/jpeg' } },
    });
    await expect(net.request('https://cdn.example.com/big.jpg', { maxBytes: 1024 })).rejects.toBeInstanceOf(BodyTooLargeError);
    const ok = await net.request('https://cdn.example.com/big.jpg', { maxBytes: 4096 });
    expect(ok.body.length).toBe(2048);
  });
});
