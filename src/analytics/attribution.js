const STORAGE_KEY = 'atelier_nusa_attribution';
const SESSION_KEY = 'atelier_nusa_session_id';
const INTERNAL_KEY = 'atelier_nusa_internal';

// Explicit audit opt-in only; an unmarked visitor is not classified as external.
export function getTrafficKind() {
  if (typeof window === 'undefined') return 'unclassified';
  const marker = new URLSearchParams(window.location.search).get('atn_internal');
  try {
    if (marker === '1') window.sessionStorage.setItem(INTERNAL_KEY, '1');
    if (marker === '0') window.sessionStorage.removeItem(INTERNAL_KEY);
    if (marker === '0') return 'unclassified';
    return marker === '1' || window.sessionStorage.getItem(INTERNAL_KEY) === '1' ? 'internal' : 'unclassified';
  } catch {
    // URL opt-in still protects the current page when storage is blocked.
    return marker === '1' ? 'internal' : 'unclassified';
  }
}

// Legacy inline handlers (non-module pages) read the same decision through a
// global helper instead of duplicating the URL/sessionStorage logic.
if (typeof window !== 'undefined' && typeof window.atelierNusaTrafficKind !== 'function') {
  window.atelierNusaTrafficKind = getTrafficKind;
}
const CAMPAIGN_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];

function readStored() {
  try {
    return JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveStored(value) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Tracking should never block a lead form when storage is unavailable.
  }
}

export function getSessionId() {
  if (typeof window === 'undefined') return '';
  try {
    const stored = window.sessionStorage.getItem(SESSION_KEY);
    if (stored) return stored;
    const generated = typeof window.crypto?.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_KEY, generated);
    return generated;
  } catch {
    return '';
  }
}

function readTouch() {
  const params = new URLSearchParams(window.location.search);
  const touch = {};

  for (const key of CAMPAIGN_KEYS) {
    const value = params.get(key);
    if (value) touch[key] = value.slice(0, 200);
  }

  if (!touch.utm_source && touch.gclid) touch.utm_source = 'google';
  if (!touch.utm_medium && touch.gclid) touch.utm_medium = 'cpc';
  if (!touch.utm_source && touch.fbclid) touch.utm_source = 'facebook';
  if (!touch.utm_medium && touch.fbclid) touch.utm_medium = 'social';

  try {
    touch.referrer_host = document.referrer ? new URL(document.referrer).hostname : '';
    const internalHosts = ['ateliernusa.id', 'www.ateliernusa.id', window.location.hostname];
    if (internalHosts.includes(touch.referrer_host)) touch.referrer_host = '';
  } catch {
    touch.referrer_host = '';
  }
  touch.has_campaign = CAMPAIGN_KEYS.some((key) => touch[key]);
  return touch;
}

export function getAttribution() {
  if (typeof window === 'undefined') return {};

  const stored = readStored();
  const current = readTouch();
  const landingPage = stored.landing_page || window.location.pathname;

  if (!stored.first_touch) {
    stored.first_touch = current;
  }

  if (current.has_campaign || current.referrer_host) {
    stored.last_touch = current;
  } else if (!stored.last_touch) {
    stored.last_touch = { lead_source: 'direct' };
  }

  stored.landing_page = landingPage;
  saveStored(stored);

  const first = stored.first_touch || {};
  const last = stored.last_touch || {};
  const leadSource = last.utm_source
    ? `${last.utm_source}/${last.utm_medium || 'unknown'}`
    : last.gclid
      ? 'google/cpc'
      : last.referrer_host
        ? 'referral'
        : 'direct';

  return {
    lead_source: leadSource,
    landing_page: landingPage,
    referrer_host: last.referrer_host || '',
    utm_source: last.utm_source || '',
    utm_medium: last.utm_medium || '',
    utm_campaign: last.utm_campaign || '',
    utm_term: last.utm_term || '',
    utm_content: last.utm_content || '',
    gclid: last.gclid || '',
    fbclid: last.fbclid || '',
    first_utm_source: first.utm_source || '',
    first_utm_medium: first.utm_medium || '',
    first_utm_campaign: first.utm_campaign || '',
    first_utm_term: first.utm_term || '',
    first_utm_content: first.utm_content || '',
    first_gclid: first.gclid || '',
    first_fbclid: first.fbclid || '',
    session_id: getSessionId(),
    ...(getTrafficKind() === 'internal' ? { traffic_kind: 'internal' } : {}),
  };
}

if (typeof window !== 'undefined') {
  window.atelierNusaAttribution = getAttribution;
}
