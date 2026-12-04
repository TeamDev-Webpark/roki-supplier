from pathlib import Path
import json
import html
from zipfile import ZipFile
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

root = Path(__file__).resolve().parent
browser = json.loads((root / 'browser-checks.json').read_text(encoding='utf-8'))
file_check = json.loads((root / 'm07-validation.json').read_text(encoding='utf-8'))
checks = browser['checks'] + file_check['checks']
counts = {state: sum(c['result'] == state for c in checks) for state in ['PASS', 'FAIL']}

ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with ZipFile(root / 'M07-duplicate-risk-evidence.xlsx') as z:
    cells = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    values = {}
    for c in cells.findall('.//s:sheetData/s:row/s:c', ns):
        ref = c.get('r')
        v = c.find('s:v', ns)
        values[ref] = ''.join(c.find('s:is', ns).itertext()) if c.get('t') == 'inlineStr' else (v.text if v is not None else '')
    duplicates = [{col: values.get(f'{col}{r}', '') for col in ['A', 'B', 'C', 'BI', 'CF']} for r in [4, 5]]
assert duplicates[0]['B'] == duplicates[1]['B'] == '40110020'
assert duplicates[0]['C'] == duplicates[1]['C'] == 'S001571-004-01'
(root / 'duplicate-file-validation.json').write_text(json.dumps(duplicates, indent=2), encoding='utf-8')

e = html.escape
evidence = [
    ('01-injection-cycle-time.jpg', 'EX1 Cycle Time คำนวณ 25.00 บาท'),
    ('02-empty-process-blocked.jpg', 'ระบบกัน Process แถวว่าง'),
    ('06-rubber-direct-process.jpg', 'EX2 กรอกราคา Process ตรงและเว้น Cycle Time/Cavity'),
    ('07-assembly-loss-management.jpg', 'EX3 Loss 2% แยก Management 3%'),
    ('08-special-transport-comparison-red.jpg', 'EX4 เปรียบเทียบค่าที่แก้เป็นสีแดง'),
    ('EX4-ASSY-DUCT-approved-form.jpg', 'EX4 แบบฟอร์มพร้อมอนุมัติครบ 5 ขั้น'),
    ('11-m07-selected-four.jpg', 'เลือกส่งออก 4 เคสหลัก'),
    ('13-m07-duplicate-warning.jpg', 'M07 เตือนรหัสซ้ำแต่ยังส่งออกได้'),
    ('14-rfq-newpart-excluded.jpg', 'New Part ยังไม่รวมในรายการส่งออก SAP'),
]
case_rows = ''.join(f'<tr><td>{e(c["code"])}</td><td>{e(c["quote"])}</td><td class="num">{c["expectedPrice"]:,.2f}</td><td>Approved · Rev. 2</td><td><a href="{c["code"]}-approved-form.jpg">ดูแบบฟอร์ม</a></td></tr>' for c in browser['cases'])
m07_rows = ''.join(f'<tr><td>{r["row"]}</td><td>{r["vendor"]}</td><td>{r["material"]}</td><td class="num">{float(r["orderPrice"]):,.2f}</td><td>100</td><td>{r["validFrom"]}</td></tr>' for r in file_check['rows'])
check_rows = ''.join(f'<tr><td>{i}</td><td class="{c["result"].lower()}">{c["result"]}</td><td>{e(c["test"])}</td></tr>' for i, c in enumerate(checks, 1))
gallery = ''.join(f'<details><summary>{e(label)}</summary><a href="{filename}" target="_blank"><img loading="lazy" src="{filename}" alt="{e(label)}"></a></details>' for filename, label in evidence)

