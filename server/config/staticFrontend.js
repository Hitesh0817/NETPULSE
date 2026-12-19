import fs from 'fs';
import path from 'path';
import express from 'express';

export function hasProductionBuild(distDir) {
  return fs.existsSync(path.join(distDir, 'index.html'));
}

export function mountProductionFrontend(app, { distDir }) {
  const indexHtml = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtml)) {
    throw new Error(
      `Production build missing: "${indexHtml}" not found. Run "npm run build" before starting the production server.`
    );
  }

  app.use(
    express.static(distDir, {
      index: false,
      maxAge: '1y',
      setHeaders(res, filePath) {
        if (filePath.endsWith(`${path.sep}index.html`)) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    })
  );

  // Never serve SPA index.html for missing versioned asset chunks or copied static assets
  app.use(['/assets', '/src/assets'], (_req, res) => {
    res.status(404).end();
  });

  // Serve SPA shell only on non-API routes
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.sendFile(indexHtml);
  });
}
