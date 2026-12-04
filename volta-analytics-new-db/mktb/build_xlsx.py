# Excel model for Marketing Budget 2027 (Inputs / 2026 Funnel / 2026 CAC / 2027 Plan / Scenarios).
# 2026 actuals are values (sourced from mktb_data.json); every rate, CAC and 2027 figure is a formula.
import json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.comments import Comment
from openpyxl.worksheet.datavalidation import DataValidation

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, "mktb_data.json"), encoding="utf-8"))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "Volta_Marketing_Budget_2027.xlsx")
MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec (F)"]
F = D["funnel"]
ACT = list(range(11)); MAT = list(range(10))
s = lambda a, idx: sum(a[i] for i in idx)

FONT = "Arial"
f_norm = Font(name=FONT, size=10)
f_bold = Font(name=FONT, size=10, bold=True)
f_title = Font(name=FONT, size=12, bold=True, color="C2FF00")
f_head = Font(name=FONT, size=10, bold=True, color="FFFFFF")
f_in = Font(name=FONT, size=10, color="0000FF")
f_link = Font(name=FONT, size=10, color="008000")
f_note = Font(name=FONT, size=9, italic=True, color="555555")
fill_title = PatternFill("solid", fgColor="1A1A34")
fill_head = PatternFill("solid", fgColor="2B2B4F")
fill_in = PatternFill("solid", fgColor="FFFF00")
fill_sub = PatternFill("solid", fgColor="E9E9F1")
fill_tot = PatternFill("solid", fgColor="C2FF00")
fill_fc = PatternFill("solid", fgColor="F2F2F2")
thin = Side(style="thin", color="D4D4DE")
B = Border(left=thin, right=thin, top=thin, bottom=thin)
GEL = '#,##0;(#,##0);"-"'
GEL2 = '#,##0.00;(#,##0.00);"-"'
PCT = '0.0%;(0.0%);"-"'
PCT2 = '0.00%;(0.00%);"-"'
NUM = '#,##0;(#,##0);"-"'

wb = Workbook()


def title(ws, text, width=16):
    ws.cell(1, 1, text).font = f_title
    for c in range(1, width + 1):
        ws.cell(1, c).fill = fill_title
    ws.row_dimensions[1].height = 22


def header(ws, r, labels, c0=1):
    for j, l in enumerate(labels):
        c = ws.cell(r, c0 + j, l); c.font = f_head; c.fill = fill_head; c.border = B; c.alignment = Alignment(horizontal="center", wrap_text=True)


def put(ws, r, c, v, fmt=None, font=None, fill=None):
    cell = ws.cell(r, c, v); cell.font = font or f_norm; cell.border = B
    if fmt: cell.number_format = fmt
    if fill: cell.fill = fill
    return cell


