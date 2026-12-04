"""Read-only verification of the browser-downloaded M07 against the supplied template."""
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from decimal import Decimal
import json

ROOT = Path(__file__).resolve().parent
NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}

def read_xlsx(path):
    with ZipFile(path) as z:
        assert z.testzip() is None, 'Invalid ZIP/CRC'
        shared = []
        if 'xl/sharedStrings.xml' in z.namelist():
            shared = [''.join(si.itertext()) for si in ET.fromstring(z.read('xl/sharedStrings.xml'))]
        sheet = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
        result = {}
        for c in sheet.findall('.//s:sheetData/s:row/s:c', NS):
            t = c.get('t')
            v = c.find('s:v', NS)
            if t == 'inlineStr':
                value = ''.join(c.find('s:is', NS).itertext())
            elif t == 's':
                value = shared[int(v.text)] if v is not None else ''
            else:
                value = v.text if v is not None else ''
            result[c.get('r')] = {'value': value, 'type': t or 'n', 'style': c.get('s', '0')}
        styles = ET.fromstring(z.read('xl/styles.xml'))
        formats = {f.get('numFmtId'): f.get('formatCode') for f in styles.findall('s:numFmts/s:numFmt', NS)}
        cell_formats = [formats.get(x.get('numFmtId'), x.get('numFmtId')) for x in styles.find('s:cellXfs', NS)]
        return result, cell_formats

actual, formats = read_xlsx(ROOT / 'M07-four-approved-cases.xlsx')
template, _ = read_xlsx(ROOT.parent.parent / 'docs' / 'M07.xlsx')
checks = []
def verify(name, condition, detail=None):
    checks.append({'test': name, 'result': 'PASS' if condition else 'FAIL', 'details': detail})

def headers(cells):
    return {ref: cell['value'] for ref, cell in cells.items() if int(''.join(filter(str.isdigit, ref))) <= 3 and cell['value']}

verify('M07 three header rows match supplied template exactly', headers(actual) == headers(template),
       {'downloadHeaderCells': len(headers(actual)), 'templateHeaderCells': len(headers(template))})
rows = sorted({int(''.join(filter(str.isdigit, r))) for r in actual if int(''.join(filter(str.isdigit, r))) > 3})
verify('M07 contains exactly four data rows', rows == [4, 5, 6, 7], rows)
expected = {
    'FGA0104-004-A01': ('40110020', '130.91'),
    'MSP0101-001-A01': ('40110020', '50.62'),
    'FGA0103-003-A01': ('40110034', '141.56'),
    'MSP0102-002-A01': ('40110046', '34.59'),
}
extracted = []
for r in rows:
    get = lambda col: actual.get(f'{col}{r}', {}).get('value', '')
    material, vendor = get('C'), get('B')
    price = Decimal(get('BI'))
    date = (datetime(1899, 12, 30) + timedelta(days=int(get('CF')))).date().isoformat()
    entry = {'row': r, 'mode': get('A'), 'vendor': vendor, 'material': material,
             'orderPrice': str(price), 'priceUnit': get('BK'), 'validFrom': date,
             'dateFormat': formats[int(actual[f'CF{r}']['style'])]}
    extracted.append(entry)
    verify(f'Row {r}: correct vendor / RTP material / approved price ×100',
           material in expected and vendor == expected[material][0] and price == Decimal(expected[material][1]) * 100, entry)
    verify(f'Row {r}: numeric price and effective date, text identifiers, SAP settings',
           actual[f'BI{r}']['type'] == 'n' and actual[f'CF{r}']['type'] == 'n'
           and actual[f'B{r}']['type'] == 'inlineStr' and actual[f'C{r}']['type'] == 'inlineStr'
           and date == '2027-01-01' and get('BK') == '100' and get('BJ') == 'THB'
           and get('D') == 'K400' and get('E') == 'P400' and get('AP') == '4AA'
           and get('Z') == 'PC' and get('BD') == 'V7' and get('A') == '2', entry)
verify('Only the four intended material codes are exported', {x['material'] for x in extracted} == set(expected))
result = {'checks': checks, 'rows': extracted, 'source': 'Browser-downloaded file; independent ZIP/XML read only. No spreadsheet re-export.'}
(ROOT / 'm07-validation.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(result, ensure_ascii=True, indent=2))
raise SystemExit(1 if any(x['result'] != 'PASS' for x in checks) else 0)
