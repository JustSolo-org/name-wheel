/**
 * text.ts — Name normalisation utilities.
 *
 * See DATA_MODEL §6 (Name normalisation rules).
 */

import { NAME_MAX_LEN } from '../constants';
import { graphemes } from '../engine/labelLayout';

export { graphemes };

/**
 * Normalises a raw name string.
 *
 * @see DATA_MODEL §6
 */
export function normaliseName(raw: string): { name: string; truncated: boolean } {
  let s = raw.normalize('NFC');
  
  s = s.replace(
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g,
    ''
  );
  
  // Tabs/newlines to space
  s = s.replace(/[\t\n\r\v\f]/g, ' ');
  
  // Collapse spaces
  s = s.replace(/\s{2,}/g, ' ');
  
  // Trim
  s = s.trim();
  
  // Truncate
  const gs = graphemes(s);
  if (gs.length > NAME_MAX_LEN) {
    return { name: gs.slice(0, NAME_MAX_LEN).join(''), truncated: true };
  }
  return { name: s, truncated: false };
}