# ================= Inputs =================
wi = wb.active; wi.title = "Inputs"
title(wi, "Volta - Marketing Budget 2027 - INPUTS (change only the yellow cells, blue = typed values)", 6)
wi.cell(2, 1, "Legend: yellow fill + blue text = input you can change; black = formula; green = link to another sheet. Defaults = 2026 actuals (Jan-Nov; approval/take-up Jan-Oct) from the Volta dashboard, built " + D["generatedAt"] + ".").font = f_note
header(wi, 4, ["Input", "Value", "Unit", "2026 actual / note"])
base = {
    "cr": s(F["all"]["apps"], ACT) / s(D["sessions"], ACT),
    "ar": s(F["all"]["appr"], MAT) / s(F["all"]["apps"], MAT),
    "tu": s(F["all"]["disb"], MAT) / s(F["all"]["appr"], MAT),
    "loan": s(F["all"]["amt"], ACT) / s(F["all"]["disb"], ACT),
}
gp_pct = [g + m for g, m in zip(D["gmPct"], D["mkPct"])]
base["gp"] = sum(gp_pct[i] * F["all"]["amt"][i] for i in (8, 9, 10)) / s(F["all"]["amt"], (8, 9, 10))
media = [sum(D["spend"][c][i] for c in D["media"]) for i in range(12)]
nonm = [sum(D["spend"][c][i] for c in D["nonMedia"]) for i in range(12)]
paid = [sum(D["gaCh"][c][i] for c in D["paidCh"]) for i in range(12)]
base["newShare"] = s(F["new"]["disb"], ACT) / s(F["all"]["disb"], ACT)
base["cac"] = s(media, ACT) / s(F["new"]["disb"], ACT)
base["paidShare"] = s(paid, ACT) / s(D["sessions"], ACT)
base["cps"] = s(media, ACT) / s(paid, ACT)
base["nonMedia"] = s(nonm, range(12))
Y12 = list(range(12))
disb_idx = [F["all"]["disb"][i] / (s(F["all"]["disb"], Y12) / 12) for i in Y12]
INP = [
    ("mode", "Mode", "Target", "Target / Budget", "Target = target -> budget; Budget = fixed budget -> result"),
    ("ttype", "Target type", "Volume", "Volume / GP / Count", "Volume = disbursed amount (GEL); GP = gross profit (GEL); Count = number of disbursements"),
    ("target", "Target 2027", None, "GEL or loans", "EMPTY - enter your target. 2026 incl. Dec forecast: volume %s GEL, %s disbursements" % (f"{s(F['all']['amt'], Y12):,.0f}", f"{s(F['all']['disb'], Y12):,.0f}")),
    ("budget", "Fixed total marketing budget 2027", None, "GEL", "Used only in Budget mode. 2026 incl. Dec forecast: %s GEL" % f"{s(media, Y12) + s(nonm, Y12):,.0f}"),
    ("loan", "Average loan (revenue per disbursement)", round(base["loan"], 2), "GEL", "2026 Jan-Nov: disbursed amount / disbursements"),
    ("gp", "Gross profit per loan, % of loan", round(base["gp"], 4), "%", "Retail margin + installment markup, Sep-Nov 2026 (current pricing)"),
    ("cr", "Visit -> Application CR", round(base["cr"], 5), "%", "2026 Jan-Nov: applications / GA4 sessions"),
    ("ar", "Approval rate", round(base["ar"], 4), "%", "2026 Jan-Oct (mature cohorts): approvals / applications"),
    ("tu", "Take-up (approval -> disbursement)", round(base["tu"], 4), "%", "2026 Jan-Oct: disbursements / approvals"),
    ("newShare", "New clients' share of disbursements", round(base["newShare"], 4), "%", "2026 Jan-Nov (new = no earlier loan)"),
    ("cac", "Target CAC, media (GEL per new-client loan)", round(base["cac"], 2), "GEL", "2026 Jan-Nov: media spend / new-client disbursements"),
    ("paidShare", "Paid share of sessions", round(base["paidShare"], 4), "%", "2026 Jan-Nov GA4: Paid Social + Google paid groups / all sessions"),
    ("cps", "Media cost per paid session (CPS)", round(base["cps"], 4), "GEL", "2026 Jan-Nov: media spend / paid sessions"),
    ("nonMedia", "Non-media budget 2027 (year)", round(base["nonMedia"], 0), "GEL", "2026 incl. Dec forecast: agency, content, tools, events"),
]
NAME = {}
r = 5
for key, label, val, unit, note in INP:
    put(wi, r, 1, label)
    c = put(wi, r, 2, val, font=f_in, fill=fill_in)
    if unit == "%": c.number_format = PCT2 if key == "cr" else PCT
    elif unit in ("GEL", "GEL or loans"): c.number_format = GEL2 if key in ("cps", "loan", "cac") else GEL
    put(wi, r, 3, unit); put(wi, r, 4, note, font=f_note)
    NAME[key] = f"Inputs!$B${r}"
    r += 1
