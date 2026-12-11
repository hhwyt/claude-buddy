import { describe, expect, it } from 'vitest';
import { allStrings, apiAccessIn, apiErrorText, daysLeft, guestAuthorization, isIpv4, parseApiAnswer, parseDelivery, parseExpiry, parseOwnProxy } from '../../../electron/core/residential';

const DELIVERY = `【IP 1】
IP：203.0.113.10
SOCKS5 端口：50101
HTTP 端口：50100
用户名：hl_user1
密码：pw-secret-1
到期：08.12.2026
【IP 2】
IP：203.0.113.2
SOCKS5 端口：50201
用户名：hl_user2
密码：pw-2
到期：1.1.2027
API 地址：https://humanslive.ai/api/ip/DJ123-01
API 令牌：tok_abcdef123456`;

describe('residential', () => {
  it('L-04 own fixed IP: host:port:user:pass, IPv4 or a gateway name, socks5 by default', () => {
    expect(parseOwnProxy('1.2.3.4:1080:me:p:a:ss')).toEqual({ server: '1.2.3.4', port: 1080, protocol: 'socks5', username: 'me', password: 'p:a:ss' });
    expect(parseOwnProxy(' http://gw.example.com:8080:u:p ')).toMatchObject({ server: 'gw.example.com', protocol: 'http', port: 8080 });
    for (const bad of ['', '1.2.3.4:1080:me', '1.2.3:1080:u:p', '1.2.3.4:0:u:p', '1.2.3.4:70000:u:p', '1.2.3.4:x:u:p', 'bad_host:1:u:p', '1.2.3.4:1::p']) {
      expect(parseOwnProxy(bad)).toBeNull();
    }
  });

  it('L-04 HumansLive delivery text: picks the IP in use, reads expiry and the API token lines', () => {
    expect(parseDelivery(DELIVERY)).toEqual({ proxy: { server: '203.0.113.10', port: 50101, protocol: 'socks5', username: 'hl_user1', password: 'pw-secret-1' }, expiresOn: '2026-12-08' });
    expect(parseDelivery(DELIVERY, '203.0.113.2')?.expiresOn).toBe('2027-01-01');
    expect(parseDelivery('没有内容')).toBeNull();
    expect(apiAccessIn(DELIVERY)).toEqual({ orderNo: 'DJ123-01', token: 'tok_abcdef123456' });
    expect(apiAccessIn('IP：1.2.3.4')).toBeNull();
    expect(parseExpiry(null)).toBeNull();
  });

  it('L-04 HumansLive IP API answer', () => {
    const info = parseApiAnswer({ status: 'expiring', autoRenew: false, balance: 10, renewPrice: 28, orderUrl: 'o', renewUrl: 'r', expiresAt: '2026-12-01T00:00:00Z',
      proxies: [{ ip: '9.9.9.9', portSocks: 1, login: 'a', password: 'b', expiresAt: '2026-12-09T00:00:00Z' }, { ip: '8.8.8.8', portSocks: 2, login: 'c', password: 'd' }] }, '8.8.8.8');
    expect(info).toMatchObject({ proxy: { server: '8.8.8.8', port: 2 }, expiresOn: '2026-12-01', status: 'expiring', autoRenew: false, balance: 10, renewPrice: 28, orderUrl: 'o', renewUrl: 'r' });
    expect(parseApiAnswer({ status: 'weird', proxies: [{ ip: 'x' }] })).toMatchObject({ proxy: null, status: null, autoRenew: null, balance: null, expiresOn: null, orderUrl: null });
    expect(parseApiAnswer({}).proxy).toBeNull();
  });

  it('L-04 helpers', () => {
    expect(allStrings({ a: ['x', { b: 'y' }], c: 1 })).toEqual(['x', 'y']);
    expect(guestAuthorization(' A@B.com ', ' pw ')).toBe(`Guest ${Buffer.from('a@b.com\npw').toString('base64url')}`);
    const now = new Date('2026-12-05T12:00:00').getTime();
    expect(daysLeft('2026-12-08', now)).toBe(3);
    expect(daysLeft(null, now)).toBeNull();
    expect(daysLeft('garbage', now)).toBeNull();
    expect(isIpv4('256.1.1.1')).toBe(false);
    expect(apiErrorText(401, 'unauthorized')).toContain('令牌');
    expect(apiErrorText(500, null)).toContain('500');
  });
});
