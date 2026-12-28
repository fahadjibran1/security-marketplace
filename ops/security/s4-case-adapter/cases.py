"""Restricted S4 case adapter. Fixed endpoint and closed response schema; no customer content."""
import http.client
import json
import logging
import os
import re
import ssl
from datetime import datetime

HOST = "security-marketplace-api.onrender.com"
PATH = "/internal/s4-cases/queue"
TOKEN_ENV = "S4_CASES_READ_TOKEN"
SCOPE = "s4:cases:read"
MAX_BYTES = 16384
FLAGS = {"emailPending", "emailAged", "profileIncomplete", "humanReviewPending"}
LOG = logging.getLogger("s4-case-queue")

def _unique(pairs):
    data = {}
    for k, v in pairs:
        if k in data:
            raise ValueError("duplicate field")
        data[k] = v
    return data

def project(raw):
    if len(raw) > MAX_BYTES:
        raise ValueError("oversize")
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=_unique)
    if type(data) is not dict or set(data) != {"scope", "observedAt", "hasMore", "cases"} or data["scope"] != SCOPE:
        raise ValueError("invalid envelope")
    stamp = data["observedAt"]
    if type(stamp) is not str or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z", stamp):
        raise ValueError("invalid stamp")
    datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    if type(data["hasMore"]) is not bool or type(data["cases"]) is not list or len(data["cases"]) > 50:
        raise ValueError("invalid cases")
    if data["hasMore"] and len(data["cases"]) != 50:
        raise ValueError("invalid truncation")
    seen, result = set(), []
    for row in data["cases"]:
        if type(row) is not dict or set(row) != {"caseRef", "kind", "flags"}:
            raise ValueError("unexpected case fields")
        ref, kind, flags = row["caseRef"], row["kind"], row["flags"]
        if type(ref) is not str or not re.fullmatch(r"S4C-[a-f0-9]{32}", ref) or ref in seen or kind not in ("guard", "company"):
            raise ValueError("invalid reference")
        if type(flags) is not list or not flags or any(type(f) is not str or f not in FLAGS for f in flags) or len(set(flags)) != len(flags):
            raise ValueError("invalid flags")
        if ("emailAged" in flags and "emailPending" not in flags) or (kind == "company" and "profileIncomplete" in flags):
            raise ValueError("inconsistent flags")
        seen.add(ref)
        result.append({"caseRef": ref, "kind": kind, "flags": flags})
    return {"status": "ok", "scope": SCOPE, "observedAt": stamp, "hasMore": data["hasMore"], "cases": result}

def read_case_queue():
    token = os.environ.get(TOKEN_ENV, "")
    if os.environ.get("S4_CASES_ADAPTER_ENABLED") != "true" or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return {"status": "not_configured", "reason": "Restricted case capability not commissioned; no call made."}
    conn = None
    try:
        conn = http.client.HTTPSConnection(HOST, 443, timeout=8, context=ssl.create_default_context())
        conn.request("GET", PATH, headers={"Authorization": "S4Cases " + token, "Accept": "application/json", "Cache-Control": "no-store"})
        res = conn.getresponse()
        if res.status != 200 or res.getheader("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            return {"status": "blocked", "reason": "Restricted case endpoint unavailable or refused connection."}
        return project(res.read(MAX_BYTES + 1))
    except (OSError, http.client.HTTPException, ValueError, TypeError, UnicodeError):
        LOG.warning("S4 restricted case read failed")
        return {"status": "blocked", "reason": "Verified HTTPS or response validation failed."}
    finally:
        if conn is not None:
            try:
                conn.close()
            except OSError:
                pass

def register(mcp):
    """Call only from the existing private admin adapter after release approval."""
    from mcp.types import ToolAnnotations
    @mcp.tool(annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=True))
    def s4_case_queue() -> dict:
        """Read bounded pseudonymous operational flags; no names, email, documents, eligibility or writes. Absence does not establish closure."""
        return read_case_queue()