dv1 = DataValidation(type="list", formula1='"Target,Budget"', allow_blank=False); wi.add_data_validation(dv1); dv1.add(NAME["mode"].split("!")[1].replace("$", ""))
dv2 = DataValidation(type="list", formula1='"Volume,GP,Count"', allow_blank=False); wi.add_data_validation(dv2); dv2.add(NAME["ttype"].split("!")[1].replace("$", ""))
r += 1
put(wi, r, 1, "Seasonality coefficients (2026 disbursement index, average month = 1)", font=f_bold); r += 1
header(wi, r, ["Month", "Coefficient", "Weight", "Note"]); r += 1
SEAS0 = r
for i in range(12):
    put(wi, r, 1, MN[i].replace(" (F)", ""))
    put(wi, r, 2, round(disb_idx[i], 3), "0.00", f_in, fill_in)
    put(wi, r, 3, f"=B{r}/SUM($B${SEAS0}:$B${SEAS0 + 11})", PCT)
    put(wi, r, 4, "December 2026 = forecast" if i == 11 else "", font=f_note)
    r += 1
SEAS = (SEAS0, SEAS0 + 11)
r += 1
put(wi, r, 1, "Paid channels' media budget split (Oct-Nov 2026 spend mix)", font=f_bold); r += 1
header(wi, r, ["Channel", "Share", "", "Note"]); r += 1
m_on = s(D["spend"]["Meta Ads"], (9, 10)); g_on = s(D["spend"]["Google Ads"], (9, 10))
CH0 = r
for nm, v in (("Meta (paid social)", m_on / (m_on + g_on)), ("Google Ads", g_on / (m_on + g_on))):
    put(wi, r, 1, nm); put(wi, r, 2, round(v, 4), PCT, f_in, fill_in); put(wi, r, 4, "Oct-Nov 2026 platform spend", font=f_note); r += 1
wi.column_dimensions["A"].width = 46; wi.column_dimensions["B"].width = 16; wi.column_dimensions["C"].width = 18; wi.column_dimensions["D"].width = 90
wi.freeze_panes = "A5"

# ================= 2026 Funnel =================
wf = wb.create_sheet("2026 Funnel")
title(wf, "2026 Funnel by month - cohort view (applications by application month, status as of " + D["through"] + "); Dec = forecast (avg Oct+Nov)", 15)
header(wf, 3, ["Metric"] + MN + ["Jan-Nov", "2026 (Dec F)"])
FR = {}
rows = [("Sessions (GA4)", D["sessions"]), ("Users (GA4)", D["users"]), ("Paid sessions (GA4)", paid),
        ("Applications - all", F["all"]["apps"]), ("Applications - new", F["new"]["apps"]), ("Applications - repeat", F["repeat"]["apps"]),
        ("Approvals - all", F["all"]["appr"]), ("Approvals - new", F["new"]["appr"]), ("Approvals - repeat", F["repeat"]["appr"]),
        ("Disbursements - all", F["all"]["disb"]), ("Disbursements - new", F["new"]["disb"]), ("Disbursements - repeat", F["repeat"]["disb"]),
        ("Disbursed amount - all (GEL)", F["all"]["amt"]), ("Disbursed amount - new (GEL)", F["new"]["amt"]), ("Gross profit %, per loan", gp_pct)]
r = 4
for label, arr in rows:
    put(wf, r, 1, label)
    for i in range(12):
        c = put(wf, r, 2 + i, round(arr[i], 4 if label.startswith("Gross") else 0), PCT if label.startswith("Gross") else NUM, f_in)
        if i == 11: c.fill = fill_fc
    if label.startswith("Gross"):
        put(wf, r, 14, f"=SUMPRODUCT(B{r}:L{r},B{FR['Disbursed amount - all (GEL)']}:L{FR['Disbursed amount - all (GEL)']})/SUM(B{FR['Disbursed amount - all (GEL)']}:L{FR['Disbursed amount - all (GEL)']})", PCT)
        put(wf, r, 15, f"=SUMPRODUCT(B{r}:M{r},B{FR['Disbursed amount - all (GEL)']}:M{FR['Disbursed amount - all (GEL)']})/SUM(B{FR['Disbursed amount - all (GEL)']}:M{FR['Disbursed amount - all (GEL)']})", PCT)
    else:
        put(wf, r, 14, f"=SUM(B{r}:L{r})", NUM); put(wf, r, 15, f"=SUM(B{r}:M{r})", NUM)
    FR[label] = r; r += 1
