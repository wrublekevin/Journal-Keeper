"""
A tiny stand-in for Supabase (auth + PostgREST) and the Anthropic Messages API,
used only for end-to-end browser tests. In-memory, single process, not secure.
"""
import base64, json, re, sys, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

USERS = {}      # email -> {id, email, password}
TOKENS = {}     # access token -> user id
TABLES = {"user_keys": [], "profiles": [], "entries": [], "summaries": [], "explorations": []}
KEYS = {"user_keys": ["user_id"], "profiles": ["user_id"], "entries": ["user_id", "entry_date"], "summaries": ["user_id", "period_key"], "explorations": ["id"]}
LOG = []        # what the "server" received, to check nothing is plaintext

def b64u(d): return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()

def make_session(u):
    exp = int(time.time()) + 3600
    tok = b64u({"alg": "HS256", "typ": "JWT"}) + "." + b64u({"sub": u["id"], "email": u["email"], "role": "authenticated", "aud": "authenticated", "exp": exp}) + "." + uuid.uuid4().hex
    TOKENS[tok] = u["id"]
    return {"access_token": tok, "token_type": "bearer", "expires_in": 3600, "expires_at": exp,
            "refresh_token": uuid.uuid4().hex, "user": user_json(u)}

def user_json(u):
    return {"id": u["id"], "aud": "authenticated", "role": "authenticated", "email": u["email"],
            "email_confirmed_at": "2026-01-01T00:00:00Z", "app_metadata": {}, "user_metadata": {},
            "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z"}

