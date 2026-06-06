Driver Telemetry Realtime Relay — Render Upload Files

Upload these files to a GitHub repository:

- server.js
- package.json
- README.md

Render settings:

Service type:
Web Service

Runtime:
Node

Build Command:
npm install

Start Command:
npm start

After Render deploys, open the Render URL. If your Render URL is:

https://your-service-name.onrender.com

Then the WebSocket URL you enter in BOTH the phone logger and the dashboard is:

wss://your-service-name.onrender.com

Use the same Room ID in both pages, for example:

steven-test

Test page:
https://your-service-name.onrender.com/health
