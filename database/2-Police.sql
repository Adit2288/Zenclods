-- Open assignment load including officers who have no active cases.
SELECT s.name,a.id AS officer,COUNT(f.ref) AS open_filings
FROM account a JOIN station s ON a.station_id=s.id
LEFT JOIN filing f ON f.officer_id=a.id AND f.phase<>'RESOLVED' AND f.kind IN ('CR','GD')
WHERE a.user_role='POLICE' GROUP BY s.id,s.name,a.id ORDER BY open_filings,a.id;
SELECT category, DATE(occurred_at) AS incident_day,COUNT(*) AS reports
FROM incident GROUP BY category,DATE(occurred_at) ORDER BY incident_day DESC;
