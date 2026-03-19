import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { execFile } from 'child_process';
import PizZip from 'pizzip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables FIRST before importing other modules
const isProd = process.env.NODE_ENV === 'production';
const envPath = path.join(__dirname, '..', isProd ? '.env.production' : '.env');
dotenv.config({ path: envPath });
// (early duplicate routes removed)
// moved below after app initialization

// Import modules that depend on environment variables AFTER dotenv.config()
import { generateDocxBuffer } from './services/generator.js';
import { generateDocxBufferSimple } from './services/simple-generator.js';
import { ensureMinio, uploadToMinio, getPresignedGetUrl, getObjectBuffer } from './services/minio.js';
import { logger } from './utils/logger.js';


const app = express();
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true }));

// static assets
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// temp & output directories
const tmpDir = path.join(__dirname, '..', 'tmp');
const outputDir = path.join(__dirname, '..', 'output');
fs.mkdirSync(tmpDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

// Multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, tmpDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});
const upload = multer({ storage });

// Extract word/document.xml for inspection (after app & upload are defined)
app.post('/api/template/extract-xml', upload.single('template'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'missing template (.docx)' });
    const bin = fs.readFileSync(req.file.path, 'binary');
    const zip = new PizZip(bin);
    const f = zip.file('word/document.xml');
    if (!f) return res.status(400).json({ error: 'word/document.xml not found' });
    let xml = f.asText();
    const normalized = String(req.query.normalized || '').toLowerCase() === 'true';
    if (normalized) {
      let idx = 0;
      while (true) {
        const start = xml.indexOf('{{', idx);
        if (start === -1) break;
        const end = xml.indexOf('}}', start + 2);
        if (end === -1) break;
        const inside = xml.slice(start + 2, end);
        let cleaned = inside.replace(/<[^>]*>/g, '');
        cleaned = cleaned.replace(/[\r\n\t]/g, '');
        cleaned = cleaned.replace(/\s+/g, '');
        cleaned = cleaned
          .replace(/[．。]/g, '.')
          .replace(/[［【]/g, '[')
          .replace(/[］】]/g, ']')
          .replace(/[｛]/g, '{')
          .replace(/[｝]/g, '}');
        const newTag = `{{${cleaned}}}`;
        if (xml.slice(start, end + 2) !== newTag) {
          xml = xml.slice(0, start) + newTag + xml.slice(end + 2);
        }
        idx = start + newTag.length;
      }
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  } catch (e) {
    logger.error('POST /api/template/extract-xml failed', e);
    res.status(500).json({ error: e.message });
  }
});

// Example JSON endpoint (serves your provided example)
app.get('/example/json', (req, res) => {
  try {
    const examplePath = path.resolve('e:/0-windprogram/report_generate_new/report/json.txt');
    const txt = fs.readFileSync(examplePath, 'utf8');
    res.type('application/json').send(txt);
  } catch (e) {
    res.status(404).json({ error: 'example json not found' });
  }
});

// Batch image upload to MinIO
app.post('/api/upload/images', upload.array('images', 20), async (req, res) => {
  try {
    await ensureMinio();
    const files = req.files || [];
    const bucket = process.env.MINIO_BUCKET || 'report-images';
    const results = [];
    for (const f of files) {
      const objectName = f.filename;
      const meta = { 'Content-Type': f.mimetype };
      await uploadToMinio(bucket, objectName, f.path, meta);
      const url = await getPresignedGetUrl(bucket, objectName, 24 * 60 * 60);
      results.push({
        originalName: f.originalname,
        bucket,
        objectName,
        presignedUrl: url,
        path: url
      });
    }
    res.json({ items: results });
  } catch (e) {
    logger.error('POST /api/upload/images failed', e);
    res.status(500).json({ error: e.message });
  }
});

// Health
app.get('/health', (req, res) => res.json({ ok: true }));