r += 1
put(wf, r, 1, "Conversion rates (formulas)", font=f_bold, fill=fill_sub); r += 1
RATES = [("Visit -> Application (sessions)", "Applications - all", "Sessions (GA4)", PCT2), ("Visit -> Application (users)", "Applications - all", "Users (GA4)", PCT2),
         ("Application -> Approval - all", "Approvals - all", "Applications - all", PCT), ("Application -> Approval - new", "Approvals - new", "Applications - new", PCT),
         ("Application -> Approval - repeat", "Approvals - repeat", "Applications - repeat", PCT),
         ("Take-up - all", "Disbursements - all", "Approvals - all", PCT), ("Take-up - new", "Disbursements - new", "Approvals - new", PCT), ("Take-up - repeat", "Disbursements - repeat", "Approvals - repeat", PCT),
         ("End-to-end (disb / sessions)", "Disbursements - all", "Sessions (GA4)", PCT2), ("Average loan (GEL)", "Disbursed amount - all (GEL)", "Disbursements - all", GEL),
         ("Repeat share of disbursements", "Disbursements - repeat", "Disbursements - all", PCT)]
for label, num, den, fmt in RATES:
    put(wf, r, 1, label)
    for j in range(14):
        col = L(2 + j)
        put(wf, r, 2 + j, f"=IFERROR({col}{FR[num]}/{col}{FR[den]},0)", fmt)
    FR[label] = r; r += 1
wf.column_dimensions["A"].width = 36
for j in range(2, 16): wf.column_dimensions[L(j)].width = 11
wf.freeze_panes = "B4"
put(wf, r + 1, 1, "New client = no earlier Volta loan (matched by personal number since 2019); repeat = at least one earlier loan. Approval = underwriting approved or signed; disbursement = signed loan (CRM status 1/5/11). Single-payment sales excluded. Source: VoltaStoreDB + GA4.", font=f_note)

# ================= 2026 CAC =================
wc = wb.create_sheet("2026 CAC")
title(wc, "2026 marketing spend (GEL) and acquisition cost - media = platform spend (Meta/Google APIs, NBG rate) + outdoor + SMS; non-media = Oris marketing accounts", 15)
header(wc, 3, ["Category"] + MN + ["Jan-Nov", "2026 (Dec F)"])
CR_ = {}
r = 4
for grp, cats in (("Media", D["media"]), ("Non-media", D["nonMedia"])):
    put(wc, r, 1, grp, font=f_bold, fill=fill_sub); r += 1
    first = r
    for c in cats:
        put(wc, r, 1, c)
        for i in range(12):
            cell = put(wc, r, 2 + i, round(D["spend"][c][i], 0), GEL, f_in)
            if i == 11: cell.fill = fill_fc
        put(wc, r, 14, f"=SUM(B{r}:L{r})", GEL); put(wc, r, 15, f"=SUM(B{r}:M{r})", GEL)
        r += 1
    put(wc, r, 1, grp + " total", font=f_bold)
    for j in range(14):
        put(wc, r, 2 + j, f"=SUM({L(2 + j)}{first}:{L(2 + j)}{r - 1})", GEL, f_bold)
    CR_[grp] = r; r += 1
put(wc, r, 1, "Total marketing", font=f_bold, fill=fill_tot)
for j in range(14):
    put(wc, r, 2 + j, f"={L(2 + j)}{CR_['Media']}+{L(2 + j)}{CR_['Non-media']}", GEL, f_bold, fill_tot)
CR_["Total"] = r; r += 2
put(wc, r, 1, "Acquisition cost (formulas)", font=f_bold, fill=fill_sub); r += 1
FS = "'2026 Funnel'!"
CACR = [("CPS - media / paid session", "Media", "Paid sessions (GA4)", GEL2), ("Cost per session - media / all sessions", "Media", "Sessions (GA4)", GEL2),
        ("CPA - media / application", "Media", "Applications - all", GEL2), ("Cost per approval - media", "Media", "Approvals - all", GEL),
        ("CAC media - per new-client disbursement", "Media", "Disbursements - new", GEL), ("CAC media as % of new disbursed amount", "Media", "Disbursed amount - new (GEL)", PCT),
        ("CPA - total / application", "Total", "Applications - all", GEL2), ("Cost per approval - total", "Total", "Approvals - all", GEL),
        ("CAC total - per new-client disbursement", "Total", "Disbursements - new", GEL), ("CAC total as % of new disbursed amount", "Total", "Disbursed amount - new (GEL)", PCT),
        ("Blended cost per disbursement (new + repeat)", "Total", "Disbursements - all", GEL)]
