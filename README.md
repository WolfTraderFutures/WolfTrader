# Wolf Trader Bradley Barometer V9 — server edition

1. Extract the ZIP. In your **private** GitHub repository, upload all six files at the root and commit. (README can replace the starter README.)
2. In Render create/configure a **Web Service** connected to that repository. Runtime: Node. Build command: npm install. Start command: npm start. Root directory: blank. Instance: Free if available.
3. Add environment variable ACCESS_PASSWORD with a strong private password (at least 12 characters). Do NOT put the password in GitHub.
4. Deploy. Open the service's HTTPS URL. Username: wolftrader. Password: the value you set in Render.
5. Optional health check path: /health.

The browser receives chart data and display controls, not the calculation-engine source.
The shared password is for private testing, not production subscriber accounts.
The server requires a password and will not start without one. Free instances may sleep.
To test locally: set ACCESS_PASSWORD in your environment, run npm start, then open http://localhost:3000.
