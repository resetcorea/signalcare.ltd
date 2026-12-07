from calendar import isleap
from datetime import date
from decimal import Decimal, InvalidOperation
from http.server import BaseHTTPRequestHandler
from io import BytesIO
from urllib.parse import parse_qs, urlsplit

from openpyxl import Workbook
from reportlab.pdfgen.canvas import Canvas


def report(query):
    q = parse_qs(query)
    mw, year, units = Decimal(q["mw"][0]), int(q["year"][0]), int(q["units"][0])
    fmt = q["format"][0]
    ko = q.get("lang", ["en"])[0] == "ko"
    currency = q.get("currency", ["USD"])[0]
    rate = Decimal(q.get("rate", ["1"])[0])
    if currency not in ("USD","KRW","THB","VND","IDR","SAR","CNY","RUB","EUR","MYR") or not (
            rate.is_finite() and 0 < rate <= 1000000) or (currency == "USD" and rate != 1):
        raise ValueError("Invalid display rate")
    rate_date = q.get("rateDate", [""])[0]
    if rate_date:
        date.fromisoformat(rate_date)
    if not (mw.is_finite() and Decimal(".001") <= mw <= 10000 and
            1900 <= year <= 2199 and units in (1, 2) and fmt in ("xlsx", "pdf")):
        raise ValueError("Invalid estimate")
    hours = 8784 if isleap(year) else 8760
    rows = [
        ["SignalCare | Preliminary biomass estimate", "Estimate v1"],
        ["Model assumptions only. Not verified or issued credits."],
        ["Year", year], ["Selected generators", units], ["Electrical capacity per unit (MWe)", mw],
        ["Hours", hours], ["Capacity factor", .8], ["Auxiliary consumption", .08],
        ["Emission factor (tCO2e/MWh)", .4004], ["Preliminary deduction", .1],
        ["Generators", "Net export MWh", "Potential tCO2e", "Budget low USD", "Budget high USD"],
    ]
    if ko:
        rows = [
            ["SignalCare 바이오매스 예비 견적", "예비 산식 v1"],
            ["설계 가정에 따른 추정치입니다. 검증량 또는 발행량이 아닙니다."],
            ["기준 연도", year], ["선택 발전기 수", units], ["1기 전기용량 (MWe)", mw],
            ["연간 시간", hours], ["설비이용률", .8], ["자체소비율", .08],
            ["배출계수 (tCO2e/MWh)", .4004], ["예비 차감률", .1],
            ["발전기 수", "순송전량 MWh", "감축 잠재량 tCO2e", "최초 예산 하한 USD", "최초 예산 상한 USD"]]
    for count in (1, 2):
        energy = mw * count * hours * Decimal(".8") * Decimal(".92")
        scale = mw * count / 40 / Decimal("33.991072")
        rows.append([count, energy, energy * Decimal(".4004") * Decimal(".9"),
                     scale * 300000, scale * 700000])
    if currency != "USD":
        rows.append(["화면 표시 통화" if ko else "Display currency", currency,
                     "1 USD =", rate, rate_date])
        for n in (1, 2):
            original = rows[10+n]
            rows.append([n, "예산 범위" if ko else "Budget range", original[3]*rate, original[4]*rate, currency])
    rows.append(["최초 발행 예산은 확정 견적이 아닙니다. 실제 발행량 미확인." if ko else
                 "Indicative first issuance budget; not a quote. Actual issuance unconfirmed."])
    buf = BytesIO()
    if fmt == "xlsx":
        book = Workbook()
        sheet = book.active
        sheet.title = "예비 견적" if ko else "Estimate"
        for row in rows:
            sheet.append(row)
        for col in "ABCDE":
            sheet.column_dimensions[col].width = 75 if col == "A" else 23
        book.save(buf)
    else:
        pdf = Canvas(buf, pagesize=(842,595))
        if ko:
            from reportlab.pdfbase import pdfmetrics
            from reportlab.pdfbase.cidfonts import UnicodeCIDFont
            pdfmetrics.registerFont(UnicodeCIDFont("HYSMyeongJo-Medium"))
            pdf.setFont("HYSMyeongJo-Medium", 11)
        pdf.setTitle("SignalCare biomass estimate")
        for i, row in enumerate(rows):
            pdf.drawString(36, 550-i*25, "   |   ".join(
                f"{x:,.2f}" if isinstance(x, Decimal) and i > 10 else str(x) for x in row))
        pdf.save()
    return fmt, buf.getvalue()


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            fmt, data = report(urlsplit(self.path).query)
        except (ValueError, KeyError, InvalidOperation, OverflowError):
            return self.send_error(400)
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf" if fmt == "pdf" else
                         "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        self.send_header("Content-Disposition", f'attachment; filename="signalcare-estimate.{fmt}"')
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(data)