// Scan template placeholders and infer fields
app.post('/api/template/scan', upload.single('template'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'missing template (.docx)' });
    const bin = fs.readFileSync(req.file.path, 'binary');
    const zip = new PizZip(bin);
    const files = zip.file(/word\/.*\.xml$/);
    const tagSet = new Set();
    const loopStarts = new Set();
    const loopEnds = new Set();
    const tagRe = /\{\{\s*([^}#\/][^}]*)\s*\}\}/g; // normal tags
    const loopStartRe = /\{#\s*([^}]+)\s*\}/g; // {#...}
    const loopEndRe = /\{\/\s*([^}]+)\s*\}/g; // {/...}

    for (const f of files) {
      const xml = f.asText();
      let m;
      while ((m = tagRe.exec(xml)) !== null) {
        tagSet.add(m[1].trim());
      }
      while ((m = loopStartRe.exec(xml)) !== null) {
        loopStarts.add(m[1].trim());
      }
      while ((m = loopEndRe.exec(xml)) !== null) {
        loopEnds.add(m[1].trim());
      }
    }

    const tags = Array.from(tagSet);

    function inferType(tag) {
      if (/\.image\./.test(tag)) return 'image';
      if (/\.date\./.test(tag)) return 'date';
      return 'text';
    }

    // Build a simple grouped schema by section (first segment before first dot)
    const schema = {};
    for (const t of tags) {
      const parts = t.split('.');
      if (parts.length < 2) continue;
      const section = parts[0];
      const type = inferType(t);
      schema[section] = schema[section] || { text: [], image: [], date: [], raw: [] };
      if (type === 'image') {
        const name = parts.slice(2).join('.') || parts[1];
        if (!schema[section].image.includes(name)) schema[section].image.push(name);
      } else if (type === 'date') {
        const name = parts[2] || parts[1];
        if (!schema[section].date.includes(name)) schema[section].date.push(name);
      } else {
        const name = parts.slice(2).join('.') || parts[1];
        if (!schema[section].text.includes(name)) schema[section].text.push(name);
      }
    }

    // Include loops info to help identify reports/table loops
    const loops = Array.from(new Set([...loopStarts]));
    res.json({ tags, schema, loops });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// Image upload to MinIO
app.post('/api/upload/image', upload.single('image'), async (req, res) => {
  try {
    await ensureMinio();
    const filePath = req.file.path;
    const objectName = req.file.filename;
    const bucket = process.env.MINIO_BUCKET || 'report-images';

    const meta = { 'Content-Type': req.file.mimetype };
    await uploadToMinio(bucket, objectName, filePath, meta);

    const url = await getPresignedGetUrl(bucket, objectName, 24 * 60 * 60);

    res.json({
      bucket,
      objectName,
      presignedUrl: url,
      // For doc JSON, prefer using presignedUrl as image path
      path: url
    });
  } catch (e) {
    logger.error('POST /api/upload/image failed', e);
    res.status(500).json({ error: e.message });
  }
});

// Generate from MinIO template (Docker-facing). Bucket optional: defaults to env MINIO_BUCKET
app.post('/api/generate/minio', async (req, res) => {
  try {
    const { objectName, data, simpleMode } = req.body || {};
    const bucket = (req.body && req.body.bucket) ? req.body.bucket : process.env.MINIO_BUCKET;
    if (!bucket || !objectName) return res.status(400).json({ error: 'missing bucket/objectName' });
    if (!data) return res.status(400).json({ error: 'missing data' });

    await ensureMinio();
    const buf = await getObjectBuffer(bucket, objectName);

    const tmpPath = path.join(tmpDir, `minio-${Date.now()}.docx`);
    fs.writeFileSync(tmpPath, buf);

    const useSimpleMode = simpleMode || process.env.SIMPLE_MODE === 'true';
    let buffer;
    if (useSimpleMode) {
      buffer = await generateDocxBufferSimple(tmpPath, data);
    } else {
      try {
        buffer = await generateDocxBuffer(tmpPath, data);
      } catch (e) {
        buffer = await generateDocxBufferSimple(tmpPath, data);
      }
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const outName = `report-${Date.now()}.docx`;
    res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
    res.send(buffer);
    try {
      if (process.env.SAVE_OUTPUT === 'true') {
        const outPath = path.join(outputDir, outName);
        fs.writeFileSync(outPath, buffer);
      }
    } catch (_) {}
  } catch (e) {
    logger.error('POST /api/generate/minio failed', e);
    res.status(500).json({ error: e.message });
  }
});

// Generate report
app.post('/api/generate', upload.single('template'), async (req, res) => {
  try {
    logger.info('ENTER /api/generate');
    const jsonStr = req.body.data;
    if (!jsonStr) return res.status(400).json({ error: 'missing data (JSON)' });

    let data;
    try {
      data = JSON.parse(jsonStr);
    } catch (e) {
      return res.status(400).json({ error: 'invalid JSON: ' + e.message });
    }

    if (!req.file) return res.status(400).json({ error: 'missing template (.docx)' });

    let templatePath = req.file.path;
    // If user uploads .doc, convert to .docx via LibreOffice (soffice)
    if (templatePath.toLowerCase().endsWith('.doc')) {
      const outDocx = templatePath + 'x';
      try {
        await new Promise((resolve, reject) => {
          execFile(
            'soffice',
            ['--headless', '--convert-to', 'docx', '--outdir', path.dirname(templatePath), templatePath],
            { timeout: 60_000 },
            (err, stdout, stderr) => {
              if (err) {
                return reject(new Error(`.doc -> .docx conversion failed: ${err.message}. Ensure LibreOffice (soffice) is installed and in PATH.`));
              }
              resolve(undefined);
            }
          );
        });
        if (!fs.existsSync(outDocx)) {
          throw new Error('Conversion did not produce a .docx file. Check LibreOffice installation.');
        }
        templatePath = outDocx;
        logger.info(`Converted .doc to .docx: ${path.basename(templatePath)}`);
      } catch (convErr) {
        return res.status(400).json({ error: String(convErr.message || convErr) });
      }
    }
    logger.info(`/api/generate using template: ${req.file.originalname || req.file.filename}, jsonLength=${jsonStr.length}`);

    // Try simple text replacement if SIMPLE_MODE is enabled or as fallback
    const useSimpleMode = process.env.SIMPLE_MODE === 'true';
    let buffer;
    
    if (useSimpleMode) {
      logger.info('Using simple text replacement mode');
      buffer = await generateDocxBufferSimple(templatePath, data);
    } else {
      try {
        buffer = await generateDocxBuffer(templatePath, data);
      } catch (docxError) {
        // Enhanced error logs for docxtemplater failure to help template debugging
        try {
          if (docxError && docxError.properties) {
            const detail = {
              id: docxError.properties.id,
              explanation: docxError.properties.explanation,
              errors: Array.isArray(docxError.properties.errors)
                ? docxError.properties.errors.map(err => ({
                    id: err.properties?.id,
                    explanation: err.properties?.explanation || err.explanation,
                    scope: err.properties?.scope,
                    file: err.properties?.file,
                    tag: err.properties?.tag,
                    xtag: err.properties?.xtag,
                    'error-message': err.message,
                  }))
                : undefined,
            };
            logger.error('Docxtemplater render failed: ' + JSON.stringify(detail, null, 2));
          } else {
            logger.error('Docxtemplater render failed (no properties)', docxError);
          }
        } catch (logErr) {
          logger.error('Logging docxtemplater error failed', logErr);
        }
        logger.info('Docxtemplater failed, falling back to simple mode');
        buffer = await generateDocxBufferSimple(templatePath, data);
      }
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const outName = `report-${Date.now()}.docx`;
    res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
    res.send(buffer);
    try {
      if (process.env.SAVE_OUTPUT === 'true') {
        const outPath = path.join(outputDir, outName);
        fs.writeFileSync(outPath, buffer);
      }
    } catch (_) {}
    logger.info(`LEAVE /api/generate success -> ${outName}`);
  } catch (e) {
    try {
      if (e && e.properties) {
        const detail = {
          id: e.properties.id,
          explanation: e.properties.explanation,
          errors: Array.isArray(e.properties.errors)
            ? e.properties.errors.map(err => ({
                id: err.properties?.id,
                explanation: err.properties?.explanation || err.explanation,
                scope: err.properties?.scope,
                file: err.properties?.file,
                tag: err.properties?.tag,
                "error-message": err.message,
              }))
            : undefined,
        };
        logger.error('POST /api/generate failed with properties: ' + JSON.stringify(detail, null, 2));
      } else {
        logger.error('POST /api/generate failed', e);
      }
    } catch (logErr) {
      logger.error('POST /api/generate failed (logging fallback)', e);
    }
    // Enhanced error: return first error's details to frontend for easier debugging
    let frontendError = e.message;
    if (e && e.properties && Array.isArray(e.properties.errors) && e.properties.errors.length > 0) {
      const first = e.properties.errors[0];
      const tag = first.properties?.tag || first.properties?.xtag || 'unknown';
      const explanation = first.properties?.explanation || first.explanation || 'unknown';
      frontendError = `First error: ${explanation} (tag: ${tag})`;
    }
    res.status(500).json({ error: frontendError });
  }
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled middleware error', err);
  res.status(500).json({ error: 'internal error' });
});

// Process-level fallbacks
process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', reason instanceof Error ? reason : new Error(String(reason)));
});
process.on('uncaughtException', (err) => {
  logger.error('uncaughtException', err);
});

// PORT: default 3000 for local, override to 10005 in Docker via env
const PORT = process.env.PORT || (process.env.NODE_ENV === 'production' ? 10005 : 3000);
app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
