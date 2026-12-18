import os, urllib.request as http, urllib.error as err, json, http.cookiejar as cookies, random, sys, secrets, datetime
import getpass

if sys.argv[1:] != ["--isolated"]:
    raise SystemExit(
        "Use --isolated only against a disposable MySQL database. This writes records."
    )
email_admin = os.getenv("ADMIN_EMAIL") or input("Isolated server admin email > ")
pass_admin = os.getenv("ADMIN_PASSWORD") or getpass.getpass(
    "Isolated server admin password > "
)
root = "http://127.0.0.1:8080/api/"


def client():
    jar = cookies.CookieJar()
    h = http.build_opener(http.HTTPCookieProcessor(jar))

    def call(path, data=None, method=None, status=200):
        try:
            req = http.Request(
                root + path,
                data=json.dumps(data).encode() if data != None else None,
                method=method,
                headers={"Content-Type": "application/json", "X-Zenclods": "1"},
            )
            with h.open(req) as res:
                code, body = res.status, res.read()
        except err.HTTPError as e:
            code, body = e.code, e.read()
        assert code == status, (path, code, body[:240])
        return json.loads(body or b"null")

    return call


admin = client()
admin("me", status=401)
admin("auth/login", dict(identifier=email_admin, password=pass_admin, admin="true"))
assert admin("me")["user_role"] == "ADMIN"
key = secrets.token_hex(3)
dist = "Dhaka " + key
admin("admin/areas", dict(name=dist, kind="district"))
d = next(x["id"] for x in admin("areas")["districts"] if x["name"] == dist)
lat = 23.7 + random.random() * 0.1
admin(
    "admin/areas",
    dict(name="Station " + key, kind="station", district=d, lat=lat, lng=90.42),
)
s = next(x["id"] for x in admin("areas")["stations"] if x["district_id"] == d)


def account(role):
    email = secrets.token_hex(6) + "@example.test"
    user = client()
    pw = secrets.token_hex(11)
    user(
        "auth/register",
        dict(
            name=role,
            email=email,
            password=pw,
            nid=str(random.randint(1000000000, 9999999999)),
        ),
    )
    info = user("me")
    if role != "CITIZEN":
        admin(
            "admin/accounts/" + str(info["id"]),
            dict(role=role, district=d, station=s),
            "PATCH",
        )
        user("me", status=401)
        user("auth/login", dict(identifier=email, password=pw))
        assert user("me")["user_role"] == role
    return user


a = account("CITIZEN")
other = account("CITIZEN")
p = account("POLICE")
a("admin/accounts", status=403)
print("Identity / access passed")
r = a(
    "incidents",
    dict(
        kind="GD",
        title="Lost document",
        description="Lost on a walk",
        category="Lost property",
        lat=lat,
        lng=90.42,
        weather="Clear",
        landmark="Gate",
        occurred="2026-01-12T15:20",
    ),
)
ref = r["ref"]
path = "filings/" + ref
other(path, status=404)
assert p(path)["officer_id"] == p("me")["id"]
p(path + "/notes", dict(message="Found", phase="INVESTIGATING"))
assert a(path)["notes"][-1]["message"] == "Found"
assert len(p("incidents/map")["points"]) == 1
print("Filings / jurisdiction / privacy passed")
officer = account("DNCRP")
bar = str(random.randint(1000000000000, 9999999999999))
product = dict(
    barcode=bar, name="Rice", manufacturer="QA", license="QA", source="QA", mrp=120
)
admin("products", product)
admin("products", dict(product, mrp=125))
prod = a("products/" + bar + "?paid=150")
assert prod["extra"] == 25 and len(prod["history"]) == 2
b = dict(
    barcode=bar,
    name="Rice",
    mrp=125,
    paid=150,
    description="Extra charge",
    district=d,
    shop="QA Shop",
    address="Gate",
)
a("complaints", dict(b, mrp=90), status=400)
dn = a("complaints", b)["ref"]
cl = "complaints/" + dn
p(cl, status=404)
assert officer(cl)["extra"] == 25
en = dict(phase="REVIEW", action="Checked", rewardStatus="PENDING", fine=0, reward=0)
officer(cl, dict(en, phase="RESOLVED"), "PATCH", 400)
officer(cl, en, "PATCH")
officer(
    cl, dict(en, phase="ACTION", rewardStatus="APPROVED", fine=500, reward=100), "PATCH"
)
officer(
    cl,
    dict(en, phase="RESOLVED", rewardStatus="DISBURSED", fine=500, reward=100),
    "PATCH",
)
assert len(a(cl)["history"]) == 3 and officer("consumer-stats")[0]["fines"] == 500
print("Catalog / DNCRP / reward sequence passed")
