// Turns one bank-alert email (already opened on this device) into a
// transaction. Bank-specific readers come first; a careful general reader
// handles the rest. Anything that doesn't look like a single purchase,
// deposit or transfer is ignored (newsletters, statements ready, etc.).
import { localDay } from '../budget/dates.js';

const AMOUNT = /(?:CAD|C\$|\$)\s?(-?\d{1,3}(?:,\d{3})*(?:\.\d{2})|-?\d+(?:\.\d{2}))(?!\d)|(-?\d{1,3}(?:,\d{3})*\.\d{2})\s?(?:CAD|\$)/i;
const num = (s) => Number(String(s).replace(/,/g, ''));
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();

const IN_WORDS = /\b(deposit(?:ed)?|refund(?:ed)?|credit(?:ed)? to|received|has been (?:deposited|credited)|incoming|you(?:'ve| have) (?:got|received) money|payment received|returned|cash ?back|reversal|sent you)\b/i;
const OUT_WORDS = /\b(purchase|charged?|spent|withdraw(?:al|n)?|debit(?:ed)?|payment (?:made|sent)|sent(?! you)|pre-?authori[sz]ed|transaction (?:of|for)|was used|authori[sz]ation)\b/i;
const NOT_A_TX = /\b(statement is ready|e-?statement|log ?in|sign(?:ed)? in|password|verification code|one-time|security code|new device|offer|promo|survey|newsletter|reward(?:s)? summary|payment due|minimum payment|due date|available credit|balance alert|low balance|your balance)\b/i;

function bankOf(from) {
  const f = String(from).toLowerCase();
  if (/scotiabank/.test(f)) return 'Scotiabank';
  if (/aexp|americanexpress/.test(f)) return 'Amex';
  if (/\btd\b|td\.com|tdbank/.test(f)) return 'TD';
  if (/rbc/.test(f)) return 'RBC';
  if (/cibc/.test(f)) return 'CIBC';
  if (/bmo/.test(f)) return 'BMO';
  if (/tangerine/.test(f)) return 'Tangerine';
  if (/simplii/.test(f)) return 'Simplii';
  if (/interac/.test(f)) return 'Interac';
  if (/wealthsimple/.test(f)) return 'Wealthsimple';
  if (/koho/.test(f)) return 'KOHO';
  return '';
}

/** the store or person: "at X", "to X", "from X", "Merchant: X" */
function merchantOf(text) {
  const t = text.replace(AMOUNT, ' ');
  const pats = [
    /(?:merchant|description|payee|store|where)\s*[:\-]\s*([^\n]{2,60})/i,
    /\b(?:at|@)\s+([A-Z0-9][^\n]{1,60}?)(?=\s+(?:on|for|was|has|using|with|in the amount|\d{1,2}[/-])\b|[.,;\n]|$)/,
    /\bfrom\s+([A-Z][^\n]{1,50}?)(?=\s+(?:on|has|was|to)\b|[.,;\n]|$)/,
    /\bto\s+([A-Z][^\n]{1,50}?)(?=\s+(?:on|has|was|from)\b|[.,;\n]|$)/,
  ];
  for (const p of pats) {
    const m = p.exec(t);
    if (m) {
      const v = tidy(m[1]).replace(/^(the|a)\s+/i, '').replace(/[*#]+$/, '').trim();
      if (v.length >= 2 && !/^(your|you|our|account|card|this|the)\b/i.test(v)) return v.slice(0, 60);
    }
  }
  return '';
}

/**
 * @param {{id:string, at:number, from:string, subject:string, body:string}} mail
 * @returns {{mid,date,amount,moneyIn,bank,desc,account,source}|null}
 */
export function parseAlert(mail) {
  if (!mail || !mail.id) return null;
  const subject = tidy(mail.subject);
  const body = String(mail.body || '').replace(/\r/g, '');
  const text = subject + '\n' + body;
  const bank = bankOf(mail.from);
  if (NOT_A_TX.test(subject) && !IN_WORDS.test(subject) && !OUT_WORDS.test(subject)) return null;
  const m = AMOUNT.exec(subject) || AMOUNT.exec(body);
  if (!m) return null;
  const raw = num(m[1] || m[2]);
  const amount = Math.round(Math.abs(raw) * 100) / 100;
  if (!(amount > 0) || amount > 1e6) return null;
  const head = subject + ' ' + body.slice(0, 600);
  const inn = IN_WORDS.test(head), out = OUT_WORDS.test(head);
  if (!inn && !out) return null;
  const moneyIn = inn && !(out && OUT_WORDS.exec(head).index < IN_WORDS.exec(head).index);
  const merchant = merchantOf(body.slice(0, 1500)) || merchantOf(subject);
  const date = localDay(new Date(Number(mail.at) || Date.now()));
  return { mid: String(mail.id), date, amount, moneyIn, bank: merchant || `${bank || 'Bank'} ${moneyIn ? 'deposit' : 'purchase'}`, desc: merchant, account: '', source: bank };
}
