const crypto = require('node:crypto');

function matchingStep(seed, code, now = Date.now()) {
  if (!/^[A-Z2-7]{32}$/.test(seed)) throw new Error('Invalid authenticator configuration');
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(seed, c => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
  for (const offset of [0, -1, 1]) {
    const step = Math.floor(now / 30000) + offset;
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const mac = crypto.createHmac('sha1', key).update(counter).digest();
    const expected = String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return step;
  }
  return null;
}
module.exports = { matchingStep };
