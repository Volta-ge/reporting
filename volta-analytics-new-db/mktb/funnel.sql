WITH ad AS (SELECT order_id,
    MAX(CASE WHEN field_code='personal_ID' AND field_value<>'' THEN field_value END) pid,
    MAX(CASE WHEN field_code='about_us_source' THEN field_value END) src
  FROM volta_application_data WHERE field_code IN ('personal_ID','about_us_source') GROUP BY order_id),
app0 AS (SELECT o.id, o.created_at, o.crm_order_status st, o.crm_close_type ct, COALESCE(o.crm_underwriter_status_id,0) uw,
    o.base_grand_total amt,
    COALESCE(ad.pid, NULLIF(c.id_number,''), CONCAT('c',o.customer_id), CONCAT('e',NULLIF(o.customer_email,'')), CONCAT('o',o.id)) ident,
    (o.crm_order_status IN (5,99) OR o.crm_close_type IS NOT NULL OR (o.crm_active=1 AND o.crm_order_status<>4)) loan,
    CASE WHEN ad.src IN ('Facebook','Instagram','TikTok','Google') THEN ad.src WHEN ad.src='მეგობრის / ახლობლის რეკომენდაციით' THEN 'Recommendation'
         WHEN ad.src='ადრეც ვსარგებლობდი ვოლტას განვადებით' THEN 'Used Volta before' WHEN ad.src='გარე სარეკლამო ბანერით' THEN 'Outdoor banner'
         WHEN ad.src IS NOT NULL AND ad.src<>'' THEN 'Other' ELSE '' END src
  FROM orders o LEFT JOIN ad ON ad.order_id=o.id LEFT JOIN customers c ON c.id=o.customer_id),
ci AS (SELECT installment_id, MAX(about_us_source) cis FROM crm_call_interviews WHERE about_us_source IS NOT NULL AND about_us_source<>'' GROUP BY installment_id),
app AS (SELECT a.*, ROW_NUMBER() OVER (PARTITION BY ident ORDER BY created_at, id) rn,
    COALESCE(SUM(loan) OVER (PARTITION BY ident ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior_loans,
    LAG(created_at) OVER (PARTITION BY ident ORDER BY created_at, id) prev_at
  FROM app0 a)
SELECT DATE_FORMAT(a.created_at,'%Y-%m') m,
  CASE WHEN a.prior_loans>0 THEN 'repeat' WHEN a.rn=1 THEN 'new' ELSE 'reapply' END nr,
  COALESCE(u.last_channel,'') lch, COALESCE(u.first_channel,'') fch, COALESCE(u.confidence,'') conf, a.src,
  (a.st=99) single,
  (a.uw=16 OR a.st IN (1,5,11)) appr,
  (a.st IN (1,5,11)) signed,
  (a.ct IS NOT NULL AND a.st NOT IN (1,5,11,99)) closed_other,
  COALESCE(ci.cis,'') cis, (a.prev_at IS NOT NULL AND a.prev_at > a.created_at - INTERVAL 7 DAY) dup7,
  COUNT(*) n, ROUND(SUM(CASE WHEN a.st IN (1,5,11) THEN a.amt ELSE 0 END),2) signed_amt
FROM app a LEFT JOIN ci ON ci.installment_id=a.id LEFT JOIN utm_conversions u ON u.conversion_type='order' AND u.conversion_id=a.id
WHERE a.created_at >= '2026-01-01' AND a.created_at < LEAST(CURDATE(), DATE('2027-01-01'))
GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12 ORDER BY 1
