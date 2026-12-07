# Builds mktb_data.json for Marketing > Marketing Budget 2027 (aggregates only, no customer data).
# Inputs (same folder): funnel.tsv (VoltaStoreDB, one row per month x client type x attribution x outcome),
# ltv.tsv (repeat-loan history by first-loan year), ext.json (GA4 by channel, NBG USD rates),
# plus the Ad Channels extracts (Meta / Google Ads daily spend, USD), SALES_JSON from the dashboard (margin),
# and Oris (marketing expense accounts 7 4 90 10 / 7 4 90 39*, non-media costs).
import csv, json, re, sqlite3, datetime, collections, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ADCH = r"C:\Users\Lenovo\Desktop\reporting-pages\volta-ad-channels"
DASH = os.environ.get("MKTB_DASH") or os.path.join(HERE, "..", "deals_amount_migration.html")  # SALES_JSON (margin) source
ORIS = r"D:\all\volta\Volta_Accounting\oris.sqlite"
MONTHS = [f"2026-{m:02d}" for m in range(1, 13)]
# Jan..Nov actual; Dec = forecast (avg of Oct+Nov, MTD kept separately) until December 2026 is complete
FC_FROM = ["2026-10", "2026-11"]


def tsv(p):
    return [r for r in csv.DictReader(open(p, encoding="utf-8"), delimiter="\t") if r.get(list(r.keys())[0], "").strip() not in ("", "---")]


def z():
    return [0.0] * 12


def mi(m):
    return MONTHS.index(m)


# ---------------- funnel (cohort: applications by application month, status as of yesterday) ----------------
E = json.load(open(os.path.join(HERE, "ext.json"), encoding="utf-8"))
DEC_DONE = E["end"] >= "2026-12-31"   # from January 2027 December is an actual month, not a forecast
F = tsv(os.path.join(HERE, "funnel.tsv"))
SEG = ("all", "new", "repeat")
fun = {s: {k: z() for k in ("apps", "appr", "disb", "amt")} for s in SEG}
dec_mtd = {s: {k: 0.0 for k in ("apps", "appr", "disb", "amt")} for s in SEG}
single, dup7, utm_cov, self_cov = z(), z(), z(), z()
UTM_CH = {"paid_social": "Meta (paid social)", "paid_search": "Google Ads", "organic_search": "SEO / organic search",
          "organic_social": "Organic social", "direct": "Direct", "referral": "Referral / partners", "sms": "SMS / Email", "": "No UTM"}
CIS = {"fb": "Facebook", "insta": "Instagram", "tiktok": "TikTok", "google": "Google", "client_recommendation": "Recommendation",
       "existing_customer": "Used Volta before", "influencer": "Influencer", "other": "Other"}
utm_last = collections.defaultdict(lambda: {s: {k: 0.0 for k in ("apps", "appr", "disb", "amt")} for s in ("new", "repeat")})
utm_first = collections.defaultdict(lambda: {s: {k: 0.0 for k in ("apps", "appr", "disb", "amt")} for s in ("new", "repeat")})
UTM_MONTHS = ["2026-10", "2026-11"]
selfsrc = collections.defaultdict(lambda: {"apps": z(), "disb": z(), "newDisb": z(), "newApps": z()})
for r in F:
    m = r["m"]
    if m not in MONTHS:
        continue
    n = int(r["n"]); i = mi(m)
    if r["single"] == "1":
        single[i] += n
        continue  # single-payment sales: no loan, outside the loan funnel
    seg = "repeat" if r["nr"] == "repeat" else "new"   # new = no earlier loan (first application or re-application)
    appr, disb, amt = n * int(r["appr"]), n * int(r["signed"]), float(r["signed_amt"])
    for s in ("all", seg):
        for k, v in (("apps", n), ("appr", appr), ("disb", disb), ("amt", amt)):
            fun[s][k][i] += v
    dup7[i] += n * int(r["dup7"])
    if r["lch"]:
        utm_cov[i] += n
    src = r["src"] or CIS.get(r["cis"], "")
    if src:
        self_cov[i] += n
        d = selfsrc[src]; d["apps"][i] += n; d["disb"][i] += disb
        if seg == "new":
            d["newDisb"][i] += disb; d["newApps"][i] += n
    if m in UTM_MONTHS:
        for key, tgt in ((r["lch"], utm_last), (r["fch"], utm_first)):
            c = tgt[UTM_CH.get(key, key)][seg]
            c["apps"] += n; c["appr"] += appr; c["disb"] += disb; c["amt"] += amt

