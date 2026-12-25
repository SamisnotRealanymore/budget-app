// Reading the text of a receipt, and packing a project into one file.
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportProject } from '../src/receipts/export.js';
import { parseReceipt } from '../src/receipts/parse.js';

const TODAY = '2026-12-25';
const read = (text) => parseReceipt(text, TODAY);

describe('parseReceipt', () => {
  it('reads a grocery receipt', () => {
    const text = `GREEN BASKET #204
      123 Main Street
      Tel 403-555-0142
      2026-12-19 14:32
      Bread          4.50
      Coffee        12.99
      SUBTOTAL      17.49
      GST 5%         0.87
      TOTAL        $18.36
      CASH          20.00
      CHANGE         1.64`;
    expect(read(text)).toEqual({ total: 18.36, date: '2026-12-19', shop: 'Green Basket' });
  });
  it.each([
    ['Total\n$1,234.50\nThank you', 1234.5],
    ['Order Total: CA$33.45', 33.45],
    ['T0TAL 33,45', 33.45],
    ['Subtotal 20.00\nTotal 21 .00', 21],
    ['TOTAL ITEMS 3\nTOTAL SAVINGS 5.00\nAMOUNT DUE 40.10', 40.1],
    ['Total 50.00\nTip 8.00\nTotal charged 58.00', 58],
    ['VISA 12.25\nAPPROVED', 12.25],
    ['Lamp 30.00\nBulb 4.25', 30],
    ['Total 13.00%', 0],
    ['Hello', 0],
    ['', 0],
  ])('finds the total in %j', (text, total) => expect(read(text).total).toBe(total));
  it.each([
    ['Dec 21, 2026', '2026-12-21'],
    ['21 December 2026', '2026-12-21'],
    ['12/21/2026', '2026-12-21'],
    ['21/12/26', '2026-12-21'],
    ['26/12/21', '2026-12-21'],
    // the 3rd of April or the 4th of March: the later one that has already happened
    ['03/04/2026', '2026-04-03'],
    ['2027-01-04', ''],
    ['1998-01-04', ''],
    ['02/31/2026', ''],
  ])('reads the date %j', (text, date) => expect(read(text).date).toBe(date));
});

describe('exportProject', () => {
  const spend = (more) => ({
    id: 's',
    line: 'a',
    date: '2026-12-21',
    desc: 'Food',
    amount: 33.45,
    notes: '',
    receipts: [],
    ...more,
  });
  const receipt = (id, type = 'image/jpeg') => ({ id, name: id, type, size: 1 });
  const project = {
    name: 'Album: "one"',
    total: 500,
    lines: [
      {
        id: 'a',
        cat: 'Other/Costs',
        name: 'Meals',
        planned: 100,
        approved: 90,
        quote: true,
        buffer: false,
        notes: '=1+1',
      },
    ],
    spends: [
      spend({ receipts: [receipt('r1'), receipt('r2'), receipt('r3', 'application/pdf'), receipt('lost')] }),
      spend({ line: '', desc: '../x', amount: 10 }),
    ],
    log: [{ at: '2026-12-21T08:53', action: 'Edit', what: 'Meals', before: 90, after: 100 }],
  };
  it('has the spreadsheets, and each receipt in a folder for its line', async () => {
    const out = await exportProject(project, async (id) => (id === 'lost' ? null : new Uint8Array([1, 2])));
    expect(out).toMatchObject({ name: 'Album one', receipts: 3, missing: 1 });
    const files = unzipSync(out.bytes);
    expect(Object.keys(files).sort()).toEqual([
      'Budget.csv',
      'Changes.csv',
      'Receipts/Other Costs/Meals/2026-12-21 Food 33.45 (2).jpg',
      'Receipts/Other Costs/Meals/2026-12-21 Food 33.45.jpg',
      'Receipts/Other Costs/Meals/2026-12-21 Food 33.45.pdf',
      'Spending.csv',
    ]);
    const budget = strFromU8(files['Budget.csv']);
    expect(budget).toContain("Other/Costs,Meals,90,100,33.45,66.55,Yes,,'=1+1");
    expect(budget).toContain('Money for the project,,,500,43.45,456.55');
    expect(strFromU8(files['Spending.csv'])).toContain('(not saved online yet)');
    expect(strFromU8(files['Changes.csv'])).toContain('2026-12-21 08:53,Edit,Meals,90,100');
  });
});
