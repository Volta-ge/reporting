WITH ad AS (SELECT order_id, MAX(CASE WHEN field_code='personal_ID' AND field_value<>'' THEN field_value END) pid FROM volta_application_data WHERE field_code='personal_ID' GROUP BY order_id),
ln AS (SELECT o.id, o.created_at, o.base_grand_total amt,
    COALESCE(ad.pid, NULLIF(c.id_number,''), CONCAT('c',o.customer_id), CONCAT('o',o.id)) ident
  FROM orders o LEFT JOIN ad ON ad.order_id=o.id LEFT JOIN customers c ON c.id=o.customer_id
  WHERE (o.crm_order_status IN (1,5,11) OR (o.crm_close_type IS NOT NULL AND o.crm_order_status<>18))),
f AS (SELECT ident, MIN(created_at) first_at FROM ln GROUP BY ident)
SELECT YEAR(f.first_at) y, COUNT(DISTINCT f.ident) customers,
  SUM(ln.created_at < f.first_at + INTERVAL 365 DAY) loans_12m, SUM(ln.created_at < f.first_at + INTERVAL 730 DAY) loans_24m, COUNT(ln.id) loans_all,
  ROUND(SUM(CASE WHEN ln.created_at < f.first_at + INTERVAL 730 DAY THEN ln.amt END)) amt_24m,
  COUNT(DISTINCT CASE WHEN ln.created_at > f.first_at AND ln.created_at < f.first_at + INTERVAL 730 DAY THEN f.ident END) came_back_24m
FROM f JOIN ln ON ln.ident=f.ident GROUP BY 1 ORDER BY 1
