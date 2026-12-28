import dns from 'node:dns/promises';
import net from 'node:net';
import { validateHttpUrl } from './validators.js';

function parseIpv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function inIpv4Range(ipInt, cidrBase, maskBits) {
  const baseInt = parseIpv4ToInt(cidrBase);
  if (ipInt === null || baseInt === null) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, private, link-local,
 * CGNAT, cloud metadata, or reserved ranges.
 */
export function isDisallowedIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return true;
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isDisallowedIp(mapped);
    }
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isDisallowedIp(ipv4);
      }
    }
    return true;
  }

  if (net.isIPv4(ip)) {
    const n = parseIpv4ToInt(ip);
    if (n === null) return true;
    return (
      inIpv4Range(n, '0.0.0.0', 8) ||
      inIpv4Range(n, '10.0.0.0', 8) ||
      inIpv4Range(n, '100.64.0.0', 10) ||
      inIpv4Range(n, '127.0.0.0', 8) ||
      inIpv4Range(n, '169.254.0.0', 16) ||
      inIpv4Range(n, '172.16.0.0', 12) ||
      inIpv4Range(n, '192.0.0.0', 24) ||
      inIpv4Range(n, '192.0.2.0', 24) ||
      inIpv4Range(n, '192.168.0.0', 16) ||
      inIpv4Range(n, '198.18.0.0', 15) ||
      inIpv4Range(n, '224.0.0.0', 4) ||
      inIpv4Range(n, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    const firstWord = parseInt(ip.split(':')[0] || '0', 16);
    if (Number.isNaN(firstWord)) return true;
    // fc00::/7 (Unique local), fe80::/10 (Link-local), ff00::/8 (Multicast)
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    if ((firstWord & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

/**
 * Validates URL syntax, scheme, standard port, and resolved DNS IP addresses.
 */
export async function validateRemoteUrlWithDns(
  rawUrl,
  { lookupFn = (host) => dns.lookup(host, { all: true }), allowedPorts = ['', '80', '443'] } = {}
) {
  const urlCheck = validateHttpUrl(rawUrl);
  if (!urlCheck.ok) {
    return { ok: false, reason: 'INVALID_URL', error: urlCheck.error };
  }

  const parsed = new URL(urlCheck.url);
  if (!allowedPorts.includes(parsed.port)) {
    return { ok: false, reason: 'DISALLOWED_PORT', error: 'Destination port is not allowed' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isDisallowedIp(host)) {
      return { ok: false, reason: 'SSRF_BLOCKED', error: 'Private or loopback IP address blocked' };
    }
    return { ok: true, url: parsed.toString() };
  }

  try {
    const records = await lookupFn(host);
    const list = Array.isArray(records) ? records : [records];
    if (list.length === 0) {
      return { ok: false, reason: 'DNS_FAILED', error: 'Hostname did not resolve' };
    }
    for (const rec of list) {
      const addr = typeof rec === 'string' ? rec : rec?.address;
      if (isDisallowedIp(addr)) {
        return { ok: false, reason: 'SSRF_BLOCKED', error: 'Hostname resolved to disallowed IP range' };
      }
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, reason: 'DNS_FAILED', error: 'Could not resolve hostname' };
  }
}

/**
 * Fetches an external URL manually validating every redirect hop against SSRF rules.
 */
export async function safeFetchWithRedirects(
  initialUrl,
  {
    fetchImpl = globalThis.fetch,
    lookupFn,
    timeoutMs = 5000,
    maxRedirects = 3,
    headers = {},
    skipDnsCheck = false,
  } = {}
) {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = skipDnsCheck
      ? validateHttpUrl(currentUrl)
      : await validateRemoteUrlWithDns(currentUrl, { lookupFn });

    if (!check.ok) {
      return { ok: false, reason: check.reason || 'SSRF_BLOCKED', error: check.error };
    }
    const parsedHop = new URL(check.url);
    if (!['', '80', '443'].includes(parsedHop.port)) {
      return { ok: false, reason: 'DISALLOWED_PORT', error: 'Destination port is not allowed' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(check.url, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers,
      });
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        reason: err?.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'FETCH_ERROR',
        error: err?.message,
      };
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers?.get?.('location');
      if (!location || hop === maxRedirects) {
        return { ok: false, reason: 'TOO_MANY_REDIRECTS', status: res.status };
      }
      try {
        currentUrl = new URL(location, check.url).toString();
      } catch {
        return { ok: false, reason: 'INVALID_REDIRECT', status: res.status };
      }
      continue;
    }

    return { ok: true, response: res, finalUrl: check.url };
  }

  return { ok: false, reason: 'TOO_MANY_REDIRECTS' };
}
