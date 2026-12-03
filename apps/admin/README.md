# Staff panel

Use Node.js 22.12+ or 24 LTS. From this directory run `npm ci` and `npm run build`. Then start the API with the DulceTradicion.Api launch profile (F5 in Visual Studio). Open https://localhost:58785/admin/. For frontend edits run `npm run dev` in another terminal and refresh the browser after a rebuild.

Vite writes the panel into the API's wwwroot/admin directory. Build the frontend before publishing the API so the published output contains the panel. Both use the same HTTPS origin and the browser manages the session cookie. Development account setup is documented in the root README.
# UX/UI review

Use the [screen review criteria](../../docs/UX-UI-QUALITY.md) for each new or changed screen.