# December: keep the month-to-date actual aside, column = forecast (average of Oct and Nov)
if not DEC_DONE:
    for s in SEG:
        for k in fun[s]:
            dec_mtd[s][k] = fun[s][k][11]
            fun[s][k][11] = sum(fun[s][k][mi(x)] for x in FC_FROM) / 2
    for arr in (single, dup7, utm_cov, self_cov):
        arr[11] = sum(arr[mi(x)] for x in FC_FROM) / 2

# ---------------- GA4 ----------------
GA_MAP = {"Paid Social": "Meta (paid social)", "Paid Search": "Google Ads", "Paid Shopping": "Google Ads", "Display": "Google Ads",
          "Cross-network": "Google Ads", "Paid Video": "Google Ads", "Organic Search": "SEO / organic search", "Organic Social": "Organic social",
          "Organic Video": "Organic social", "Direct": "Direct", "Referral": "Referral / partners", "SMS": "SMS / Email", "Email": "SMS / Email"}
PAID = {"Meta (paid social)", "Google Ads"}
ga_ch = collections.defaultdict(z)
ga_raw = collections.defaultdict(z)
sessions, users = z(), z()
for ym, ch, s, u, es, ke in E["ga4_channel"]:
    m = f"{ym[:4]}-{ym[4:]}"; i = mi(m)
    ga_ch[GA_MAP.get(ch, "Other / unassigned")][i] += s
    ga_raw[ch][i] += s
for ym, s, u, nu in E["ga4_month"]:
    i = mi(f"{ym[:4]}-{ym[4:]}"); sessions[i] = s; users[i] = u
ga_end = E["end"]
dec_days = int(ga_end[8:10])
ga_dec_mtd = {"sessions": sessions[11], "users": users[11], "days": dec_days}
for arr in ([sessions, users] + list(ga_ch.values()) + list(ga_raw.values())) if not DEC_DONE else []:
    arr[11] = sum(arr[mi(x)] for x in FC_FROM) / 2

# ---------------- spend ----------------
R = E["usd_rates"]


def rate(d):
    dd = datetime.date.fromisoformat(d)
    while dd.isoformat() not in R:
        dd -= datetime.timedelta(days=1)
    return R[dd.isoformat()]


spend = collections.OrderedDict()
for name, f, col in (("Meta Ads", "channels_meta_daily.tsv", "spend"), ("Google Ads", "channels_gads_daily.tsv", "cost")):
    a = z()
    for r in csv.DictReader(open(os.path.join(ADCH, f), encoding="utf-8"), delimiter="\t"):
        if r["d"][:7] in MONTHS:
            a[mi(r["d"][:7])] += float(r[col]) * rate(r["d"])
    spend[name] = a
con = sqlite3.connect(ORIS)
names = dict(con.execute("select COUNT, NAME from ACC_NAME"))
oris_through = con.execute("select max(DATE) from WIRING").fetchone()[0]
oris = collections.defaultdict(z)
oris_lines = collections.defaultdict(float)
for d, deb, kr, money in con.execute("""select DATE, DEBET, KREDIT, MONEY from WIRING where DATE >= '2026-01-01' and DATE < '2027-01-01'
        and (DEBET like '7 4 90 39%' or DEBET like '7 4 90 10%' or DEBET like '7 3 10%')"""):
    nm = names.get(kr, "")
    if "ფეისბუქი" in nm or kr.startswith("1 2 10"):
        cat = "Meta (Oris)"
    elif nm.upper().startswith("GOOGLE"):
        cat = "Google (Oris)"
    elif "ალმა" in nm:
        cat = "Outdoor (ALMA)"
    elif deb == "7 4 90 39 6":
        cat = "SMS"
    elif "კლარეტ" in nm:
        cat = "Agency fee (Claret Horizon)"
    elif "WEB EXPERT" in nm.upper():
        cat = "Web / digital agency (Web Expert)"
    elif any(t in nm.upper() for t in ("HOSTGATOR", "HIGGSFIELD", "GONITRO", "MAILCHIMP")):
        cat = "Tools & software"
    elif deb == "7 4 90 39 2" or kr.startswith("3 1 31") or "კესო" in nm:
        cat = "Content, video & influencers"
    else:
        cat = "Events, branding & print"
    oris[cat][mi(d[:7])] += money
    oris_lines[cat] += money