for label, num, den, fmt in CACR:
    put(wc, r, 1, label)
    for j in range(14):
        col = L(2 + j)
        put(wc, r, 2 + j, f"=IFERROR({col}{CR_[num]}/{FS}{col}{FR[den]},0)", fmt, f_link if False else f_norm)
    CR_[label] = r; r += 1
put(wc, r, 1, "CAC total as % of new clients' gross profit")
gpr = FR["Gross profit %, per loan"]
for j in range(14):
    col = L(2 + j)
    put(wc, r, 2 + j, f"=IFERROR({col}{CR_['Total']}/({FS}{col}{FR['Disbursed amount - new (GEL)']}*{FS}{col}{gpr}),0)", PCT)
r += 2
put(wc, r, 1, "Channel CAC, Oct-Nov 2026 (UTM last click, new-client disbursements)", font=f_bold, fill=fill_sub); r += 1
header(wc, r, ["Channel", "Media spend Oct-Nov", "New-client loans", "CAC (media)", "Applications"]); r += 1
U = D["utmLast"]
for ch, sp in (("Meta (paid social)", "Meta Ads"), ("Google Ads", "Google Ads"), ("SEO / organic search", None), ("Organic social", None), ("Direct", None), ("Referral / partners", None), ("SMS / Email", None), ("No UTM", None)):
    if ch not in U: continue
    put(wc, r, 1, ch)
    put(wc, r, 2, round(s(D["spend"][sp], (9, 10))) if sp else 0, GEL, f_in)
    put(wc, r, 3, U[ch]["new"]["disb"], NUM, f_in)
    put(wc, r, 4, f"=IFERROR(B{r}/C{r},0)", GEL)
    put(wc, r, 5, U[ch]["new"]["apps"] + U[ch]["repeat"]["apps"], NUM, f_in)
    r += 1
wc.column_dimensions["A"].width = 44
for j in range(2, 16): wc.column_dimensions[L(j)].width = 11
wc.freeze_panes = "B4"

# ================= 2027 Plan =================
wp = wb.create_sheet("2027 Plan")
title(wp, "2027 plan - backwards from the target (Target mode) or forward from the budget (Budget mode); all cells are formulas", 15)
I = NAME
header(wp, 3, ["Step", "Value", "Formula"])
P = {}
plan = [
    ("disb_t", "Disbursements needed for the target", f'=IF({I["target"]}="",0,IF({I["ttype"]}="Count",{I["target"]},IF({I["ttype"]}="GP",{I["target"]}/({I["loan"]}*{I["gp"]}),{I["target"]}/{I["loan"]})))', NUM, "target / revenue per disbursement"),
    ("disb_b", "Disbursements the fixed budget buys", f'=IF({I["budget"]}="",0,MAX(0,{I["budget"]}-{I["nonMedia"]})/{I["cac"]}/{I["newShare"]})', NUM, "(budget - non-media) / CAC / new share"),
    ("disb", "Disbursements (used)", f'=IF({I["mode"]}="Budget",B5,B4)', NUM, "by Mode"),
    ("new", "  of which new clients", "=B6*" + I["newShare"], NUM, "x new share"),
    ("rep", "  of which repeat clients", "=B6-B7", NUM, ""),
    ("appr", "Approvals", "=IFERROR(B6/" + I["tu"] + ",0)", NUM, "disbursements / take-up"),
    ("apps", "Applications", "=IFERROR(B9/" + I["ar"] + ",0)", NUM, "approvals / approval rate"),
    ("sess", "Sessions needed", "=IFERROR(B10/" + I["cr"] + ",0)", NUM, "applications / visit->application CR"),
    ("paid", "Paid sessions", "=B11*" + I["paidShare"], NUM, "sessions x paid share"),
    ("m_cac", "Media budget = new clients x CAC", "=B7*" + I["cac"], GEL, "main method"),
    ("m_cps", "Check: paid sessions x CPS", "=B12*" + I["cps"], GEL, "should be close to the line above"),
    ("gap", "Check gap", "=IFERROR(B14/B13-1,0)", PCT, "within +/-10% = consistent"),
    ("nonm", "Non-media budget", "=" + I["nonMedia"], GEL, "input"),
    ("tot", "TOTAL marketing budget", "=B13+B16", GEL, "media + non-media"),
    ("vol", "Disbursed volume", "=B6*" + I["loan"], GEL, "disbursements x average loan"),
    ("gpv", "Gross profit", "=B18*" + I["gp"], GEL, "volume x GP %"),
    ("cact", "Total CAC (per new client)", "=IFERROR(B17/B7,0)", GEL, "total budget / new clients"),
    ("pctv", "Marketing as % of volume", "=IFERROR(B17/B18,0)", PCT, ""),
    ("req_cac", "Budget mode: CAC needed to hit the target", f'=IFERROR(MAX(0,{I["budget"]}-{I["nonMedia"]})/(B4*{I["newShare"]}),0)', GEL, "media budget / target's new clients"),
    ("req_cr", "Budget mode: visit->application CR needed (same CAC & traffic)", f'=IFERROR((B4/{I["tu"]}/{I["ar"]})/B11,0)', PCT2, "target's applications / sessions the budget buys"),
]
r = 4
for key, label, f, fmt, note in plan:
    put(wp, r, 1, label, font=f_bold if key in ("disb", "tot") else f_norm)
    put(wp, r, 2, f, fmt, f_bold if key in ("disb", "tot") else f_norm, fill_tot if key == "tot" else None)
    put(wp, r, 3, note, font=f_note)
    P[key] = r; r += 1
