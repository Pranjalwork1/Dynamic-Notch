const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const outDir = path.resolve(__dirname, '..', 'assets', 'store-assets');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const logoSvg = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'logo.svg'), 'utf8');

(async () => {
  const browser = await chromium.launch();

  const renderImage = async (filename, width, height, htmlContent) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(htmlContent);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, filename) });
    await page.close();
    console.log('Created:', filename, '(' + width + 'x' + height + ')');
  };

  // 1. 1:1 Box Art (1080 x 1080)
  await renderImage('1-Box-Art-1080x1080.png', 1080, 1080, `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          width: 1080px; height: 1080px;
          background: radial-gradient(circle at 50% 35%, #1e2640 0%, #0d111a 60%, #06080d 100%);
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          color: #ffffff;
        }
        .logo-box {
          width: 420px; height: 420px;
          filter: drop-shadow(0 25px 50px rgba(0,0,0,0.6)) drop-shadow(0 0 40px rgba(111,227,247,0.25));
          margin-bottom: 50px;
        }
        .logo-box svg { width: 100%; height: 100%; }
        h1 {
          font-size: 76px; font-weight: 700; letter-spacing: -1.5px;
          background: linear-gradient(180deg, #ffffff 0%, #b8c4d9 100%);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent;
          margin-bottom: 14px;
        }
        p {
          font-size: 30px; font-weight: 400; color: #8fa0bd;
          letter-spacing: 0.5px;
        }
      </style>
    </head>
    <body>
      <div class="logo-box">${logoSvg}</div>
      <h1>Dynamic Notch</h1>
      <p>Dynamic Island for Windows</p>
    </body>
    </html>
  `);

  // 2. 9:16 Poster Art (720 x 1080)
  await renderImage('2-Poster-Art-720x1080.png', 720, 1080, `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          width: 720px; height: 1080px;
          background: radial-gradient(circle at 50% 30%, #1e2640 0%, #0c1018 65%, #05070c 100%);
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          color: #ffffff;
          padding: 60px;
        }
        .logo-box {
          width: 320px; height: 320px;
          filter: drop-shadow(0 20px 45px rgba(0,0,0,0.6)) drop-shadow(0 0 35px rgba(111,227,247,0.3));
          margin-bottom: 50px;
        }
        .logo-box svg { width: 100%; height: 100%; }
        h1 {
          font-size: 58px; font-weight: 700; letter-spacing: -1.2px; text-align: center;
          background: linear-gradient(180deg, #ffffff 0%, #b8c4d9 100%);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent;
          margin-bottom: 16px;
        }
        p {
          font-size: 24px; font-weight: 400; color: #8fa0bd; text-align: center;
          letter-spacing: 0.3px; line-height: 1.4;
        }
      </style>
    </head>
    <body>
      <div class="logo-box">${logoSvg}</div>
      <h1>Dynamic Notch</h1>
      <p>The sleek dynamic notch for Windows 10 & 11</p>
    </body>
    </html>
  `);

  // 3. 16:9 Super Hero Art (1920 x 1080) - Must NOT include product title per Store rules
  await renderImage('3-Super-Hero-Art-1920x1080.png', 1920, 1080, `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          width: 1920px; height: 1080px;
          background: radial-gradient(ellipse at 50% 40%, #202b48 0%, #0d121c 60%, #05070a 100%);
          display: flex; align-items: center; justify-content: center;
          position: relative; overflow: hidden;
        }
        .ambient-glow {
          position: absolute; width: 800px; height: 400px;
          background: radial-gradient(ellipse at center, rgba(111,227,247,0.18) 0%, rgba(160,139,255,0.12) 40%, transparent 70%);
          top: 25%; left: 50%; transform: translateX(-50%);
          filter: blur(50px);
        }
        .logo-box {
          position: relative; z-index: 2;
          width: 480px; height: 480px;
          filter: drop-shadow(0 30px 60px rgba(0,0,0,0.7)) drop-shadow(0 0 50px rgba(111,227,247,0.35));
        }
        .logo-box svg { width: 100%; height: 100%; }
      </style>
    </head>
    <body>
      <div class="ambient-glow"></div>
      <div class="logo-box">${logoSvg}</div>
    </body>
    </html>
  `);

  // 4. 1:1 App Tile Icon (300 x 300)
  await renderImage('4-App-Tile-300x300.png', 300, 300, `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          width: 300px; height: 300px;
          background: transparent;
          display: flex; align-items: center; justify-content: center;
        }
        .logo-box { width: 280px; height: 280px; }
        .logo-box svg { width: 100%; height: 100%; }
      </style>
    </head>
    <body>
      <div class="logo-box">${logoSvg}</div>
    </body>
    </html>
  `);

  // 5. 1:1 App Tile Icon (150 x 150)
  await renderImage('5-App-Tile-150x150.png', 150, 150, `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          width: 150px; height: 150px;
          background: transparent;
          display: flex; align-items: center; justify-content: center;
        }
        .logo-box { width: 140px; height: 140px; }
        .logo-box svg { width: 100%; height: 100%; }
      </style>
    </head>
    <body>
      <div class="logo-box">${logoSvg}</div>
    </body>
    </html>
  `);

  // 6. 1:1 App Tile Icon (71 x 71)
  await renderImage('6-App-Tile-71x71.png', 71, 71, `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          width: 71px; height: 71px;
          background: transparent;
          display: flex; align-items: center; justify-content: center;
        }
        .logo-box { width: 68px; height: 68px; }
        .logo-box svg { width: 100%; height: 100%; }
      </style>
    </head>
    <body>
      <div class="logo-box">${logoSvg}</div>
    </body>
    </html>
  `);

  await browser.close();
  console.log('All Store assets generated successfully!');
})().catch(console.error);

