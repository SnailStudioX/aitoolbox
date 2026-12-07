import { area, number, pick, flag, files, output, pretty, transform, lines } from './common.js';
import { inferSchema, sortJson } from '../json-studio.jsx';

const jsonExample = '[{"name":"Ada","language":"JavaScript","quantity":12},{"name":"Lin","language":"Python","quantity":8}]';
const csvExample = 'id,name,quantity\n1,Ada,12\n2,Lin,8\n3,Mo,21';
const getCsv = async () => (await import('papaparse')).default;
const json = (fn, fields = [], sample = jsonExample) => transform((input, values) => fn(JSON.parse(input.replace(/^\ufeff/, '')), values), sample, fields);
const exportJson = value => output('result.json', pretty(value), 'application/json');
const csvInput = [files('files', 'Open CSV', '.csv,.tsv,text/csv,text/tab-separated-values', false, false), area('input', 'Or paste table data', csvExample)];
const csv = (run, extra = [], delimiter = '', example = csvExample) => ({
  fields: [csvInput[0], { ...csvInput[1], default: example }, ...extra],
  async run(values) {
    const Papa = await getCsv();
    const raw = values.files[0] ? await values.files[0].text() : values.input;
    const { data: rows, errors, meta } = Papa.parse(raw, { delimiter, skipEmptyLines: 'greedy' });
    const serious = errors.filter(error => error.code !== 'UndetectableDelimiter');
    if (serious.length) throw new Error(serious[0].message);
    if (!rows.length) throw new Error('Enter CSV with at least one row.');
    return run(rows, values, Papa, meta);
  },
});
const table = (Papa, rows, delimiter = ',') => output(delimiter === '\t' ? 'result.tsv' : 'result.csv', Papa.unparse(rows, { delimiter }), delimiter === '\t' ? 'text/tab-separated-values' : 'text/csv');
const objects = ([headers, ...rows]) => rows.map(row => Object.fromEntries(headers.map((key, index) => [key, row[index] ?? ''])));
const getColumn = (header, name) => {
  const idx = typeof name === 'number' ? name - 1 : header.findIndex(key => key.toLowerCase() === String(name).trim().toLowerCase());
  if (idx < 0 || idx >= header.length) throw new Error('Enter a column that exists in the header.');
  return idx;
};
const csvStats = rows => {
  const [header, ...records] = rows;
  return { rows: records.length, columns: header.length, columnsDetails: header.map((key, index) => {
    const cells = records.map(row => row[index] ?? '');
    const present = cells.filter(value => value.trim() !== '');
    const numeric = present.map(Number).filter(Number.isFinite);
    return { name: key, empty: cells.length - present.length, unique: new Set(present).size,
      ...(numeric.length && numeric.length === present.length ? { min: Math.min(...numeric), max: Math.max(...numeric), mean: numeric.reduce((a,b) => a+b, 0) / numeric.length } : {}) };
  }) };
};
const escape = key => key.replaceAll('~', '~0').replaceAll('/', '~1');
function flatten(value, prefix = '', result = Object.create(null)) {
  if (!value || typeof value !== 'object' || !Object.keys(value).length) result[prefix] = value;
  else for (const [key, child] of Object.entries(value)) flatten(child, prefix + '/' + escape(key), result);
  return result;
}
function unflatten(entries) {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('Enter an object of JSON Pointer keys.');
  if (Object.hasOwn(entries, '')) return entries[''];
  const root = Object.create(null);
  for (const [pointer, value] of Object.entries(entries)) {
    if (!pointer.startsWith('/')) throw new Error('Keys must be JSON Pointers beginning with /.');
    const keys = pointer.slice(1).split('/').map(key => key.replaceAll('~1','/').replaceAll('~0','~'));
    let current = root;
    for (const key of keys.slice(0, -1)) {
      if (!Object.hasOwn(current, key)) current[key] = Object.create(null);
      if (!current[key] || typeof current[key] !== 'object') throw new Error('Conflicting paths.');
      current = current[key];
    }
    current[keys.at(-1)] = value;
  }
  return root;
}
function tsType(value) {
  if (Array.isArray(value)) return value.length ? `(${[...new Set(value.map(tsType))].join(' | ')})[]` : 'unknown[]';
  if (value === null) return 'null';
  if (typeof value === 'object') return '{ ' + Object.entries(value).map(([key, child]) => JSON.stringify(key) + ': ' + tsType(child) + ';').join(' ') + ' }';
  return typeof value;
}
const statsFields = [area('values', 'Numbers separated by spaces or commas', '4, 8, 15, 16, 23, 42')];
function valuesOf(raw) {
  const values = raw.trim().split(/[\s,;]+/).filter(Boolean).map(Number);
  if (!values.length || values.some(x => !Number.isFinite(x))) throw new Error('Enter finite numbers separated by spaces or commas.');
  return values.sort((a,b) => a-b);
}
const mean = values => values.reduce((a,b) => a+b, 0) / values.length;
const percentile = (values, pct) => {
  const index = (values.length - 1) * pct / 100;
  const lower = Math.floor(index);
  return values[lower] + ((values[lower + 1] ?? values[lower]) - values[lower]) * (index - lower);
};
const deviation = (values, sample) => {
  if (sample && values.length < 2) throw new Error('Sample standard deviation needs at least two numbers.');
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, n) => sum + (n - average) ** 2, 0) / (values.length - (sample ? 1 : 0)));
};

