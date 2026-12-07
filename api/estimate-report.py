from calendar import isleap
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
    for count in (1, 2):
        energy = mw * count * hours * Decimal(".8") * Decimal(".92")
        scale = mw * count / 40 / Decimal("33.991072")
        rows.append([count, energy, energy * Decimal(".4004") * Decimal(".9"),
                     scale * 300000, scale * 700000])
    rows.append(["Indicative first issuance budget; not a quote. Actual issuance unconfirmed."])
    buf = BytesIO()
    if fmt == "xlsx":
        book = Workbook()
        sheet = book.active
        sheet.title = "Estimate"
        for row in rows:
            sheet.append(row)
        for col in "ABCDE":
            sheet.column_dimensions[col].width = 75 if col == "A" else 23
        book.save(buf)
    else:
        pdf = Canvas(buf, pagesize=(842,595))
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
