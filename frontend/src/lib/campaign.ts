import { api } from './api';
import { getDeviceType, getSessionId } from './tracking';

/** Advertising links carry ?utm_source=…&utm_campaign=… . The label is read once, as the page
 *  loads: the first in-app navigation drops it from the address. */

interface Campaign {
  source: string;
  campaign: string;
  path: string;
}

const KEY = 'ts-campaign';
const LABEL = /^[a-z0-9_.-]{1,60}$/;

function readAddress(): Campaign | null {
  const params = new URLSearchParams(window.location.search);
  const source = (params.get('utm_source') ?? '').toLowerCase();
  const campaign = (params.get('utm_campaign') ?? '').toLowerCase();
  if (!LABEL.test(source) || (campaign && !LABEL.test(campaign))) return null;
  return { source, campaign, path: window.location.pathname.slice(0, 200) };
}

/** The label this very visit arrived with. */
const landed = readAddress();

function stored(): (Campaign & { sent?: boolean }) | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

function save(value: Campaign & { sent?: boolean }) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // storage blocked
  }
}

/** Call at bootstrap. The first label a browser arrives with is the one that counts; it is
 *  sent again on later visits until the server has taken it. */
export function captureCampaign() {
  const value: (Campaign & { sent?: boolean }) | null = stored() ?? landed;
  if (!value || value.sent) return;
  save(value);
  const { source, campaign, path } = value;
  api
    .post('/traffic/source', { sessionId: getSessionId(), deviceType: getDeviceType(), source, campaign, path })
    .then(() => save({ ...value, sent: true }))
    .catch(() => {});
}

/** `url` with this visitor's label, for the links that move them into another browser. */
export function withCampaign(url: string): string {
  const value = landed ?? stored();
  if (!value) return url;
  const next = new URL(url);
  next.searchParams.set('utm_source', value.source);
  if (value.campaign) next.searchParams.set('utm_campaign', value.campaign);
  return next.toString();
}

/** Inside Telegram and the like, "open in browser" takes whatever is in the address bar, so
 *  the label stays there while the person moves around the site. */
export function keepCampaignInAddress() {
  if (!landed || window.location.search.includes('utm_source=')) return;
  window.history.replaceState(window.history.state, '', withCampaign(window.location.href));
}
