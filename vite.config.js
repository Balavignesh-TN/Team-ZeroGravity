import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'serve-data-directory',
      configureServer(server) {
        server.middlewares.use('/data', (req, res, next) => {
          const cleanUrl = req.url.split('?')[0];
          const filePath = path.join(process.cwd(), 'data', decodeURIComponent(cleanUrl));
          if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            res.setHeader('Content-Type', 'application/json');
            fs.createReadStream(filePath).pipe(res);
            return;
          }
          next();
        });
      },
      closeBundle() {
        const distData = path.join(process.cwd(), 'dist', 'data');
        const srcData = path.join(process.cwd(), 'data');
        if (fs.existsSync(srcData)) {
          fs.mkdirSync(distData, { recursive: true });
          for (const file of fs.readdirSync(srcData)) {
            const srcFile = path.join(srcData, file);
            if (fs.statSync(srcFile).isFile()) {
              fs.copyFileSync(srcFile, path.join(distData, file));
            }
          }
        }
      }
    }
  ]
});
