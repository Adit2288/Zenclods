# Member 4 · SOS, national analytics and Zencolds Prime

Four tables store alerts, the response timeline, planning results and assistant intent counts. Review Alerts, Planning, Assistant, analytics/estimate.py and web/src/modules/Safety.jsx.

- Send an SOS using device permission or a landmark and coordinates. Requests route to the nearest configured station. Officers receive in-app notifications through polling while logged in. A duplicate key cannot create a second alert. Failed submissions can be retried manually while this screen remains open. No background service runs after closing it.
- Walk the alert from OPEN to ACCEPTED, RESPONDING and CLOSED. The citizen can cancel an active request. Row locks protect concurrent changes. No public emergency service is contacted.
- National insights uses a Python distance-weighted nearest-neighbor model. Set PYTHON_BIN in .env to your Python executable if python is unavailable. No pip packages are required. It needs 30 earlier crime reports spanning two stations in one district. General diaries are excluded. Month, weekday, hour and user-reported weather determine similarity, including ties. The output is a station's estimated share of similar district reports, not an absolute probability of crime. The map shows the latest estimate per station. It is unvalidated for operational use.

## Zencolds Prime

Sign in as a citizen and select **Zencolds Prime**. The menu under the message box shows which mode is active. Enter sends a message and Shift+Enter adds a line. **New chat** clears the thread and turns off cloud mode.

### Local AI on Windows

1. Install [Ollama for Windows](https://ollama.com/download/windows) on the machine running Spring Boot and start Ollama.
2. In a new PowerShell terminal run `ollama pull qwen3:1.7b`. Verify the exact name with `ollama list`.
3. Reload Zenclods. Prime checks the local Ollama service on port 11434 and selects **Local AI** when the model is installed. To reconnect, open the mode menu, press **Check connection** and select **Local AI**. First generation can take a while.
4. Ask “Explain what a general diary is in two sentences.” Follow up with “Say that in Bangla.” A model response has a **Local AI** label. Review answers for mistakes.

The default local mode needs no API key or new environment settings. For another locally installed compatible chat model, set PRIME_LOCAL_MODEL to its exact tag in the server .env and restart Spring Boot. An empty value disables local detection. The loopback address always refers to the backend host. A Railway deployment cannot use an Ollama service on a developer's laptop through this address.

### Built-in help and optional cloud mode

Tracking, drafts and price calculations work without a model. These tasks use application logic and database lookups. The chat can open the existing review forms. It cannot submit a filing, update an investigation, send an SOS or contact public services. A failed model request shows a notice and falls back to built-in help.

For an optional hosted model, configure LLM_URL with a complete HTTPS endpoint compatible with Chat Completions, LLM_MODEL with the provider's model name and LLM_KEY with a server-side key. Restart Spring Boot. The citizen must select **Use cloud AI**. Verify the provider and its data terms before enabling it. Keep keys out of Git and frontend code. A configured provider can charge for requests.

The application keeps up to 40 exchanges in browser memory while the signed-in citizen navigates. Refreshing or signing out clears that memory. Only the intent, citizen ID and timestamp go to the assistant activity table. Model requests include the current question, task type and up to four recent chat pairs from the same model mode. Prime does not automatically forward database results or draft fields. The private-data check is a heuristic. Keep names, precise locations, NIDs, passwords, tracking numbers and private complaint details out of model conversations.

### Quick checks

- Ask “What is my complaint status?” and open a case. Check its ID and phase against your own report. A second citizen should have no access to it.
- Send “Shop charged 240, MRP 190”, then “Actually I paid 260”. Check the difference changes from ৳50 to ৳70. **Review draft** should carry 260 and 190 to the price step. No filing is submitted by the chat.
- Try “I lost my wallet” followed by “Near the bus stop”. Verify that both lines reach the general diary form.
- Send “Barcode” followed by a barcode from the administrator's catalog. This is the project catalog. It cannot confirm certification or official prices.
- For automated checks, run `python tests/verify.py --isolated` only against a fresh disposable server database. It creates test accounts and reports.
