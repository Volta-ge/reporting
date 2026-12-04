import sys, json
sys.path.insert(0, r"C:\Users\Lenovo\Desktop\Volta_Waybills")
import config, pymysql
c = pymysql.connect(host=config.GIA_DB_HOST, port=int(getattr(config,'GIA_DB_PORT',3306)), user=config.GIA_DB_USER, password=config.GIA_DB_PASS, database=config.GIA_DB_NAME, charset='utf8mb4', read_timeout=600)
def q(sql, args=None):
    cur = c.cursor(); cur.execute(sql, args); cols=[d[0] for d in cur.description]; return cols, cur.fetchall()
if __name__ == "__main__":
    sql = open(sys.argv[1], encoding='utf-8').read() if sys.argv[1].endswith('.sql') else sys.argv[1]
    for stmt in [s for s in sql.split(';;') if s.strip()]:
        cols, rows = q(stmt)
        print('\t'.join(cols))
        for r in rows: print('\t'.join('' if v is None else str(v) for v in r))
        print('---')
