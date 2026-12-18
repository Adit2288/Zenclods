-- Current vs previous price without rewriting prior complaint amounts.
SELECT barcode,mrp,LAG(mrp) OVER(PARTITION BY barcode ORDER BY id) AS previous_mrp FROM price_version;
SELECT d.name,f.phase,COUNT(*) AS filings,SUM(GREATEST(p.paid-p.mrp,0)) AS excess,
       SUM(p.fine) AS fines,SUM(p.reward) AS rewards
FROM complaint p JOIN filing f ON p.ref=f.ref JOIN district d ON f.district_id=d.id
GROUP BY d.id,d.name,f.phase;
