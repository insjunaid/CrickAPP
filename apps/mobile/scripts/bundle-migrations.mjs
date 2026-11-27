import { URL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../src/db/migrations/', import.meta.url);
const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', root), 'utf8'));
const sql = journal.entries.map((entry) => readFileSync(new URL(entry.tag + '.sql', root), 'utf8'));
writeFileSync(new URL('bundled.json', root), JSON.stringify(sql, null, 2) + '\n');
