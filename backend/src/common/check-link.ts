import { lookup as dnsLookup, type LookupAddress } from 'dns';
import http from 'http';
import https from 'https';
import { BlockList, isIP, type LookupFunction } from 'net';

export interface LinkProblem {
  text: string;
  /** Surely dead, as opposed to a site that may only be down for now. */
  sure: boolean;
}

const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 8;

// Links come from users, so the server must not be led into its own network.
const internal = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]
] as const) {
  internal.addSubnet(net, prefix, 'ipv4');
}
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');

function isPublic(address: string): boolean {
  return isIP(address) === 6 ? publicV6.check(address, 'ipv6') : !internal.check(address, 'ipv4');
}

/** Checked at the moment of connecting, so the name cannot resolve differently later. */
const publicLookup: LookupFunction = (host, options, callback) => {
  dnsLookup(host, { ...options, all: true }, (error, found) => {
    const addresses = (found as LookupAddress[] | undefined)?.filter((a) => isPublic(a.address)) ?? [];
    if (error || !addresses.length) {
      callback(error ?? Object.assign(new Error('Internal address'), { code: 'EINTERNAL' }), '', 4);
    } else if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, addresses[0].address, addresses[0].family);
    }
  });
};

function head(url: URL): Promise<{ status: number; location?: string }> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && !isPublic(host)) {
      reject(Object.assign(new Error('Internal address'), { code: 'EINTERNAL' }));
      return;
    }
    const req = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        lookup: publicLookup,
        maxHeaderSize: 65536,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
          accept: 'text/html,*/*'
        }
      },
      (res) => {
        resolve({ status: res.statusCode ?? 0, location: res.headers.location });
        // Only the headers matter.
        res.destroy();
      }
    );
    req.on('error', reject);
  });
}

/** null when the link works or there is no telling: sites that turn robots away (401, 403, 429)
 *  and certificate chains only a browser can complete are not reported. */
export async function checkLink(link: string): Promise<LinkProblem | null> {
  if (/^(mailto|tel|tg):/i.test(link)) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { text: 'это не ссылка', sure: true };
  }
  if (!/^https?:$/.test(url.protocol)) return { text: 'это не ссылка', sure: true };

  try {
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      if (/\/closedform$/.test(url.pathname) && url.hostname === 'docs.google.com') {
        return { text: 'форма закрыта', sure: true };
      }
      const { status, location } = await head(url);
      if (status >= 300 && status < 400 && location) {
        const next = new URL(location, url);
        if (!/^https?:$/.test(next.protocol)) return null;
        url = next;
        continue;
      }
      if (status === 404 || status === 410) return { text: `страницы нет (${status})`, sure: true };
      if (status >= 500) return { text: `ошибка на сайте (${status})`, sure: false };
      return null;
    }
    return null;
  } catch (e) {
    const { code, name } = e as { code?: string; name?: string };
    if (code === 'ENOTFOUND') return { text: 'такого сайта нет', sure: true };
    if (code === 'EINTERNAL') return { text: 'адрес не открывается из интернета', sure: true };
    if (name === 'AbortError' || name === 'TimeoutError' || ['ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH'].includes(code ?? '')) {
      return { text: 'сайт не отвечает', sure: false };
    }
    return null;
  }
}
