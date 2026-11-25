import { parse } from 'csv-parse/sync';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export interface ParsedCsvResult {
  emails: string[];
  invalidEntries: string[];
  totalRows: number;
}

export function extractEmailsFromCsvBuffer(buffer: Buffer): ParsedCsvResult {
  const content = buffer.toString('utf-8').trim();
  if (!content) {
    return { emails: [], invalidEntries: [], totalRows: 0 };
  }

  let records: unknown[][];
  try {
    records = parse(content, {
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as unknown[][];
  } catch {
    // Fallback to line/comma splitting if malformed CSV quotes exist
    records = content
      .split(/\r?\n/)
      .map((line) => line.split(',').map((cell) => cell.trim()))
      .filter((cells) => cells.some((c) => c.length > 0));
  }

  if (records.length === 0) {
    return { emails: [], invalidEntries: [], totalRows: 0 };
  }

  // Detect if first row is a header containing "email"
  const firstRow = records[0].map((c) => String(c ?? '').trim().toLowerCase());
  const emailColIdx = firstRow.findIndex(
    (h) => h === 'email' || h === 'email_address' || h === 'recipient' || h === 'recipients'
  );

  const hasHeader =
    emailColIdx !== -1 ||
    firstRow.some((h) => ['name', 'first_name', 'last_name', 'company', 'subject'].includes(h));

  const dataRows = hasHeader ? records.slice(1) : records;
  const seen = new Set<string>();
  const emails: string[] = [];
  const invalidEntries: string[] = [];

  for (const row of dataRows) {
    if (!Array.isArray(row) || row.length === 0) continue;

    if (emailColIdx !== -1) {
      const candidate = String(row[emailColIdx] ?? '').trim().toLowerCase();
      if (!candidate) continue;
      if (EMAIL_REGEX.test(candidate)) {
        if (!seen.has(candidate)) {
          seen.add(candidate);
          emails.push(candidate);
        }
      } else {
        invalidEntries.push(candidate);
      }
    } else {
      // Scan cells in the row for email-like strings
      let foundInRow = false;
      for (const cell of row) {
        const candidate = String(cell ?? '').trim().toLowerCase();
        if (!candidate) continue;
        if (EMAIL_REGEX.test(candidate)) {
          foundInRow = true;
          if (!seen.has(candidate)) {
            seen.add(candidate);
            emails.push(candidate);
          }
        }
      }
      if (!foundInRow) {
        const fallback = String(row[0] ?? '').trim();
        if (fallback) invalidEntries.push(fallback);
      }
    }
  }

  return {
    emails,
    invalidEntries,
    totalRows: dataRows.length,
  };
}

export function extractEmailsFromText(input: string): ParsedCsvResult {
  const tokens = input
    .split(/[\s,;]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  const seen = new Set<string>();
  const emails: string[] = [];
  const invalidEntries: string[] = [];

  for (const token of tokens) {
    if (EMAIL_REGEX.test(token)) {
      if (!seen.has(token)) {
        seen.add(token);
        emails.push(token);
      }
    } else {
      invalidEntries.push(token);
    }
  }

  return {
    emails,
    invalidEntries,
    totalRows: tokens.length,
  };
}