assert P["disb"] == 6 and P["new"] == 7 and P["appr"] == 9 and P["apps"] == 10 and P["sess"] == 11 and P["paid"] == 12 and P["m_cac"] == 13 and P["m_cps"] == 14 and P["nonm"] == 16 and P["tot"] == 17 and P["vol"] == 18
r += 1
put(wp, r, 1, "2027 by month (seasonality from Inputs)", font=f_bold, fill=fill_sub); r += 1
header(wp, r, ["Item"] + [m.replace(" (F)", "") for m in MN] + ["Total"]); r += 1
MROWS = [("Sessions", P["sess"]), ("Paid sessions", P["paid"]), ("Applications", P["apps"]), ("Approvals", P["appr"]), ("Disbursements", P["disb"]), ("  new clients", P["new"]), ("Disbursed volume", P["vol"]), ("Media budget", P["m_cac"])]
for label, src in MROWS:
    put(wp, r, 1, label)
    for i in range(12):
        put(wp, r, 2 + i, f"=$B${src}*Inputs!$C${SEAS[0] + i}", GEL if "budget" in label or "volume" in label else NUM)
    put(wp, r, 14, f"=SUM(B{r}:M{r})", GEL if "budget" in label or "volume" in label else NUM)
    r += 1
put(wp, r, 1, "Non-media (flat)")
for i in range(12): put(wp, r, 2 + i, f"=$B${P['nonm']}/12", GEL)
put(wp, r, 14, f"=SUM(B{r}:M{r})", GEL); r += 1
put(wp, r, 1, "Total budget", font=f_bold, fill=fill_tot)
for i in range(13): put(wp, r, 2 + i, f"={L(2 + i)}{r - 2}+{L(2 + i)}{r - 1}", GEL, f_bold, fill_tot)
r += 2
put(wp, r, 1, "2027 by channel (Oct-Nov 2026 shares: sessions GA4, applications & new loans UTM last click)", font=f_bold, fill=fill_sub); r += 1
header(wp, r, ["Channel", "Budget share", "Media budget", "Session share", "Sessions", "Application share", "Applications", "New-loan share", "New-client loans", "CAC (media)"]); r += 1
GA_MAP = {"Paid Social": "Meta (paid social)"}
chs = ["Meta (paid social)", "Google Ads", "SEO / organic search", "Organic social", "Direct", "Referral / partners", "SMS / Email", "Other / unassigned"]
key = lambda c: "Other / unassigned" if c in ("No UTM", "Other / unassigned") else c
sS = {c: 0 for c in chs}; sA = {c: 0 for c in chs}; sN = {c: 0 for c in chs}
for c, arr in D["gaCh"].items(): sS[key(c)] += s(arr, (9, 10))
for c, u in D["utmLast"].items(): sA[key(c)] += u["new"]["apps"] + u["repeat"]["apps"]; sN[key(c)] += u["new"]["disb"]
tS, tA, tN = sum(sS.values()), sum(sA.values()), sum(sN.values())
c0 = r
for c in chs:
    put(wp, r, 1, c)
    if c == "Meta (paid social)": put(wp, r, 2, f"=Inputs!$B${CH0}", PCT, f_link)
    elif c == "Google Ads": put(wp, r, 2, f"=Inputs!$B${CH0 + 1}", PCT, f_link)
    else: put(wp, r, 2, 0, PCT)
    put(wp, r, 3, f"=$B${P['m_cac']}*B{r}/SUM($B${c0}:$B${c0 + len(chs) - 1})", GEL)
    put(wp, r, 4, round(sS[c] / tS, 4), PCT, f_in); put(wp, r, 5, f"=$B${P['sess']}*D{r}", NUM)
    put(wp, r, 6, round(sA[c] / tA, 4), PCT, f_in); put(wp, r, 7, f"=$B${P['apps']}*F{r}", NUM)
    put(wp, r, 8, round(sN[c] / tN, 4), PCT, f_in); put(wp, r, 9, f"=$B${P['new']}*H{r}", NUM)
    put(wp, r, 10, f"=IFERROR(C{r}/I{r},0)", GEL)
    r += 1
