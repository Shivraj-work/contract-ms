const path = require('path');
const AdmZip = require('adm-zip');

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;

function isValidGSTIN(val) {
  if (!val) return true; // optional unless required by form
  return GSTIN_REGEX.test(String(val).trim().toUpperCase());
}

function isValidPAN(val) {
  if (!val) return true;
  return PAN_REGEX.test(String(val).trim().toUpperCase());
}

function isValidUdyam(val) {
  if (!val) return true;
  return UDYAM_REGEX.test(String(val).trim().toUpperCase());
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'document'));
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || 'document';
}

function verifyMagicBytes(ext, buffer) {
  if (!buffer || buffer.length === 0) return false;
  const e = ext.toLowerCase();
  if (e === '.pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (e === '.docx' || e === '.xlsx') {
    return buffer[0] === 0x50 && buffer[1] === 0x4b; // PK zip header
  }
  if (e === '.doc') {
    return (
      (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) ||
      (buffer[0] === 0x50 && buffer[1] === 0x4b) ||
      buffer.subarray(0, 5).toString('ascii') === '{\\rtf'
    );
  }
  if (e === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (e === '.jpg' || e === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (e === '.txt' || e === '.csv') {
    // Reject obvious binary null bytes
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    return !sample.includes(0x00);
  }
  return true;
}

function extractTextFromBuffer(ext, buffer) {
  const e = ext.toLowerCase();
  if (!buffer || buffer.length === 0) return { text: '', ocrPending: false };

  if (e === '.txt' || e === '.csv') {
    return { text: buffer.toString('utf8').slice(0, 200000), ocrPending: false };
  }

  if (e === '.docx') {
    try {
      const zip = new AdmZip(buffer);
      const docEntry = zip.getEntry('word/document.xml');
      if (docEntry) {
        const xml = docEntry.getData().toString('utf8');
        const text = xml
          .replace(/<w:p[^>]*>/g, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        return { text: text.slice(0, 200000), ocrPending: false };
      }
    } catch {
      return { text: '', ocrPending: false };
    }
  }

  if (e === '.pdf') {
    try {
      const raw = buffer.toString('latin1');
      // Extract simple ASCII text literals inside PDF text blocks (Tj / TJ)
      const matches = [];
      const regex = /\(([^()\\]{2,200})\)\s*(?:Tj|'|")/g;
      let m;
      while ((m = regex.exec(raw)) !== null) {
        const cleaned = m[1].replace(/[^\x20-\x7E]/g, ' ').trim();
        if (cleaned) matches.push(cleaned);
      }
      const extracted = matches.join(' ').replace(/\s+/g, ' ').trim();
      const ocrPending = extracted.length < 20;
      return { text: extracted.slice(0, 200000), ocrPending };
    } catch {
      return { text: '', ocrPending: true };
    }
  }

  if (e === '.png' || e === '.jpg' || e === '.jpeg') {
    return { text: '', ocrPending: true };
  }

  return { text: '', ocrPending: false };
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

module.exports = {
  GSTIN_REGEX,
  PAN_REGEX,
  UDYAM_REGEX,
  isValidGSTIN,
  isValidPAN,
  isValidUdyam,
  sanitizeFilename,
  verifyMagicBytes,
  extractTextFromBuffer,
  escapeCsvCell
};
