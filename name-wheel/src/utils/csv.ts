/**
 * csv.ts — CSV Parsing and Export
 * 
 * See DATA_MODEL §9.
 */

import { WEIGHT_MIN, WEIGHT_MAX } from '../constants';
import type { CsvParseResult } from '../types';

/**
 * Sniffs the delimiter by counting occurrences in the first non-empty line.
 */
function sniffDelimiter(line: string): string {
  const delimiters = [',', ';', '\t'];
  let maxCount = 0;
  let bestDelimiter = ',';

  for (const delimiter of delimiters) {
    const count = line.split(delimiter).length - 1;
    if (count > maxCount) {
      maxCount = count;
      bestDelimiter = delimiter;
    }
  }

  return bestDelimiter;
}

/**
 * Parses a single CSV line honoring RFC-4180 quotes.
 */
function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        // Escaped quote
        current += '"';
        i++;
      } else {
        // Toggle quote mode
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

export function parseCsv(text: string): CsvParseResult {
  const result: CsvParseResult = { rows: [], errors: [], warnings: [] };
  
  // Strip BOM
  let cleaned = text;
  if (cleaned.charCodeAt(0) === 0xFEFF) {
    cleaned = cleaned.slice(1);
  }
  
  // Handle carriage returns and split
  const lines = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length === 0 || (lines.length === 1 && lines[0]!.trim() === '')) {
    return result;
  }
  
  // Find first non-empty line for sniffing
  const firstDataLine = lines.find(l => l.trim().length > 0) || '';
  const delimiter = sniffDelimiter(firstDataLine);
  
  let startIdx = 0;
  
  // Check for headers on the first line
  if (lines[0] && lines[0].trim().length > 0) {
    const headerCols = parseCsvLine(lines[0], delimiter).map(c => c.trim().toLowerCase());
    const hasNameHeader = ['name', 'names', 'entry', 'entries'].includes(headerCols[0] || '');
    const hasWeightHeader = ['weight', 'weights', 'odds'].includes(headerCols[1] || '');
    
    if (hasNameHeader || hasWeightHeader) {
      startIdx = 1; // Skip header
    }
  }
  
  for (let i = startIdx; i < lines.length; i++) {
    const lineText = lines[i]!;
    if (lineText.trim().length === 0) continue; // Skip empty lines
    
    const lineNum = i + 1;
    const cols = parseCsvLine(lineText, delimiter);
    
    const rawName = cols[0] || '';
    if (rawName.trim().length === 0) {
      result.warnings.push({ line: lineNum, message: 'Row skipped because name is empty' });
      continue;
    }
    
    let weight = 1;
    if (cols.length > 1 && cols[1]!.trim().length > 0) {
      const wRaw = cols[1]!.trim();
      const wNum = Number(wRaw);
      
      if (isNaN(wNum) || !isFinite(wNum)) {
        result.errors.push({ line: lineNum, message: `Invalid weight "${wRaw}". Must be a number.` });
        continue;
      }
      
      if (wNum < 0) {
        result.errors.push({ line: lineNum, message: `Invalid weight ${wNum}. Cannot be negative.` });
        continue;
      }
      
      if (wNum > WEIGHT_MAX) {
        result.errors.push({ line: lineNum, message: `Weight ${wNum} exceeds maximum ${WEIGHT_MAX}.` });
        continue;
      }
      
      if (wNum > 0 && wNum < WEIGHT_MIN) {
        result.errors.push({ line: lineNum, message: `Weight ${wNum} is too small. Minimum non-zero is ${WEIGHT_MIN}.` });
        continue;
      }
      
      weight = wNum;
    }
    
    result.rows.push({
      name: rawName,
      weight,
      line: lineNum
    });
  }
  
  return result;
}

/**
 * Escapes a string for CSV export and neutralises formula injection.
 */
function escapeCsvCell(cell: string): string {
  let escaped = cell;
  // Injection neutralisation
  if (/^[=+\-@\t\r]/.test(escaped)) {
    escaped = "'" + escaped;
  }
  // Quote if it contains comma, newline, or quote
  if (/[,"\n\r]/.test(escaped)) {
    escaped = '"' + escaped.replace(/"/g, '""') + '"';
  }
  return escaped;
}

export function generateCsv(rows: { name: string; weight: number }[]): string {
  const lines = ['Name,Weight'];
  for (const row of rows) {
    lines.push(`${escapeCsvCell(row.name)},${row.weight}`);
  }
  return lines.join('\n');
}
