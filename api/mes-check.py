"""Stateless preflight: no source file or approval is persisted."""
import csv
import io
import json
import zipfile
from datetime import datetime
from decimal import Decimal, InvalidOperation
from http.server import BaseHTTPRequestHandler
from openpyxl import load_workbook

FIELDS = ("meter", "start", "end", "value", "unit")
ALIASES = dict(zip(("계량기 코드", "측정 시작", "측정 종료", "값", "단위"), FIELDS))
LIMIT = 1024 * 1024


def check(raw, fmt):
    if fmt == "csv":
        rows = csv.reader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
    elif fmt == "xlsx":
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if sum(i.file_size for i in archive.infolist()) > 8 * LIMIT:
                raise ValueError("XLSX exceeds size limit")
        book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
        try:
            sheet = book.worksheets[0]
            if (sheet.max_column or 0) > 64 or (sheet.max_row or 0) > 5001:
                raise ValueError("Sheet exceeds limit")
            return inspect(sheet.values)
        finally:
            book.close()
    else:
        raise ValueError("CSV / XLSX only")
    return inspect(rows)


def inspect(rows):
    cols = [str(v).strip() for v in next(rows, ())]
    cols = [ALIASES.get(v, v.lower()) for v in cols]
    if any(cols.count(k) != 1 for k in FIELDS):
        raise ValueError("Required columns: " + ", ".join(FIELDS))
    indexes = [cols.index(k) for k in FIELDS]
    intervals, issues, count, total = {}, [], 0, Decimal(0)
    for line, row in enumerate(rows, 2):
        if line > 5001:
            raise ValueError("Maximum 5000 rows")
        if all(v in ("", None) for v in row):
            continue
        try:
            meter, start, end, value, unit = [
                str(row[i]).strip() if i < len(row) and row[i] is not None else "" for i in indexes]
            a, b = (datetime.fromisoformat(x) for x in (start, end))
            if not meter or a >= b:
                raise ValueError("meter / period")
            number = Decimal(value)
            if not number.is_finite() or number < 0 or abs(number.adjusted()) > 18:
                raise ValueError("value")
            if unit not in ("kWh", "MWh"):
                raise ValueError("expected kWh / MWh")
            periods = intervals.setdefault(meter, [])
            if any(a < y and x < b for x, y in periods):
                raise ValueError("overlapping period")
            periods.append((a, b))
            total += number / (1000 if unit == "kWh" else 1)
            count += 1
        except (ValueError, TypeError, InvalidOperation) as exc:
            issues.append({"row": line, "reason": str(exc)[:160]})
    if not count and not issues:
        raise ValueError("No measurements")
    return {"validRows": count, "issues": issues, "netMWh": None if issues else str(total)}


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= LIMIT:
                return self.send_error(413)
            result = check(self.rfile.read(size), self.headers.get("X-File-Type"))
            status = 200
        except Exception:
            result, status = {"error": "Invalid file, columns or size"}, 400
        data = json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(data)
