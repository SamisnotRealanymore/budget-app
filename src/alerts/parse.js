// Turns one bank-alert email (already opened on this device) into a
// transaction. Bank-specific readers come first; a careful general reader
// handles the rest. Anything that doesn't look like a single purchase,
// deposit or transfer is ignored (newsletters, statements ready, etc.).
import { localDay } from '../budget/dates.js';

const AMOUNT =
  /(?:CAD|C\$|\$)\s?(-?\d{1,3}(?:,\d{3})*(?:\.\d{2})|-?\d+(?:\.\d{2}))(?!\d)|(-?\d{1,3}(?:,\d{3})*\.\d{2})\s?(?:CAD|\$)/i;
const num = (s) => Number(String(s).replace(/,/g, ''));
const tidy = (s) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim();

const IN_WORDS =
  /\b(deposit(?:ed)?|refund(?:ed)?|credit(?:ed)? to|received|has been (?:deposited|credited)|incoming|you(?:'ve| have) (?:got|received) money|payment received|returned|cash ?back|reversal|sent you)\b/i;
const OUT_WORDS =
  /\b(purchase|charged?|spent|withdraw(?:al|n)?|debit(?:ed)?|payment (?:made|sent)|sent(?! you)|pre-?authori[sz]ed|transaction (?:of|for)|was used|authori[sz]ation)\b/i;
const NOT_A_TX =
  /\b(statement is ready|e-?statement|log ?in|sign(?:ed)? in|password|verification code|one-time|security code|new device|offer|promo|survey|newsletter|reward(?:s)? summary|payment due|minimum payment|due date|available credit|balance alert|low balance|your balance)\b/i;

// "A new e-Statement has been issued… Minimum payment due: $X" and the like.
// The amount in these is what's owed, not money spent, so they're never a transaction.
// Only the subject and opening lines are checked: footers often say "go paperless with e-Statements".
const STATEMENT =
  /\be-?statement\b(?!s)|\bstatement (?:has been |is )?(?:issued|ready|available|now available)\b|\bnew statement\b|\bminimum (?:payment|amount) (?:is )?due\b|\bpayment due date\b/i;
const isStatement = (mail) => STATEMENT.test(tidy(mail?.subject) + ' ' + tidy(String(mail?.body || '').slice(0, 300)));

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
    /(?:merchant|description|payee|store|where)\s*[:-]\s*([^\n]{2,60})/i,
    /\b(?:at|@)\s+([A-Z0-9][^\n]{1,60}?)(?=\s+(?:on|for|was|has|using|with|in the amount|\d{1,2}[/-])\b|[.,;\n]|$)/,
    /\bfrom\s+([A-Z][^\n]{1,50}?)(?=\s+(?:on|has|was|to)\b|[.,;\n]|$)/,
    /\bto\s+([A-Z][^\n]{1,50}?)(?=\s+(?:on|has|was|from)\b|[.,;\n]|$)/,
  ];
  for (const p of pats) {
    const m = p.exec(t);
    if (m) {
      const v = tidy(m[1])
        .replace(/^(the|a)\s+/i, '')
        .replace(/[*#]+$/, '')
        .trim();
      if (v.length >= 2 && !/^(your|you|our|account|card|this|the)\b/i.test(v)) return v.slice(0, 60);
    }
  }
  return '';
}

// ---- Scotiabank InfoAlerts (same rules as the old BankAlerts.gs v3) ----
const SC_JUNK =
  /info\s*alerts?|scotia\s*bank|scotiabank|prevent incurring|applicable fees|unsubscribe|this (e-?mail|message)/i;
const SC_SKIP = /prevent incurring|low balance|minimum balance|balance (is|has)( fallen| dropped| gone)? below/i;
const SC_NOISE = /\b(balance|payment due|statement (is )?ready|sign(ed)?[ -]?in|password|security code)\b/i;
const SC_TXWORD = /purchase|withdraw|e-?transfer|deposit|transaction|authori[sz]ation|charge|debit|refund|payment/i;
function parseScotia(mail) {
  const subject = tidy(mail.subject);
  // only the alert's own words, not the footer (which mentions credit cards and Visa)
  const body = String(mail.body || '')
    .replace(/\r/g, '')
    .split(
      /\n\s*(?:please do not reply|this (?:e-?mail|message) was sent|unsubscribe|to stop receiving|©|scotiabank is a registered)/i,
    )[0];
  const text = tidy(subject + ' ' + body);
  // decide what kind of email it is from its first lines only: footers mention
  // balances, signing in, Visa cards and so on
  const head = tidy(subject + ' ' + body.slice(0, 500));
  if (SC_SKIP.test(head) || STATEMENT.test(head)) return null;
  if (SC_NOISE.test(head) && !SC_TXWORD.test(head)) return null;
  const am = /\$\s?([\d,]+\.\d{2})/.exec(text);
  if (!am) return null;
  const amount = Math.round(num(am[1]) * 100) / 100;
  if (!(amount > 0)) return null;
  const isDebit = /interac|scotiacard|debit card|chequing|\bdebit\b/i.test(head);
  let type;
  if (/interac debit/i.test(text) || (isDebit && /purchase/i.test(text))) type = 'Interac debit';
  else if (/e-?transfer/i.test(text)) type = 'e-Transfer';
  else if (/\b(abm|atm)\b|cash withdrawal/i.test(text)) type = 'ABM withdrawal';
  else if (/bill payment/i.test(text)) type = 'Bill payment';
  else if (/\bdeposit/i.test(text)) type = 'Deposit';
  else if (/refund|credited to your/i.test(text)) type = 'Refund';
  else if (/purchase|authori[sz]ation|charge|transaction|withdraw|payment/i.test(text)) type = 'Purchase';
  else return null; // an amount, but no sign of what it was: leave it for the person
  const incoming =
    /sent you|you'?ve received|has been deposited|was deposited|deposit of|refund/i.test(text) &&
    !/sent to/i.test(text);
  const received = /received/i.test(text) && !/sent to|was sent|withdraw|purchase|payment to/i.test(text);
  const moneyIn = type === 'Deposit' || type === 'Refund' || incoming || received;
  let merchant = '';
  const credit = /for \$\s?[\d,]+\.\d{2} at (.+?) on account/i.exec(text);
  if (credit) merchant = credit[1];
  else if (type !== 'Interac debit') {
    const m =
      /\b(?:at|to|from)\s+([A-Za-z0-9][A-Za-z0-9&'*#/.\- ]{1,40}?)(?=\s+(?:on|for|was|has|in|from|using|with)\b|[.,;]|$)/.exec(
        text.replace(/\$\s?[\d,]+\.\d{2}/g, ' '),
      );
    if (m) merchant = m[1];
  }
  merchant = tidy(merchant);
  if (
    merchant &&
    (SC_JUNK.test(merchant) || /^(your|the|a|an)\b/i.test(merchant) || /^\d{1,2}(:\d{2})?\s*(am|pm)?$/i.test(merchant))
  )
    merchant = '';
  const kind = credit || (!isDebit && /visa|mastercard|credit card|account \d{4}\*/i.test(text)) ? 'Credit' : 'Debit';
  return {
    mid: String(mail.id),
    date: localDay(new Date(Number(mail.at) || Date.now())),
    amount,
    moneyIn,
    bank: merchant || type,
    desc: merchant,
    account: '',
    kind,
    source: 'Scotiabank',
  };
}

/**
 * @param {{id:string, at:number, from:string, subject:string, body:string}} mail
 * @returns {{ mid: string, date: string, amount: number, moneyIn: boolean, bank: string, desc: string, account: string, kind?: string, source: string } | null}
 */
export function parseAlert(mail) {
  if (!mail || !mail.id) return null;
  const subject = tidy(mail.subject);
  const body = String(mail.body || '').replace(/\r/g, '');
  const bank = bankOf(mail.from);
  if (bank === 'Scotiabank') return parseScotia(mail);
  if (isStatement(mail)) return null;
  if (NOT_A_TX.test(subject) && !IN_WORDS.test(subject) && !OUT_WORDS.test(subject)) return null;
  const m = AMOUNT.exec(subject) || AMOUNT.exec(body);
  if (!m) return null;
  const raw = num(m[1] || m[2]);
  const amount = Math.round(Math.abs(raw) * 100) / 100;
  if (!(amount > 0) || amount > 1e6) return null;
  const head = subject + ' ' + body.slice(0, 600);
  const inn = IN_WORDS.test(head),
    out = OUT_WORDS.test(head);
  if (!inn && !out) return null;
  const moneyIn = inn && !(out && OUT_WORDS.exec(head).index < IN_WORDS.exec(head).index);
  const merchant = merchantOf(body.slice(0, 1500)) || merchantOf(subject);
  const date = localDay(new Date(Number(mail.at) || Date.now()));
  return {
    mid: String(mail.id),
    date,
    amount,
    moneyIn,
    bank: merchant || `${bank || 'Bank'} ${moneyIn ? 'deposit' : 'purchase'}`,
    desc: merchant,
    account: '',
    kind: bank === 'Amex' ? 'Credit' : undefined,
    source: bank,
  };
}

/** An email we couldn't read that still looks like it might be a transaction
 *  (has an amount, isn't a statement notice, low-balance warning, etc.). */
export function worthKeeping(mail) {
  const text = tidy(mail?.subject) + '\n' + String(mail?.body || '').slice(0, 2000);
  return AMOUNT.test(text); // any bank email with an amount is shown, so nothing disappears silently
}