export const data = {
  'json-validator': json(() => 'Valid JSON.'),
  'json-viewer': json(pretty),
  'json-schema': json(value => exportJson({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...inferSchema(value) })),
  'json-minifier': json(value => output('minified.json', JSON.stringify(value), 'application/json')),
  'json-sort-keys': json(value => exportJson(sortJson(value))),
  'json-flatten': json(value => exportJson(flatten(value))),
  'json-unflatten': json(value => exportJson(unflatten(value)), [], '{"/project/name":"AIToolbox","/project/local":true}'),
  'json-escape': transform(input => JSON.stringify(input), 'Say "hello".'),
  'json-unescape': json(value => { if (typeof value !== 'string') throw new Error('Enter a quoted JSON string.'); return value; }, [], '"Say \\"hello\\"."'),
  'json-path': json(async (value, { path }) => {
    const { JSONPath } = await import('jsonpath-plus');
    return exportJson(JSONPath({ path, json: value, eval: false }));
  }, [area('path', 'JSONPath', '$[*].name')]),
  'json-to-typescript': json(value => output('result.ts', 'export type Document = ' + tsType(value) + ';\n', 'application/typescript')),
  'json-diff': json(async (value, { second }) => {
    const { createPatch } = await import('diff');
    return createPatch('data.json', pretty(sortJson(value)) + '\n', pretty(sortJson(JSON.parse(second))) + '\n');
  }, [area('second', 'Second JSON document', '[{"name":"Ada","language":"TypeScript","quantity":12}]')]),
  'csv-studio': csv((rows, _, Papa) => [{ name: 'Table summary', text: pretty(csvStats(rows)) }, ...table(Papa, rows)]),
  'csv-analyzer': csv(rows => pretty(csvStats(rows))),
  'csv-cleaner': csv((rows, { trim, dedupe, empty }, Papa) => {
    const [header, ...records] = trim ? rows.map(row => row.map(cell => cell.trim())) : rows;
    const cleaned = records.filter(row => !empty || row.some(cell => cell !== ''));
    const entries = dedupe ? [...new Map(cleaned.map(row => [JSON.stringify(row), row])).values()] : cleaned;
    return table(Papa, [header, ...entries]);
  }, [flag('trim', 'Trim cells', true), flag('dedupe', 'Remove duplicate rows', true), flag('empty', 'Remove empty rows', true)]),
  'csv-chart': csv(([header, ...records], { label, value }) => {
    const x = getColumn(header, label), y = getColumn(header, value);
    const points = records.slice(0, 100).map(row => [row[x], Number(row[y])]).filter(([,n]) => Number.isFinite(n));
    if (!points.length) throw new Error('Choose a numeric column.');
    const canvas = document.createElement('canvas');
    canvas.width = 800; canvas.height = Math.max(220, points.length * 38 + 50);
    const context = canvas.getContext('2d');
    context.fillStyle = '#f9f6ec'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '15px system-ui'; context.textBaseline = 'middle';
    const min = Math.min(0, ...points.map(([,n]) => n)), max = Math.max(0, ...points.map(([,n]) => n));
    const scale = 520 / (max - min || 1), origin = 180 - min * scale;
    points.forEach(([key, n], i) => {
      const row = 28 + i * 38;
      context.fillStyle = '#191911'; context.fillText(key, 17, row + 12, 150);
      context.fillStyle = '#5876e9'; context.fillRect(origin + Math.min(0,n*scale), row, Math.max(1, Math.abs(n*scale)), 24);
      context.fillStyle = '#191911'; context.fillText(String(n), 710, row + 12, 75);
    });
    return new Promise(resolve => canvas.toBlob(blob => resolve([{ name: 'chart.png', blob }]), 'image/png'));
  }, [area('label', 'Label column', 'name'), area('value', 'Value column', 'quantity')]),
  'csv-duplicates': csv(([header, ...records], _, Papa) => {
    const seen = new Set(), duplicate = [];
    for (const row of records) { const key = JSON.stringify(row); if (seen.has(key)) duplicate.push(row); else seen.add(key); }
    return [{ name: 'Duplicate rows', text: duplicate.length + ' repeated rows' }, ...table(Papa, [header, ...duplicate])];
  }),
  'csv-missing': csv(rows => pretty(csvStats(rows).columnsDetails.map(column => ({ column: column.name, missing: column.empty })))),
  'csv-split-column': csv(([header, ...records], { column, separator }, Papa) => {
    if (!separator) throw new Error('Enter a separator.');
    const index = getColumn(header, column);
    const split = records.map(row => (row[index] ?? '').split(separator));
    const width = Math.max(1, ...split.map(row => row.length));
    return table(Papa, [[...header.slice(0,index), ...Array.from({ length: width }, (_,i) => column + '_' + (i + 1)), ...header.slice(index + 1)], ...records.map((row,i) => [...row.slice(0,index), ...Array.from({ length: width }, (_,j) => split[i][j] ?? ''), ...row.slice(index + 1)])]);
  }, [area('column', 'Column', 'name'), area('separator', 'Separator', ' ')]),
  'csv-merge-columns': csv(([header, ...records], { columns, separator, label }, Papa) => {
    const indexes = columns.split(',').map(key => getColumn(header, key));
    return table(Papa, [[...header, label], ...records.map(row => [...row, indexes.map(index => row[index] ?? '').join(separator)])]);
  }, [area('columns', 'Columns separated by commas', 'id,name'), area('separator', 'Separator', ' '), area('label', 'New column name', 'combined')]),
  'csv-sort-filter': csv(([header, ...records], { column, query, order }, Papa) => {
    const idx = getColumn(header, column), direction = order === 'Descending' ? -1 : 1;
    const rows = records.filter(row => (row[idx] ?? '').toLowerCase().includes(query.toLowerCase()));
    rows.sort((a,b) => (a[idx] ?? '').localeCompare(b[idx] ?? '', undefined, { numeric: true }) * direction);
    return table(Papa, [header, ...rows]);
  }, [area('column', 'Column', 'name'), area('query', 'Filter text', ''), pick('order', 'Order', ['Ascending', 'Descending'])]),
  'csv-to-json': csv(rows => exportJson(objects(rows))),
  'json-to-csv': json(async value => {
    if (!Array.isArray(value) || value.some(row => !row || Array.isArray(row) || typeof row !== 'object')) throw new Error('Enter a JSON array of objects.');
    const Papa = await getCsv();
    const headers = [...new Set(value.flatMap(row => Object.keys(row)))];
    return table(Papa, [headers, ...value.map(row => headers.map(key => typeof row[key] === 'object' && row[key] !== null ? JSON.stringify(row[key]) : row[key] ?? ''))]);
  }),
  'tsv-to-csv': csv((rows, _, Papa) => table(Papa, rows), [], '\t', csvExample.replaceAll(',', '\t')),
  'csv-to-tsv': csv((rows, _, Papa) => table(Papa, rows, '\t'), [], ','),
  'csv-delimiter-converter': csv((rows, { delimiter }, Papa) => table(Papa, rows, ({ Comma: ',', Tab: '\t', Semicolon: ';', Pipe: '|' })[delimiter]), [pick('delimiter','Output delimiter',['Comma','Tab','Semicolon','Pipe'])]),
  'csv-validator': csv(rows => {
    const problems = rows.flatMap((row, i) => row.length === rows[0].length ? [] : [`Row ${i + 1}: ${row.length} cells (expected ${rows[0].length}).`]);
    return problems.length ? problems.join('\n') : `Valid CSV · ${rows.length - 1} data rows · ${rows[0].length} columns`;
  }),
  'csv-formatter': csv((rows, _, Papa) => table(Papa, rows)),
  'statistics-calculator': { fields: statsFields, run: ({ values }) => {
    const series = valuesOf(values);
    return pretty({ count: series.length, min: series[0], max: series.at(-1), mean: mean(series), median: percentile(series, 50), standardDeviation: deviation(series, false), sum: series.reduce((a,b) => a+b,0) });
  }},
  'standard-deviation': { fields: [...statsFields, flag('sample','Sample (n − 1)')], run: ({ values, sample }) => String(deviation(valuesOf(values), sample)) },
  'percentile-calculator': { fields: [...statsFields, number('percentile','Percentile',90,0,100)], run: values => String(percentile(valuesOf(values.values), values.percentile)) },
};
