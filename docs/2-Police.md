# Member 2 · Crime reports and general diaries

Four tables separate the common filing, incident location and time, evidence bytes and investigation timeline. Dispatch chooses a nearby station by Haversine distance. Within that station a database lock protects the least-loaded officer selection. With no officer, the record stays in the station queue.

- Trace Dispatch and Filings to web/src/Reports.jsx and web/src/modules/Police.jsx. The wizard and the protected thread can be reused for another filing type.
- File a GD with a PDF or image and show it on the officer's map. Compare station filters and inspect the history as an administrator. Map tiles require internet access and share requested areas with the tile provider.
- Open the filing as a different citizen. Expect 404, including on the attachment endpoint. Only officers can move a crime record from SUBMITTED to INVESTIGATING and then RESOLVED.
- The density layer shows overlapping recorded incident locations. Filter by category, station, district and date. It is descriptive, with no official jurisdiction guarantees.
