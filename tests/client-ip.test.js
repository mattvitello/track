const assert = require('node:assert/strict');
const test = require('node:test');
require('../scripts/register-typescript.cjs');
const { normalizeIp, vercelClientIp } = require('../src/server/client-ip.ts');

test('the Track hostname uses Cloudflare visitor IPs only from its Vercel-reported proxies', () => {
  const headers = {
    host: 'track.mattvitello.com',
    'x-vercel-forwarded-for': '172.64.10.20',
    'cf-connecting-ip': '2001:0db8::125',
  };
  assert.equal(vercelClientIp(headers), '2001:db8::125');
  assert.equal(vercelClientIp({ ...headers, 'x-vercel-forwarded-for': '2606:4700::1' }), '2001:db8::125');
  assert.equal(vercelClientIp({ ...headers, 'x-vercel-forwarded-for': '198.51.100.1' }), '198.51.100.1');
  assert.equal(vercelClientIp({ ...headers, host: 'track.vercel.app' }), '172.64.10.20');
  assert.equal(vercelClientIp({ ...headers, 'x-vercel-forwarded-for': undefined }), null);
  assert.equal(normalizeIp('::ffff:127.0.0.1'), '127.0.0.1');
  assert.equal(normalizeIp('fe80::1%en0'), null);
});