put(wp, r, 1, "Total", font=f_bold, fill=fill_tot)
for col, fmt in ((2, PCT), (3, GEL), (4, PCT), (5, NUM), (6, PCT), (7, NUM), (8, PCT), (9, NUM)):
    put(wp, r, col, f"=SUM({L(col)}{c0}:{L(col)}{r - 1})", fmt, f_bold, fill_tot)
put(wp, r, 10, f"=IFERROR(C{r}/I{r},0)", GEL, f_bold, fill_tot)
r += 2
put(wp, r, 1, "Sensitivity: total budget (CAC method) and media via sessions x CPS when one input moves +/-10%", font=f_bold, fill=fill_sub); r += 1
header(wp, r, ["Input", "Total budget -10%", "Total budget +10%", "Media via CPS -10%", "Media via CPS +10%"]); r += 1
# closed forms of the chain so every cell is a formula on Inputs
DISB = f'IF({I["mode"]}="Budget",$B$5,$B$4)'
def chain(cr="1", ar="1", tu="1", loan="1", ns="1", cac="1", ps="1", cps="1"):
    disb_t = f'IF({I["target"]}="",0,IF({I["ttype"]}="Count",{I["target"]},IF({I["ttype"]}="GP",{I["target"]}/({I["loan"]}*{loan}*{I["gp"]}),{I["target"]}/({I["loan"]}*{loan}))))'
    tot = f'({disb_t})*{I["newShare"]}*{ns}*{I["cac"]}*{cac}+{I["nonMedia"]}'
    cpsv = f'({disb_t})/({I["tu"]}*{tu})/({I["ar"]}*{ar})/({I["cr"]}*{cr})*{I["paidShare"]}*{ps}*{I["cps"]}*{cps}'
    return tot, cpsv
for label, k in (("Visit -> application CR", "cr"), ("Approval rate", "ar"), ("Take-up", "tu"), ("Average loan", "loan"), ("New clients' share", "ns"), ("CAC", "cac"), ("Paid share of sessions", "ps"), ("Cost per paid session", "cps")):
    put(wp, r, 1, label)
    lo = chain(**{k: "0.9"}); hi = chain(**{k: "1.1"})
    put(wp, r, 2, "=" + lo[0], GEL); put(wp, r, 3, "=" + hi[0], GEL); put(wp, r, 4, "=" + lo[1], GEL); put(wp, r, 5, "=" + hi[1], GEL)
    r += 1
