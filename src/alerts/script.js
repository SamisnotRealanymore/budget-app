// Builds the personal Gmail script and its manifest. Loaded only when someone
// opens the bank-alert setup, so TweetNaCl isn't in the main bundle.
import template from './gmail-script.gs.txt?raw';
// Not a duplicate of libsodium: this source is pasted into the person's Google script, which can't run
// WebAssembly. The app itself never runs it.
import nacl from 'tweetnacl/nacl.min.js?raw';

/** Common Canadian banks and cards, by the domains their alert emails come from. */
export const BANKS = [
  ['scotiabank', 'Scotiabank', ['scotiabank.com']],
  ['amex', 'American Express', ['americanexpress.com', 'aexp.com', 'welcome.aexp.com']],
  ['td', 'TD', ['td.com', 'tdbank.com', 'notifications.td.com']],
  ['rbc', 'RBC', ['rbc.com', 'rbcroyalbank.com']],
  ['cibc', 'CIBC', ['cibc.com', 'cibc.ca']],
  ['bmo', 'BMO', ['bmo.com']],
  ['tangerine', 'Tangerine', ['tangerine.ca']],
  ['simplii', 'Simplii', ['simplii.com']],
  ['nbc', 'National Bank', ['nbc.ca', 'bnc.ca']],
  ['desjardins', 'Desjardins', ['desjardins.com']],
  ['eq', 'EQ Bank', ['eqbank.ca']],
  ['wealthsimple', 'Wealthsimple', ['wealthsimple.com']],
  ['koho', 'KOHO', ['koho.ca']],
  ['capitalone', 'Capital One', ['capitalone.com', 'capitalone.ca']],
  ['interac', 'Interac e-Transfer', ['payments.interac.ca', 'interac.ca']],
];

/** "alerts@mybank.ca, otherbank.com" → ['mybank.ca', 'otherbank.com'] (anything odd is dropped) */
export function cleanDomains(text) {
  return [
    ...new Set(
      String(text || '')
        .toLowerCase()
        .split(/[\s,;]+/)
        .map((x) => x.replace(/^.*@/, '').replace(/^www\./, ''))
        .filter((d) => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d) && d.length <= 80),
    ),
  ].slice(0, 10);
}

export function searchFor(keys, extra = []) {
  const domains = [...BANKS.filter(([k]) => keys.includes(k)).flatMap(([, , d]) => d), ...extra];
  return domains.length ? `from:(${domains.join(' OR ')})` : '';
}

export function buildScript({ server, appKey, token, publicKey, search }) {
  const config = JSON.stringify({ server, appKey, token, publicKey, search }, null, 2);
  return template.replace('__CONFIG__', () => config).replace('__NACL__', () => nacl.trim());
}

export function buildManifest(timeZone) {
  return JSON.stringify(
    {
      timeZone: timeZone || 'America/Toronto',
      runtimeVersion: 'V8',
      exceptionLogging: 'STACKDRIVER',
      // Google's built-in Gmail service: turned on by this file, no Cloud Console step
      dependencies: { enabledAdvancedServices: [{ userSymbol: 'Gmail', serviceId: 'gmail', version: 'v1' }] },
      oauthScopes: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/script.external_request',
        'https://www.googleapis.com/auth/script.scriptapp',
      ],
    },
    null,
    2,
  );
}
