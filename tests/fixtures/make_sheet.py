# Makes tests/fixtures/budget-sheet.xlsx: a small copy of the Budget_System
# Google Sheet's layout (fake data), for the import tests. Run: python3 make_sheet.py
import datetime as dt, os
from openpyxl import Workbook
from openpyxl.workbook.defined_name import DefinedName

wb = Workbook()
setup = wb.active; setup.title = 'Setup'
setup['A1'] = 'Setup'
exp = [('Rent', 1200, 'Essentials'), ('Groceries', 400, 'Essentials'), ('', '', ''), ('Eating out', 150, 'Lifestyle'), ('Tuition', 0, 'School')]
for i, (n, b, g) in enumerate(exp):
    setup.cell(5 + i, 2, n or None); setup.cell(5 + i, 3, b if b != '' else None); setup.cell(5 + i, 4, g or None)
for i, n in enumerate(['Paycheque', 'Side gigs', '']): setup.cell(5 + i, 7, n or None)
for i, n in enumerate(['Emergency fund', 'Trip & fun']): setup.cell(5 + i, 9, n)
for i, n in enumerate(['Chequing', 'Amex', 'Savings']): setup.cell(5 + i, 11, n)
setup['N5'] = dt.date(2026, 1, 1)
for name, ref in [('ExpCats', "Setup!$B$5:$B$9"), ('IncCats', "Setup!$G$5:$G$7"), ('SavGoals', "Setup!$I$5:$I$6"), ('Accts', "Setup!$K$5:$K$7"), ('BudgetStart', "Setup!$N$5")]:
    wb.defined_names[name] = DefinedName(name, attr_text=ref)

bud = wb.create_sheet('Budget')
for k in range(12):
    bud.cell(5, 4 + k, dt.date(2026, 1 + k, 1))
    bud.cell(6, 4 + k, 1200)            # Rent
    bud.cell(7, 4 + k, 400 if k else 380)
    bud.cell(9, 4 + k, 150)
hist = wb.create_sheet('Budget History')
hist.append(['Month', 'Category', 'Budget'])
hist.append([dt.date(2025, 11, 1), 'Groceries', 350]); hist.append(['2025-12', 'Groceries', 360]); hist.append(['2025-12', 'Tuition', 2000])

tx = wb.create_sheet('Transactions')
tx.append(['Date', 'Category', 'Description', 'Amount', 'Account', 'Notes', 'Source', 'Bank description'])
tx.append([dt.date(2025, 12, 3), 'Groceries', 'Loblaws', 52.3, 'Chequing', '', 'Import', 'LOBLAWS #1234'])
tx.append([dt.date(2026, 1, 1), 'Paycheque', 'Pay <day> & "bonus"', 2500, 'Chequing', 'Money in', 'Alert ✓', 'PAYROLL'])
tx.append([dt.date(2026, 1, 2), 'Eating out', 'Tims', -4.5, 'Amex', 'Refund', 'Manual', ''])
tx.append([dt.date(2026, 1, 5), '', 'Mystery', 18, '', '', 'Alert', ''])
tx.append([dt.date(2026, 1, 6), 'Transfer', 'Card payment', 300, 'Chequing', 'Card payment', 'Import', 'PAYMENT - THANK YOU'])
tx.append([dt.date(2026, 1, 7), 'Trip & fun', 'Saved for trip', 100, 'Savings', '', 'Manual', ''])
tx.append(['not a date', 'Groceries', 'Broken row', 1, '', '', '', ''])
for r in range(2, 9): tx.cell(r, 1).number_format = 'yyyy-mm-dd'

rules = wb.create_sheet('Rules')
rules['B1'] = 'Rules'
rules.append([]); rules.append([]); rules.append([])
rules['B5'] = 'Keyword'; rules['C5'] = 'Category'; rules['D5'] = 'Rename to'
rules['B6'] = 'loblaws'; rules['C6'] = 'Groceries'; rules['D6'] = 'Loblaws'
rules['B7'] = 'TIM HORTONS'; rules['C7'] = 'Eating out'
rules['B9'] = 'UBER EATS'; rules['C9'] = 'Eating out'

goals = wb.create_sheet('Goals')
goals.append(['Goal', 'Target', 'Monthly plan', 'Target month', 'Saved before tracking'])
goals.append(['Emergency fund', 3000, 100, '', 500])
goals.append(['Trip & fun', 1200, 150, dt.date(2026, 8, 1), 0])

trash = wb.create_sheet('Trash')
trash.append(['Trash ID', 'Deleted at', 'Date', 'Category', 'Description', 'Amount', 'Account', 'Notes', 'Source', 'Bank description'])
trash.append(['tabc123', dt.datetime(2026, 1, 8, 14, 30), dt.date(2026, 1, 4), 'Groceries', 'Oops', 9.99, 'Chequing', '', 'Manual', ''])

wb.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'budget-sheet.xlsx'))
print('ok')