report = f'''<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ผล Browser UAT ตามรีไควเมนต์ 4 ตัวอย่างและ M07</title>
<style>
body{{font:15px/1.65 Tahoma,Arial,sans-serif;color:#17324d;background:#f3f6fa;margin:0}}main{{max-width:1120px;margin:auto;padding:36px 24px 70px}}h1{{font-size:28px;line-height:1.4}}h2{{font-size:20px;margin:30px 0 12px}}p{{margin:8px 0 16px}}section{{background:white;border:1px solid #dce4ee;border-radius:12px;padding:20px;margin:16px 0}}.muted{{color:#60748b}}.pass{{color:#087752;font-weight:bold}}.fail{{color:#b3261e;font-weight:bold}}.note{{background:#fff8e8;border-left:4px solid #d79219;padding:16px}}table{{width:100%;border-collapse:collapse;font-size:14px}}th{{text-align:left;background:#f0f5fa}}td,th{{padding:10px 12px;border-bottom:1px solid #e3e9f0}}.num{{text-align:right;font-variant-numeric:tabular-nums}}.scroll{{overflow:auto}}a{{color:#075db4}}details{{margin:12px 0;border:1px solid #e0e6ef;border-radius:8px;padding:12px}}summary{{cursor:pointer;font-weight:bold}}img{{display:block;max-width:100%;height:auto;margin-top:16px}}code{{background:#edf2f7;padding:2px 5px}}li{{margin-bottom:7px}}
</style><main>
<p class="muted">Browser UAT · 4 ธันวาคม 2026 · สภาพแวดล้อมเดโมในเครื่อง</p>
<h1>4 ตัวอย่างทำงานได้ครบในเดโม<br>การนำเข้า SAP จริงยังต้องตรวจรับเพิ่ม</h1>
<p>ควบคุมเบราว์เซอร์จริง กรอกข้อมูล คลิกส่งกลับแก้ไข สลับบัญชีตามบทบาท อนุมัติ และดาวน์โหลด M07 ผ่านหน้าจอ ไม่ฉีดข้อมูลหรือเรียกฟังก์ชันภายในเพื่อข้ามขั้นตอน</p>
<p><strong>ผลเช็กย่อย: ผ่าน {counts['PASS']} ข้อ · พบช่องว่าง {counts['FAIL']} ข้อ</strong> (Browser {len(browser['checks'])} ข้อ และตรวจไฟล์อิสระ {len(file_check['checks'])} ข้อ)</p>
<section><h2>เทียบกับรีไควเมนต์ในภาพ</h2><div class="scroll"><table><tr><th>สิ่งที่ต้องแสดง</th><th>ผล</th><th>หลักฐานจากการใช้งานจริง</th></tr>
<tr><td>1. Single Part งานฉีด · Cycle Time</td><td class="pass">ผ่าน</td><td>100 วินาที × 0.5 บาท/วินาที ÷ 2 Cavity = 25.00 บาท เปลี่ยนเป็น 4 Cavity ได้ 12.50 บาท</td></tr>
<tr><td>2. Single Part งานยาง · Process ตรง</td><td class="pass">ผ่าน</td><td>12.50 + 1.20 = 13.70 บาท เว้น Cavity, Time, Charge ว่างได้ บันทึก เปิดใหม่ และส่งอนุมัติสำเร็จ</td></tr>
<tr><td>3. ASSY ชุดใหญ่ · Management แยก Loss</td><td class="pass">ผ่าน</td><td>ฐาน 100 + Loss 2% + Management 3% = 105.00 เปลี่ยนเฉพาะ Management เป็น 4% ได้ 106.00 และ Loss ยัง 2%</td></tr>
<tr><td>4. ASSY ราคาผันผวน · Special Transport / สีแดง</td><td class="pass">ผ่าน</td><td>(2,800÷100 + 400÷100) × 1.07 = 34.24 บาท รายการพิเศษเพิ่ม/ลบได้ ค่าเดิมเทียบค่าใหม่และสีแดงปรากฏทั้งหน้าตรวจและแบบฟอร์ม</td></tr>
<tr><td>5. สร้าง M07 ลดการคีย์ซ้ำใน SAP</td><td>ผ่านการสร้างไฟล์ / ยังไม่ครบการตรวจรับ SAP</td><td>ดาวน์โหลด .xlsx จริง หัวตาราง 169 เซลล์ใน 3 แถวตรงกับ docs/M07.xlsx ราคา ×100 รหัส Vendor/Material และวันที่ถูกต้อง แต่พบว่าส่งออกคู่รหัสซ้ำได้ และยังไม่ได้อัปโหลดเข้า SAP จริง</td></tr>
</table></div></section>
<section><h2>เส้นทางอนุมัติครบ 5 ขั้น</h2><p>ส่งกลับจาก WEBPARK Check ไป Supplier Issue แล้วแก้ต้นทุนใหม่ทั้ง 4 ใบ ผ่าน Supplier Issue → Supplier Approve → WEBPARK Issue → WEBPARK Check → WEBPARK Approve จนเป็น Approved</p>
<div class="scroll"><table><tr><th>ตัวอย่าง</th><th>ใบเสนอราคา</th><th class="num">ราคาทดสอบสุดท้าย (บาท/ชิ้น)</th><th>สถานะ</th><th>หลักฐาน</th></tr>{case_rows}</table></div>
<p class="muted">ราคาด้านบนเป็นผลหลังปรับค่าทดสอบในเดโม ไม่ใช่ราคาตั้งต้นหรือราคาซื้อที่เสนอให้ใช้จริง วันที่เริ่มใช้ทั้ง 4 ใบคือ 1 มกราคม 2027</p>
<p>ทดสอบกรณีผิดพลาดเพิ่มเติม: เหตุผลส่งกลับว่าง, แถว Process/Transport ไม่มีต้นทุน, กำไรเกิน 15%, เลือก Other โดยไม่กรอกรายละเอียด, ไม่ติ๊กยืนยันอนุมัติ, ผู้ตรวจพยายามทำขั้น Issue และการแก้ต้นทุนหลังออกใบ</p></section>
<section><h2>ผลตรวจไฟล์ M07 ที่เบราว์เซอร์ดาวน์โหลด</h2><p>อ่าน ZIP/XML ของไฟล์ที่ดาวน์โหลดโดยตรงและเทียบเทมเพลต ไม่สร้างไฟล์ใหม่ทับหลักฐาน ราคาและวันที่เก็บเป็นตัวเลข รหัสผู้ขาย/วัสดุเก็บเป็นข้อความ วันที่แสดงรูปแบบ <code>ddmmyyyy</code></p>
<div class="scroll"><table><tr><th>แถว Excel</th><th>Vendor</th><th>Material (RTP)</th><th class="num">Order price (บาท)</th><th>Price unit</th><th>Valid from</th></tr>{m07_rows}</table></div>
<p><a href="M07-four-approved-cases.xlsx">ดาวน์โหลด M07 ของ 4 เคสหลัก</a> · <a href="m07-validation.json">ผลตรวจไฟล์ละเอียด</a></p>
<p>ทดสอบประวัติส่งออกและตัวกรอง “ยังไม่ส่งออก” แล้ว รายการที่ส่งออกหายจากตัวกรองและมี timestamp ครบ ทดสอบว่างไม่เลือกแถวแล้วปุ่มดาวน์โหลดปิด ผู้ใช้ Approve ไม่มีปุ่มส่งออก และตรวจว่าชิ้นส่วน RFQ 6 รายการ / New Part 4 รายการไม่อยู่ในรายการ M07</p></section>
<section><h2>จุดที่ยังต้องปรับและตรวจรับ</h2><div class="note"><strong>M07-DUP-01 · P2 · เปิดอยู่: คู่ Vendor + Material ซ้ำยังส่งออกได้</strong>
<p>เลือก Q-2026-0011 และ Q-DIRECT-BASE-1 ซึ่งใช้ Vendor 40110020 / Material S001571-004-01 เหมือนกัน ระบบขึ้นคำเตือน แต่ปุ่ม Create M07 file (2) ยังกดได้ ดาวน์โหลดสำเร็จทั้ง 2 แถว ตรวจไฟล์แล้วยืนยันว่าคู่รหัสซ้ำจริง</p>
<p>ควรตรวจความเป็นเอกลักษณ์ตามคีย์ที่ SAP ใช้จริง และบังคับแก้หรือเลือกรายการที่ถูกต้องก่อนสร้างไฟล์ เพื่อลดความเสี่ยงข้อมูลชนกันหรือเขียนทับ ข้อจำกัดของ importer ต้องยืนยันกับทีม SAP</p>
<a href="13-m07-duplicate-warning.jpg">ภาพขณะเลือกคู่รหัสซ้ำ</a> · <a href="M07-duplicate-risk-evidence.xlsx">ไฟล์หลักฐานกรณีซ้ำ (ห้ามใช้เป็นไฟล์นำเข้าจริง)</a></div>
<ul><li>ยังไม่มีการนำไฟล์เข้า SAP QA และตรวจผล Master Price/ข้อความตอบรับ จึงยังสรุปว่า “เข้า SAP ได้เลย” ครบวงจรไม่ได้</li><li>ยังไม่มีการจับเวลาเทียบงานเดิม หรือข้อมูลอัตราผิดพลาดจริง จึงยืนยัน “Human Error เป็นศูนย์” หรือจำนวนเวลาที่ประหยัดไม่ได้</li><li>ทดสอบบน local demo ที่เก็บข้อมูลในเบราว์เซอร์ การลงนามและแจ้งเตือนเป็นการจำลอง ผลนี้ไม่ยืนยัน authentication/สิทธิ์ฝั่ง server หรืออีเมลจริง</li><li>ตรวจตามขอบเขตภาพแนบล่าสุด ไม่ใช่การรับรองทุกข้อใน PDF หรือทุกหน้าของโปรเจกต์</li></ul>
<p class="muted">รอบนี้ตรวจและบันทึกหลักฐาน ไม่แก้โค้ดแอป พบความเสี่ยง M07 แยกไว้เพื่อแก้และทดสอบซ้ำ</p></section>
<section><h2>ภาพหลักฐาน</h2>{gallery}</section>
<section><h2>รายการเช็กทั้งหมด</h2><p><a href="browser-checks.json">ผล Browser JSON</a> · <a href="m07-validation.json">ผล M07 JSON</a></p><div class="scroll"><table><tr><th>#</th><th>ผล</th><th>สิ่งที่ตรวจ</th></tr>{check_rows}</table></div></section>
</main></html>'''
(root / 'report.html').write_text(report, encoding='utf-8')
class LinkCheck(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ('href', 'src'):
                assert (root / value).is_file(), f'Missing report artifact: {value}'
LinkCheck().feed(report)
print(json.dumps({'browserChecks': len(browser['checks']), 'fileChecks': len(file_check['checks']), 'results': counts, 'duplicateRowsConfirmed': duplicates, 'report': str(root / 'report.html')}, indent=2))
