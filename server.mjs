import { accessSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';

const distDirectory = fileURLToPath(new URL('./dist/', import.meta.url));
const appShell = fileURLToPath(new URL('./dist/index.html', import.meta.url));
const port = Number(process.env.PORT ?? 3000);

accessSync(appShell, constants.R_OK);

const app = express();
app.disable('x-powered-by');

app.get('/healthz', (_request, response) => {
  response.type('text').send('ok');
});

app.use(express.static(distDirectory, { index: false, redirect: false }));

// Only frontend routes receive the SPA shell. Missing assets and API paths return 404.
const frontendRoutes =
  /^\/(?:login|signup|forgot-password|app|home|screener|corporate-actions|watchlist|account|membership(?:\/checkout)?|headquarter|stocks\/[a-z0-9_-]+)?\/?$/i;
app.get(frontendRoutes, (_request, response) => {
  response.sendFile(appShell);
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Deschart frontend listening on port ${port}`);
});