def apply_filters(rows, qs):
    out = rows
    for k, vals in qs.items():
        if k in ("select", "order", "limit", "offset", "on_conflict", "columns"): continue
        for v in vals:
            m = re.match(r"(eq|gte|lte|like)\.(.*)", v)
            if not m: continue
            op, val = m.groups()
            if op == "eq": out = [r for r in out if str(r.get(k)) == val]
            if op == "gte": out = [r for r in out if str(r.get(k)) >= val]
            if op == "lte": out = [r for r in out if str(r.get(k)) <= val]
            if op == "like":
                rx = "^" + re.escape(val).replace("%", ".*").replace("\\*", ".*") + "$"
                out = [r for r in out if re.match(rx, str(r.get(k)))]
    return out

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin") or "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
        self.send_header("Access-Control-Expose-Headers", "*")

    def reply(self, status, body=None, headers=None):
        data = b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.cors()
        if body is not None: self.send_header("Content-Type", "application/json")
        for k, v in (headers or {}).items(): self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        LOG.append(raw.decode(errors="replace"))
        return json.loads(raw) if raw else None

    def uid(self):
        tok = (self.headers.get("Authorization") or "").replace("Bearer ", "")
        return TOKENS.get(tok)

    def do_OPTIONS(self): self.reply(204)

    def route(self, method):
        u = urlparse(self.path); qs = parse_qs(u.query); p = u.path
        if p == "/__log": return self.reply(200, LOG)
        if p == "/__tables": return self.reply(200, TABLES)
        # ---- auth ----
        if p == "/auth/v1/signup" and method == "POST":
            b = self.body(); email = b["email"].lower()
            if email in USERS: return self.reply(422, {"code": 422, "error_code": "user_already_exists", "msg": "User already registered"})
            USERS[email] = {"id": str(uuid.uuid4()), "email": email, "password": b["password"]}
            return self.reply(200, make_session(USERS[email]))
        if p == "/auth/v1/token" and method == "POST":
            b = self.body()
            if qs.get("grant_type") == ["password"]:
                usr = USERS.get(b["email"].lower())
                if not usr or usr["password"] != b["password"]:
                    return self.reply(400, {"code": 400, "error_code": "invalid_credentials", "msg": "Invalid login credentials"})
                return self.reply(200, make_session(usr))
            if qs.get("grant_type") == ["refresh_token"]:
                usr = next(iter(USERS.values()))
                return self.reply(200, make_session(usr))
        if p == "/auth/v1/user":
            uid = self.uid()
            usr = next((x for x in USERS.values() if x["id"] == uid), None)
            if not usr: return self.reply(401, {"code": 401, "msg": "invalid JWT"})
            if method == "PUT":
                b = self.body()
                if "password" in b: usr["password"] = b["password"]
            return self.reply(200, user_json(usr))
        if p == "/auth/v1/logout": return self.reply(204)
        if p == "/auth/v1/recover": self.body(); return self.reply(200, {})
        # ---- anthropic ----
        if p == "/v1/messages" and method == "POST":
            b = self.body()
            content = b["messages"][0]["content"]
            if "three small things" in str(b.get("system", "")):
                ent = re.search(r'<entry date="[\d-]+">\n(.*?)\n</entry>', content, re.S).group(1)
                refl = {"gist": "Mock gist: called Dad about the house.", "people": ["Dad", "Nobody Real"], "followup": "What did Dad say about the house?",
                        "quotes": [{"text": " ".join(ent.split()[:5]), "source": "Test Source"}, {"text": "A quote that is not in the entry", "source": "Nobody"}]}
                return self.reply(200, {"id": "msg_test", "type": "message", "role": "assistant", "model": b["model"], "content": [{"type": "text", "text": json.dumps(refl)}], "stop_reason": "end_turn", "usage": {"input_tokens": 10, "output_tokens": 10}})
            dates = re.findall(r'<entry date="([\d-]+)">\n(.*?)\n</entry>', content, re.S)
            first = dates[0]
            if "<question>" in content:
                q = re.search(r"<question>(.*?)</question>", content, re.S).group(1)
                hit = next(((d, t) for d, t in dates if "Seneca" in t), first)
                ans = {"answer": "Yes. You tied Seneca to your writing practice twice.", "connections": [{"title": "Seneca and making things", "explanation": "You linked his idea of the present moment to sitting down to write.", "dates": [hit[0], "1999-01-01"]}],
                       "quotes": [{"text": " ".join(hit[1].split()[:5]), "date": hit[0]}, {"text": "invented line", "date": hit[0]}], "outside_knowledge": "Used general knowledge of Stoicism to recognize the idea."}
                return self.reply(200, {"id": "msg_test", "type": "message", "role": "assistant", "model": b["model"], "content": [{"type": "text", "text": json.dumps(ans)}], "stop_reason": "end_turn", "usage": {"input_tokens": 10, "output_tokens": 10}})
            words = " ".join(first[1].split()[:6])
            summary = {"overview": "These two weeks were about settling into new routines and finding your footing.",
                       "threads": [{"title": "Settling in", "body": "You wrote about getting used to new routines and a new pace.", "quote": {"text": words, "date": first[0]}, "dates": [d for d, _ in dates[:3]]},
                                   {"title": "Late nights", "body": "Sleep came up more than once.", "quote": {"text": "a line that was never written", "date": first[0]}, "dates": ["1999-01-01"]}],
                       "shifted": "Entries got shorter toward the end.", "people": ["Sam", "Nobody Real"], "compared": ""}
            return self.reply(200, {"id": "msg_test", "type": "message", "role": "assistant", "model": b["model"],
                                    "content": [{"type": "text", "text": json.dumps(summary)}], "stop_reason": "end_turn",
                                    "usage": {"input_tokens": 10, "output_tokens": 10}})
        # ---- rpc ----
        if p == "/rest/v1/rpc/delete_my_account" and method == "POST":
            uid = self.uid(); self.body()
            if not uid: return self.reply(401, {"message": "JWT required"})
            for t in TABLES: TABLES[t] = [r for r in TABLES[t] if r["user_id"] != uid]
            for e in [e for e, u in USERS.items() if u["id"] == uid]: del USERS[e]
            return self.reply(204)
        # ---- rest ----
        m = re.match(r"/rest/v1/(\w+)$", p)
        if m and m.group(1) in TABLES:
            uid = self.uid()
            if not uid: return self.reply(401, {"message": "JWT required"})
            t = m.group(1); rows = TABLES[t]
            mine = [r for r in rows if r["user_id"] == uid]  # row-level security
            if method == "GET":
                out = apply_filters(mine, qs)
                if "order" in qs:
                    col, _, d = qs["order"][0].partition(".")
                    out = sorted(out, key=lambda r: r.get(col), reverse=(d == "desc"))
                off = int(qs.get("offset", ["0"])[0]); lim = int(qs.get("limit", ["100000"])[0])
                out = out[off:off + lim]
                if "vnd.pgrst.object" in (self.headers.get("Accept") or ""):
                    if len(out) == 1: return self.reply(200, out[0])
                    return self.reply(406, {"code": "PGRST116", "details": "The result contains 0 rows", "message": "JSON object requested, multiple (or no) rows returned"})
                return self.reply(200, out)
            if method == "POST":
                b = self.body(); items = b if isinstance(b, list) else [b]
                upsert = "merge-duplicates" in (self.headers.get("Prefer") or "")
                for it in items:
                    it = {**it, "user_id": it.get("user_id", uid)}
                    if it["user_id"] != uid: return self.reply(403, {"message": "row-level security"})
                    key = tuple(str(it.get(k)) for k in KEYS[t])
                    ex = next((r for r in rows if tuple(str(r.get(k)) for k in KEYS[t]) == key), None)
                    if ex and not upsert: return self.reply(409, {"code": "23505", "message": "duplicate key"})
                    if ex: ex.update(it)
                    else: rows.append(it)
                return self.reply(201, items)
            if method == "PATCH":
                b = self.body()
                for r in apply_filters(mine, qs): r.update(b)
                return self.reply(204)
            if method == "DELETE":
                kill = apply_filters(mine, qs)
                TABLES[t] = [r for r in rows if r not in kill]
                return self.reply(204)
        return self.reply(404, {"message": f"no route {method} {p}"})

    def do_GET(self): self.route("GET")
    def do_POST(self): self.route("POST")
    def do_PUT(self): self.route("PUT")
    def do_PATCH(self): self.route("PATCH")
    def do_DELETE(self): self.route("DELETE")

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 54321
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
