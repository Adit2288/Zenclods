-- Directory coverage and staffing. LEFT JOIN retains districts without officers.
SELECT d.name, COUNT(DISTINCT s.id) AS stations,
       COUNT(DISTINCT CASE WHEN a.user_role='POLICE' THEN a.id END) AS police,
       COUNT(DISTINCT CASE WHEN a.user_role='DNCRP' THEN a.id END) AS consumer_officers
FROM district d LEFT JOIN station s ON s.district_id=d.id
LEFT JOIN account a ON a.district_id=d.id
GROUP BY d.id,d.name ORDER BY d.name;
SELECT user_role,nid_status, COUNT(*) AS accounts FROM account GROUP BY user_role,nid_status;