put(wp, r, 1, "(Sensitivity uses the Target-mode chain.)", font=f_note)
wp.column_dimensions["A"].width = 58; wp.column_dimensions["B"].width = 17; wp.column_dimensions["C"].width = 17
for j in range(4, 15): wp.column_dimensions[L(j)].width = 13

# ================= Scenarios =================
wsn = wb.create_sheet("Scenarios")
title(wsn, "Scenarios for the target on the Inputs sheet (other inputs as on Inputs)", 5)
recent = (8, 9, 10); R3 = (7, 8, 9)
SC = [
    ("Conservative", s(F["all"]["apps"], recent) / s(D["sessions"], recent), s(F["all"]["appr"], R3) / s(F["all"]["apps"], R3), s(F["all"]["disb"], R3) / s(F["all"]["appr"], R3), s(media, recent) / s(F["new"]["disb"], recent) * 1.1, s(F["all"]["amt"], recent) / s(F["all"]["disb"], recent),
     "Today's run-rate carried into 2027: conversion and approval as in the last mature months (after the new scoring), CAC = Sep-Nov level +10%, average loan as in Sep-Nov (smaller tickets)."),
    ("Base", base["cr"], base["ar"], base["tu"], base["cac"], base["loan"], "2026 full-year actuals (approval / take-up on the mature months Jan-Oct)."),
    ("Ambitious", base["cr"] * 1.15, base["ar"] * 1.10, min(0.95, base["tu"] + 0.05), base["cac"] * 0.85, base["loan"],
     "Site/form optimization + on-site eligibility pre-check (+15% CR), scoring tuned (+10% approval), faster signing (+5 pp take-up), budget shifted Google -> Meta and retention (-15% CAC)."),
]
header(wsn, 3, ["Item", "Conservative", "Base", "Ambitious"])
labels = [("Visit -> Application CR", PCT2), ("Approval rate", PCT), ("Take-up", PCT), ("CAC, media (GEL)", GEL), ("Average loan (GEL)", GEL)]
for k, (lab, fmt) in enumerate(labels):
    put(wsn, 4 + k, 1, lab)
    for j, scn in enumerate(SC):
        put(wsn, 4 + k, 2 + j, round(scn[1 + k], 5), fmt, f_in, fill_in)
put(wsn, 9, 1, "Rationale")
for j, scn in enumerate(SC):
    c = put(wsn, 9, 2 + j, scn[6], font=f_note); c.alignment = Alignment(wrap_text=True, vertical="top")
wsn.row_dimensions[9].height = 90
res = [("Disbursements", f'=IF({I["target"]}="",0,IF({I["ttype"]}="Count",{I["target"]},IF({I["ttype"]}="GP",{I["target"]}/({{c}}8*{I["gp"]}),{I["target"]}/{{c}}8)))', NUM),
       ("New-client loans", "={c}11*" + I["newShare"], NUM), ("Approvals", "=IFERROR({c}11/{c}6,0)", NUM), ("Applications", "=IFERROR({c}13/{c}5,0)", NUM),
       ("Sessions", "=IFERROR({c}14/{c}4,0)", NUM), ("Media budget", "={c}12*{c}7", GEL), ("Total budget", "={c}16+" + I["nonMedia"], GEL),
       ("Disbursed volume", "={c}11*{c}8", GEL), ("Total CAC", "=IFERROR({c}17/{c}12,0)", GEL)]
for k, (lab, f, fmt) in enumerate(res):
    rr = 11 + k
    put(wsn, rr, 1, lab, font=f_bold if lab == "Total budget" else f_norm)
    for j in range(3):
        col = L(2 + j)
        put(wsn, rr, 2 + j, f.replace("{c}", col).replace("{{c}}", col), fmt, f_bold if lab == "Total budget" else f_norm, fill_tot if lab == "Total budget" else None)
wsn.column_dimensions["A"].width = 30
for j in "BCD": wsn.column_dimensions[j].width = 34

wb.calculation.fullCalcOnLoad = True
wb.save(OUT)
print("saved", OUT, os.path.getsize(OUT))
