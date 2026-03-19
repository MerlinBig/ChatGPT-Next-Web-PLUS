// Simple text-based template replacement (no Docxtemplater)
import fs from 'fs';
import PizZip from 'pizzip';
import https from 'https';
import http from 'http';
import { URL } from 'url';

export async function generateDocxBufferSimple(templatePath, data) {
  const content = fs.readFileSync(templatePath, 'binary');
  const zip = new PizZip(content);
  
  // Get document.xml
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Invalid docx template: missing word/document.xml');
  }
  
  let xml = docFile.asText();
  
  // Track relationships for images
  let imageCounter = 1;
  const imageReplacements = [];
  
  // Simple text replacements for all known fields
  if (data.header?.text) {
    Object.entries(data.header.text).forEach(([key, value]) => {
      const pattern = new RegExp(`\\{\\{header\\.text\\.${escapeRegex(key)}\\}\\}`, 'g');
      xml = xml.replace(pattern, String(value || ''));
    });
  }
  
  if (data.header?.date) {
    Object.entries(data.header.date).forEach(([key, value]) => {
      const pattern = new RegExp(`\\{\\{header\\.date\\.${escapeRegex(key)}\\}\\}`, 'g');
      xml = xml.replace(pattern, String(value || ''));
    });
  }
  
  // Replace appendix text fields
  Object.keys(data).forEach(section => {
    if (section.startsWith('appendix') && data[section]?.text) {
      Object.entries(data[section].text).forEach(([key, value]) => {
        const pattern = new RegExp(`\\{\\{${escapeRegex(section)}\\.text\\.${escapeRegex(key)}\\}\\}`, 'g');
        xml = xml.replace(pattern, String(value || ''));
      });
    }
  });
  
  // Replace table row anchors with simple text (basic support)
  Object.keys(data).forEach(section => {
    if (section.startsWith('appendix') && data[section]?.table) {
      data[section].table.forEach((table, tableIndex) => {
        if (table.rows) {
          // Replace table anchor with first row data (simplified)
          const pattern = new RegExp(`\\{\\{${escapeRegex(section)}\\.table\\[${tableIndex}\\]\\.rows\\}\\}`, 'g');
          const firstRow = table.rows[0] || {};
          const rowText = Object.values(firstRow).join(' | ');
          xml = xml.replace(pattern, rowText);
          
          // Replace column placeholders in the same table
          if (table.columns) {
            table.columns.forEach(col => {
              const colPattern = new RegExp(`\\{\\{${escapeRegex(col)}\\}\\}`, 'g');
              xml = xml.replace(colPattern, firstRow[col] || '');
            });
          }
        }
      });
    }
  });
  
  // Replace image placeholders with actual image XML
  Object.keys(data).forEach(section => {
    if (data[section]?.image) {
      Object.entries(data[section].image).forEach(([key, value]) => {
        const pattern = new RegExp(`\\{\\{${escapeRegex(section)}\\.image\\.${escapeRegex(key)}\\}\\}`, 'g');
        let imageUrl = '';
        
        if (Array.isArray(value)) {
          // Multiple images - use first one
          imageUrl = value[0]?.path || '';
        } else if (typeof value === 'object' && value.path) {
          imageUrl = value.path;
        } else {
          imageUrl = String(value || '');
        }
        
        if (imageUrl) {
          const imageXml = createImageXml(imageCounter, `image${imageCounter}.jpg`);
          xml = xml.replace(pattern, imageXml);
          imageReplacements.push({ id: imageCounter, url: imageUrl });
          imageCounter++;
        } else {
          xml = xml.replace(pattern, '');
        }
      });
    }
  });
  
  // Handle reports blocks (simplified - just repeat first item)
  Object.keys(data).forEach(section => {
    if (data[section]?.reports && Array.isArray(data[section].reports)) {
      const reports = data[section].reports;
      if (reports.length > 0) {
        const firstReport = reports[0];
        
        // Replace relative text fields in reports
        if (firstReport.text) {
          Object.entries(firstReport.text).forEach(([key, value]) => {
            const pattern = new RegExp(`\\{\\{text\\.${escapeRegex(key)}\\}\\}`, 'g');
            xml = xml.replace(pattern, String(value || ''));
          });
        }
        
        // Replace relative image fields in reports
        if (firstReport.image) {
          Object.entries(firstReport.image).forEach(([key, value]) => {
            const pattern = new RegExp(`\\{\\{image\\.${escapeRegex(key)}\\}\\}`, 'g');
            let imageUrl = '';
            
            if (Array.isArray(value)) {
              imageUrl = value[0]?.path || '';
            } else if (typeof value === 'object' && value.path) {
              imageUrl = value.path;
            } else {
              imageUrl = String(value || '');
            }
            
            if (imageUrl) {
              const imageXml = createImageXml(imageCounter, `image${imageCounter}.jpg`);
              xml = xml.replace(pattern, imageXml);
              imageReplacements.push({ id: imageCounter, url: imageUrl });
              imageCounter++;
            } else {
              xml = xml.replace(pattern, '');
            }
          });
        }
      }
    }
  });
  
  // Clean up any remaining unreplaced tags (optional)
  xml = xml.replace(/\{\{[^}]+\}\}/g, '');
  
  // Update the document
  zip.file('word/document.xml', xml);
  
  // Download and add images to the docx
  if (imageReplacements.length > 0) {
    await processImages(zip, imageReplacements);
  }
  
  return zip.generate({ type: 'nodebuffer' });
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Create Word image XML structure
function createImageXml(imageId, filename) {
  return `<w:r>
    <w:rPr/>
    <w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0">
        <wp:extent cx="2286000" cy="1714500"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:docPr id="${imageId}" name="${filename}"/>
        <wp:cNvGraphicFramePr>
          <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
        </wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="${imageId}" name="${filename}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="rId${imageId + 4}"/>
                <a:stretch>
                  <a:fillRect/>
                </a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm>
                  <a:off x="0" y="0"/>
                  <a:ext cx="2286000" cy="1714500"/>
                </a:xfrm>
                <a:prstGeom prst="rect">
                  <a:avLst/>
                </a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>`;
}

// Download images and add them to the docx package
async function processImages(zip, imageReplacements) {
  // Update relationships
  let relsXml = '';
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    relsXml = relsFile.asText();
  } else {
    // Create basic rels structure
    relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`;
  }
  
  // Add image relationships
  for (const img of imageReplacements) {
    const relId = `rId${img.id + 4}`;
    const target = `media/image${img.id}.jpg`;
    
    if (!relsXml.includes(relId)) {
      const newRel = `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`;
      relsXml = relsXml.replace('</Relationships>', `  ${newRel}\n</Relationships>`);
    }
    
    // Download and add image
    try {
      const imageBuffer = await downloadImage(img.url);
      zip.file(`word/media/image${img.id}.jpg`, imageBuffer);
    } catch (error) {
      console.error(`Failed to download image ${img.url}:`, error.message);
      // Continue without this image
    }
  }
  
  zip.file('word/_rels/document.xml.rels', relsXml);
}

// Download image from URL
function downloadImage(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    
    client.get(url, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`HTTP ${response.statusCode}`));
        return;
      }
      
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve(Buffer.concat(chunks)));
      response.on('error', reject);
    }).on('error', reject);
  });
}
