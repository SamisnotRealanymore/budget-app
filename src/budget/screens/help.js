// Help pages.
import { esc } from './dom.js';
import { INSTALL_STEPS } from './install.js';

const HELP = [
  [
    'Getting started (the short version)',
    `<ol><li><b>Create your account</b> and save your recovery key (see the next section).</li><li><b>Install the app on your phone</b> so it opens like a normal app.</li><li><b>Turn on Face ID</b> so day to day you don't type your password.</li><li><b>Add your accounts</b> in Settings → Accounts (for example Chequing, Visa).</li><li><b>Set up bank alerts</b> so purchases show up by themselves (Settings → Bank alerts from Gmail, on a computer, about 5 minutes).</li><li><b>Set a budget</b> on the Budget tab.</li><li><b>Give everything a category.</b> Anything without one shows under “Needs your attention” on Overview.</li></ol>`,
  ],
  [
    'Creating your account',
    `<ol><li>Open the app and tap <b>Create an account</b>, or <b>Continue with Google</b>.</li><li><b>With email:</b> pick a password you'll remember, then open the confirmation email and sign in.<br><b>With Google:</b> after Google, the app asks you to choose an <b>unlock password</b>. That's the key to your data; Google never sees it.</li><li>The app shows your <b>recovery key</b> once. Save it somewhere safe (a password manager, or printed at home), then type its last 4 letters to confirm.</li></ol><p>Your password (or unlock password) and recovery key are the only ways into your data. Nobody, including the person who runs the app, can reset them for you.</p>`,
  ],
  [
    'Your privacy: who can see your budget',
    `<p>Your budget is encrypted on your own phone or computer before it's saved anywhere. The server only stores scrambled data. Nobody else can read it: not the person who runs the app, not the hosting companies.</p><p><b>Signing in with Google</b> only tells the app your name and email address. It does <b>not</b> give the app access to your Gmail or anything else in your Google account.</p><p><b>Bank alerts</b> are read by a script in <i>your own</i> Google account, which locks each one before it leaves Google. Only your app can open them.</p>`,
  ],
  [
    'Install on your phone or computer',
    `<p>${INSTALL_STEPS.ios}</p><p>${INSTALL_STEPS.android}</p><p>${INSTALL_STEPS['desktop-chrome']}</p><p>${INSTALL_STEPS['mac-safari']}</p><p>${INSTALL_STEPS.firefox}</p><p>If the icon looks old after an update, sign out first (the app warns you if anything isn't saved online yet), then remove it from the home screen and add it again. You'll need your password to sign back in.</p>`,
  ],
  [
    'Face ID, locking, and other devices',
    `<p>After you unlock, the app offers Face ID or fingerprint. You can also turn it on in Settings → Security → Face ID, password, recovery key. It's set up per device.</p><p>The app locks itself after the time you pick in Settings → Security, and a few minutes after you switch away. Unlock with Face ID or your password.</p><p><b>New phone or computer:</b> open the app, sign in the same way, and enter your password. Everything syncs.</p>`,
  ],
  [
    'Bank alerts from Gmail: setup',
    `<p>Do this once, <b>on a computer</b> (it's much easier than on a phone).</p><ol><li><b>Turn on email alerts</b> in your bank's app or website for every purchase (for example “transactions over $0”), deposits and e-Transfers, sent to your Gmail.</li><li>In the budget app: Settings → <b>Bank alerts from Gmail</b> → Set up. Pick your banks. Bank not listed? Type the email address its alerts come from. Tap <b>Make my script</b>.</li><li>Open <b>script.google.com</b>, signed in to that same Gmail. A new project opens.</li><li>Click the gear (Project Settings) on the left and tick <b>Show "appsscript.json" manifest file in editor</b>.</li><li>Back in the editor (&lt;&gt; icon), open <b>appsscript.json</b>, select everything, and paste the <b>settings file</b> from the app (Copy settings file).</li><li>Open <b>Code.gs</b>, select everything, and paste <b>your script</b> (Copy my script).</li><li>Press Save. In the menu next to Run pick <b>setup</b>, then press <b>Run</b>.</li><li>Google asks for permission. Because it's your own script, Google says it hasn't checked it: choose <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. It can only <i>read</i> mail, and only looks at your bank's emails.</li><li>Done. New alerts show up within about 5 minutes. Settings shows the status.</li></ol><p>Card payments are filed as Transfers, so they're not counted twice. When you later import a statement, purchases that came from alerts are skipped.</p>`,
  ],
  [
    "Bank alerts: when something's off",
    `<ul><li><b>Check Settings → Bank alerts first.</b> It says when your Gmail script last checked Gmail, and the last error if it hit one.</li><li><b>“Hasn't checked in” or “last checked” hours ago:</b> the script stopped running. In script.google.com open your project → Triggers (the clock icon). If there's no checkAlerts trigger, pick <b>setup</b> at the top and press Run, then allow access if Google asks.</li><li><b>Nothing shows up:</b> make a small purchase and wait 5 to 10 minutes, then Settings → Check for new alerts now. In script.google.com, open Executions (the list icon) to see if the script ran or failed.</li><li><b>“Gmail is not defined” or “Gmail API has not been used”:</b> make sure appsscript.json has the settings file from the app (step 5) and Code.gs says “script version 3” at the top. Or click <b>+</b> next to Services, pick Gmail API, press Add. You never need the Google Cloud Console.</li><li><b>“Not available yet” in Settings:</b> the app's server hasn't been updated for alerts. Tell the person who runs the app.</li><li><b>Wrong amount, wrong way round, or wrong account:</b> tap the transaction and fix it. Flip Money in / Money out at the top.</li><li><b>“Emails we couldn't read” in Settings:</b> bank emails with an amount the app couldn't understand. Add each as a transaction, or tap “Copy to report it” and send it to the person who runs the app (remove card or account numbers first) so it learns your bank's wording.</li><li><b>Changed banks:</b> Settings → Set up again, then paste both new files into the same Google script and run setup again. Your key stays the same, so nothing else changes.</li><li><b>Stop it:</b> Settings → Turn off. Then delete the project in script.google.com.</li></ul>`,
  ],
  [
    'Other ways to get transactions in',
    `<ul><li><b>Type one in:</b> Menu → Add a transaction, or the Add button on the Activity tab.</li><li><b>Import a bank statement:</b> download a CSV file from your bank's website, then Settings → Your data → Import a bank statement. Pick the account, check the preview, and import. Rows you already have are skipped.</li><li><b>Import a Google Sheet</b> (if you used the old Budget sheet): in Google Sheets choose File → Download → Microsoft Excel (.xlsx), then Settings → Your data → Import from Google Sheet. This <b>replaces</b> what's in the app.</li></ul>`,
  ],
  [
    'Money in or money out',
    `<p>When you add or edit a transaction, pick <b>Money out</b> or <b>Money in</b> at the top.</p><ul><li>Money in on a spending category (like Groceries) is a refund. It takes the amount off that category.</li><li>Money in with an income category (like Paycheque) counts as income.</li><li>For a goal, Money in means you took money out of that goal.</li></ul>`,
  ],
  [
    'Categories and auto-filing',
    `<p>Tap a transaction to give it a category. If it came from a bank, tick “Always file … as …” and future ones from that store are filed for you.</p><p>Rename, merge, regroup or remove categories in Settings → Budget → Categories &amp; rules. Renaming updates every transaction that used the old name. Auto-file rules are listed there too.</p><p>Paying off a credit card is a <b>Transfer</b>, not spending, so it isn't counted twice.</p>`,
  ],
  [
    'Your own categories and groups',
    `<p>Every budget is different, so nothing is fixed. Go to Budget → Categories &amp; rules (or Settings → Categories, groups &amp; rules).</p><ul><li><b>Add, rename or remove</b> any category, and set its usual monthly budget. A category you've already used says <b>Stop using</b>: it leaves your budget from this month on, but your old transactions and past months keep it. It's listed under “No longer used”, where <b>Use again</b> brings it back.</li><li><b>Undo:</b> most changes show an Undo button for a few seconds. Tap it again to go further back, or use Menu → Undo.</li><li><b>Groups</b> (like Essentials or Debt) hold categories. Rename a group, start a new one from any category's group menu, or Remove a group to move its categories somewhere else.</li><li><b>Keep on the side:</b> for money you want to track but not count as spending, like tuition paid from loans. It gets its own summary on the Budget tab and stays out of your totals. Tap <b>Count in spending</b> to undo it.</li><li><b>Fixed bill:</b> tap it on things that cost about the same every month (rent, insurance, phone, loan payments). The app counts fixed bills in full when it guesses where your month will land, and only suggests cuts in the flexible ones.</li></ul><p>New accounts start with a short setup that walks through all of this. Help → Replay the tour shows the tour again.</p>`,
  ],
  [
    'Debt',
    `<p>Menu → <b>Debt</b> shows everything you owe, what's due this month and when you'll be debt-free.</p><ul><li><b>Add a debt</b> with its balance, interest rate, minimum payment and due day.</li><li><b>Payments are filed under</b> a budget category. If you already budget for it (for example Amex inside Debt Management), pick that category so it's only counted once. Otherwise let the app make one in a Debt group.</li><li>The payment plan is the larger of the minimum and that category's budget. Raise the budget to see the payoff date move closer.</li><li>Balances are estimates: the balance you entered, plus interest, minus payments since. Edit the debt and type the balance from your statement now and then to keep it exact.</li></ul>`,
  ],
  [
    'Projects and receipts',
    `<p>Menu → <b>Projects</b> is for one thing with its own money, like an album, a trip or a renovation. It stays out of your monthly budget.</p><ul><li><b>Plan it:</b> enter the money it has, then add budget lines under categories you choose. Tick Buffer for money kept aside.</li><li><b>Add a receipt:</b> take a photo or pick a picture or PDF. Your device reads the amount, date and shop, and you check them before saving. The receipt is never sent anywhere to be read, and it's encrypted like everything else.</li><li><b>Missing a receipt</b> under Spending shows which purchases still need one.</li><li><b>Changes</b> lists every change to the budget, with the amount before and after.</li><li><b>Download everything</b> makes one ZIP file with spreadsheets and all receipts, in a folder for each category and budget line. It is not encrypted.</li><li>There's room online for about 100 MB of receipts, which is several hundred photos.</li></ul>`,
  ],
  [
    'Budgets and goals',
    `<p>The Budget tab shows each category's budget for the month. Change a number and it's saved for that month and the ones after.</p><p><b>Need to earn</b> is your budget for the month (debt payments are already inside it). <b>Stretch goal</b> adds your savings targets on top. Savings only get money when there's extra.</p><p>Goals have a target and a monthly plan. Put money in or take it out from the Goals tab.</p>`,
  ],
  [
    'Moving around',
    `<ul><li><b>Change month:</b> tap ‹ or › next to the month at the top, or tap the month name and pick one.</li><li><b>Go back:</b> swipe right from the left edge of the screen.</li><li><b>One category:</b> tap it on Overview to see that month's transactions in it.</li><li><b>Search:</b> Menu → Search finds any transaction by store, note, or amount.</li><li><b>Deleted something?</b> Menu → Trash brings it back.</li></ul>`,
  ],
  [
    'Reports and downloads',
    `<p>The <b>Monthly report</b> (Menu, or the bottom of Overview) reviews a month: budget vs actual, trends, fixed vs flexible, subscriptions, biggest purchases, habits, goals, wins, and a plan for next month. Download it, or open it and use Print to save a PDF.</p><p>Settings → Your data: download all transactions or one month's as a spreadsheet (CSV), or a full backup.</p><p>Downloads are <b>not encrypted</b>. Keep them somewhere private.</p>`,
  ],
  [
    'Settings and themes',
    `<ul><li><b>Appearance:</b> light, dark or automatic, and six colour themes.</li><li><b>Accounts:</b> add, rename (updates past transactions) or remove.</li><li><b>Money &amp; dates:</b> currency, date and number format, and which account new transactions use.</li><li><b>Budget:</b> the month budgets start, plus categories and rules.</li><li><b>Security:</b> auto-lock time, Face ID, change password, new recovery key, sign out.</li></ul><p>Settings are encrypted and follow you to your other devices.</p>`,
  ],
  [
    'Something else looks wrong',
    `<ul><li><b>A transaction is on the wrong day or the wrong way round:</b> tap it to change the date or flip Money in / Money out.</li><li><b>Numbers look off after an import:</b> check “Needs your attention” on Overview, and the Data notes at the end of the Monthly report.</li><li><b>Forgot your password:</b> on the sign-in screen tap Forgot password. You'll need your recovery key.</li><li><b>Lost both password and recovery key:</b> the data can't be recovered by anyone. That's the price of nobody else being able to read it.</li><li><b>The app looks out of date:</b> close it fully and open it again.</li></ul>`,
  ],
];
export function renderHelp() {
  return `<div class="pagehead"><div><h2>Help</h2><p class="sub">How the app works, step by step.</p></div><div class="row2"><button class="btn" data-a="news">What's new</button><button class="btn" data-a="tour">Replay the tour</button></div></div><div class="help">${HELP.map(([t, b], i) => `<details class="card helpq" ${i === 0 ? 'open' : ''}><summary>${esc(t)}</summary><div class="helpa">${b}</div></details>`).join('')}</div>`;
}
