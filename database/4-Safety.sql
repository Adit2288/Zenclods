-- Average time to first acceptance among accepted alerts only.
WITH responses AS (
 SELECT ref,MIN(happened_at) AS accepted FROM alert_event WHERE phase='ACCEPTED' GROUP BY ref
)
SELECT a.station_id,COUNT(*) AS accepted_count,
 AVG(TIMESTAMPDIFF(SECOND,a.created_at,r.accepted)) AS mean_seconds
FROM alert a JOIN responses r ON a.ref=r.ref GROUP BY a.station_id;
SELECT station_id,target_hour,weather,sample_size,score FROM forecast ORDER BY id DESC LIMIT 30;
SELECT intent,COUNT(*) AS requests FROM assistant_activity GROUP BY intent;
