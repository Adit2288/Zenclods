# Police case assignment

Dispatch still chooses the nearest configured station and assigns an available police officer automatically. If no eligible officer is registered, a case remains in the station queue.

An administrator can open Crime & GD, choose a report, select an investigating officer from the assigned station, and save or change the assignment. Eligible officers are sorted by active workload. Add police users through Accounts by assigning the POLICE role and corresponding station to a registered user. The assignment API is administrator-only and validates the role, station and open-case status on the server.

Police users see My cases by default and can switch to Station queue. Existing same-station read access stays intact. Only the assigned officer or an administrator can advance an assigned police case from SUBMITTED to INVESTIGATING to RESOLVED. The acting administrator does not replace the assigned officer. The assigned officer must still belong to the station. Resolved cases cannot be reassigned. Assignment and status actions appear in the case timeline and audit log. Citizens can see updates for their own cases; the application does not send external notifications.

No new schema migration is required. Existing data and automatic dispatch are preserved. Priority, station transfers and additional case states are outside this update.

After applying the patch, stop the existing Spring Boot process and restart it with the same database as before. Vite reloads the frontend. Review the existing Crime Map and open a test GD. Do not run tests against a production database.
