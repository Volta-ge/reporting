# GA4 sessions/users by month x default channel group, Meta + Google Ads monthly spend (USD), NBG USD rates.
# Credentials stay in D:\all\volta\Marketing\Meta_Google Ads (read in place, never copied).
import os, sys, json, datetime, collections, requests
from google.oauth2 import service_account
from google.analytics.data_v1beta import BetaAnalyticsDataClient
from google.analytics.data_v1beta.types import RunReportRequest, DateRange, Metric, Dimension

CREDS_DIR = r"D:\all\volta\Marketing\Meta_Google Ads"
SA_JSON = os.path.join(CREDS_DIR, "volta-508613-05bed07fa6d8.json")
GA4 = "369140604"
OUT = os.path.dirname(os.path.abspath(__file__))
END = min(datetime.date.today() - datetime.timedelta(days=1), datetime.date(2026, 12, 31)).isoformat()  # the tab covers 2026 only

creds = service_account.Credentials.from_service_account_file(SA_JSON, scopes=["https://www.googleapis.com/auth/analytics.readonly"])
cl = BetaAnalyticsDataClient(credentials=creds)
res = {}
for key, dim in (("ga4_channel", "sessionDefaultChannelGroup"), ("ga4_source", "sessionSourceMedium")):
    r = cl.run_report(RunReportRequest(property=f"properties/{GA4}", dimensions=[Dimension(name="yearMonth"), Dimension(name=dim)],
        metrics=[Metric(name="sessions"), Metric(name="totalUsers"), Metric(name="engagedSessions"), Metric(name="keyEvents")],
        date_ranges=[DateRange(start_date="2026-01-01", end_date=END)], limit=100000))
    rows = [[x.value for x in row.dimension_values] + [float(x.value) for x in row.metric_values] for row in r.rows]
    if key == "ga4_source":  # keep the top sources only
        tot = collections.Counter(); [tot.update({rw[1]: rw[2]}) for rw in rows]
        top = {k for k, _ in tot.most_common(25)}
        rows = [rw for rw in rows if rw[1] in top]
    res[key] = rows
r = cl.run_report(RunReportRequest(property=f"properties/{GA4}", dimensions=[Dimension(name="yearMonth")],
    metrics=[Metric(name="sessions"), Metric(name="totalUsers"), Metric(name="newUsers")],
    date_ranges=[DateRange(start_date="2026-01-01", end_date=END)]))
res["ga4_month"] = [[row.dimension_values[0].value] + [float(x.value) for x in row.metric_values] for row in r.rows]
res["end"] = END

# NBG official USD rate, one per day (the API takes a date and returns that day's rate)
rates = {}
d = datetime.date(2026, 1, 1)
sess = requests.Session()
while d.isoformat() <= END:
    try:
        j = sess.get("https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/", params={"currencies": "USD", "date": d.isoformat()}, timeout=20).json()
        rates[d.isoformat()] = j[0]["currencies"][0]["rate"]
    except Exception as e:
        print("rate fail", d, e)
    d += datetime.timedelta(days=1)
res["usd_rates"] = rates
json.dump(res, open(os.path.join(OUT, "ext.json"), "w", encoding="utf-8"), ensure_ascii=False)
print({k: (len(v) if isinstance(v, (list, dict)) else v) for k, v in res.items()})