# Meta: January has no API data (account history starts 2026-02-06) -> use the Oris booking for January
spend["Meta Ads"][0] = oris["Meta (Oris)"][0]
spend["Outdoor (ALMA)"] = oris["Outdoor (ALMA)"]
spend["SMS"] = oris["SMS"]
MEDIA = ["Meta Ads", "Google Ads", "Outdoor (ALMA)", "SMS"]
NONMEDIA = ["Agency fee (Claret Horizon)", "Web / digital agency (Web Expert)", "Content, video & influencers", "Tools & software", "Events, branding & print"]
for c in NONMEDIA:
    spend[c] = oris[c]
spend_mtd = {c: spend[c][11] for c in spend}
for c in (spend if not DEC_DONE else []):
    spend[c][11] = sum(spend[c][mi(x)] for x in FC_FROM) / 2
oris_check = {"Meta (Oris)": oris["Meta (Oris)"][:11], "Google (Oris)": oris["Google (Oris)"][:11],
              "Meta (platform)": spend["Meta Ads"][:11], "Google (platform)": spend["Google Ads"][:11]}

# ---------------- margin (Sales Monthly, installment sales) ----------------
h = open(DASH, encoding="utf-8").read()
S = json.loads(re.search(r"^const SALES_JSON = (.*);\s*$", h, re.M).group(1))
agg = collections.defaultdict(collections.Counter)
for row in S["salesMonthlyStats"]["installment"]["rows"]:
    for p, v in row["byPeriod"].items():
        for k, x in v.items():
            agg[p][k] += x
gm_pct, mk_pct = z(), z()
for p, a in agg.items():
    if p not in MONTHS:
        continue
    known = a["sales"] - a["cogsUnknownSales"]
    gm_pct[mi(p)] = (known - a["cogs"]) / known if known else 0
    mk_pct[mi(p)] = a["markupGel"] / a["sales"] if a["sales"] else 0
if not DEC_DONE:
    gm_pct[11] = sum(gm_pct[mi(x)] for x in FC_FROM) / 2
    mk_pct[11] = sum(mk_pct[mi(x)] for x in FC_FROM) / 2

# ---------------- LTV: loans per customer by first-loan year ----------------
ltv = [{k: (int(float(v)) if k != "y" else v) for k, v in r.items()} for r in tsv(os.path.join(HERE, "ltv.tsv"))]


def rnd(x):
    if isinstance(x, list):
        return [rnd(v) for v in x]
    if isinstance(x, dict):
        return {k: rnd(v) for k, v in x.items()}
    if isinstance(x, float):
        return round(x, 4) if abs(x) < 10 else round(x, 1)
    return x


out = {
    "generatedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), "through": ga_end, "months": MONTHS, "forecastIdx": None if DEC_DONE else 11, "orisThrough": oris_through,
    "funnel": fun, "decMtd": dec_mtd, "single": single, "dup7": dup7, "utmCov": utm_cov, "selfCov": self_cov,
    "sessions": sessions, "users": users, "gaDecMtd": ga_dec_mtd, "gaCh": dict(ga_ch), "gaRaw": dict(ga_raw), "paidCh": sorted(PAID),
    "utmLast": dict(utm_last), "utmFirst": dict(utm_first), "utmMonths": UTM_MONTHS,
    "self": dict(selfsrc),
    "spend": dict(spend), "spendMtd": spend_mtd, "media": MEDIA, "nonMedia": NONMEDIA, "orisCheck": oris_check,
    "orisTotals": dict(oris_lines),
    "gmPct": gm_pct, "mkPct": mk_pct, "ltv": ltv,
}
json.dump(rnd(out), open(os.path.join(HERE, "mktb_data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("ok", os.path.getsize(os.path.join(HERE, "mktb_data.json")), "bytes")
tot = lambda a: round(sum(a[:11]))
print("apps", tot(fun["all"]["apps"]), "appr", tot(fun["all"]["appr"]), "disb", tot(fun["all"]["disb"]), "new disb", tot(fun["new"]["disb"]), "amt", tot(fun["all"]["amt"]))
print("sessions", tot(sessions), "media", sum(tot(spend[c]) for c in MEDIA), "nonmedia", sum(tot(spend[c]) for c in NONMEDIA))
print({c: tot(spend[c]) for c in spend})
print("utm last", {k: v["new"]["disb"] for k, v in utm_last.items()})
