import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const requireDependency = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
function loadTypeScript(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const compiledModule = { exports: {} };
  vm.runInNewContext(compiled, {
    module: compiledModule, exports: compiledModule.exports,
    require: (name) => dependencies[name] ?? requireDependency(name),
    process, URL, AbortSignal, console: { warn() {}, error() {} },
    fetch: (...args) => global.fetch(...args),
  }, { filename: file });
  return compiledModule.exports;
}

const { parseStoresCsv, StoresDataError, createStoreGeocoder, loadStoresFromCsv, cleanStoreAddress } = loadTypeScript('src/lib/stores.ts');
const header = 'id,region,name,address,latitude,longitude,phone,status\n';
const csv = (...rows) => header + rows.join('\n');
const row = (id, address, latitude = '', longitude = '', status = 'OPEN') =>
  `${id},경기,테스트 매장,${address},${latitude},${longitude},,${status}`;
const addressDocument = (address, latitude = '37.359', longitude = '126.932') => ({
  y: latitude, x: longitude, address_name: address, address_type: 'ROAD_ADDR',
  road_address: { address_name: address, y: latitude, x: longitude },
});
const found = (latitude = '37.359', longitude = '126.932', address = '경기 군포시 산본로 1') =>
  Response.json({ documents: [addressDocument(address, latitude, longitude)] });
const empty = () => Response.json({ documents: [] });
const plain = (value) => JSON.parse(JSON.stringify(value));

test('CSV parser handles BOM, quoted commas, escaped quotes, CRLF and multiline cells', () => {
  const text = '\uFEFF' + header.replace('\n', '\r\n') +
    'S01,경기,"테스트 ""가맹점""","경기 군포시 산본로 1,\r\n2층",37.35,126.93,031-000-0000,OPEN\r\n';
  const parsed = parseStoresCsv(text);
  assert.equal(parsed.stores.length, 1);
  assert.equal(parsed.stores[0].name, '테스트 "가맹점"');
  assert.equal(parsed.stores[0].address, '경기 군포시 산본로 1,\r\n2층');
  assert.equal(parsed.stores[0].coordinateStatus, 'provided');
  assert.equal(parsed.stores[0].latitude, 37.35);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parseStoresCsv(header).stores.length, 0);
});

test('global malformed CSV/schema and duplicate IDs are errors; invalid rows are isolated', () => {
  for (const text of ['', 'id,name\nS01,Test', header + '"unclosed',
    csv(row('S01', '주소'), row('S01', '다른 주소')),
    header.replace('phone', 'name')]) {
    assert.throws(() => parseStoresCsv(text), StoresDataError);
  }
  const parsed = parseStoresCsv(csv(
    row('valid', '주소', '0', '0'), row('pair', '주소', '37'),
    row('range', '주소', '91', '180'), row('nan', '주소', 'NaN', '126'),
    row('infinite', '주소', '37', 'Infinity'), row('hex', '주소', '0x25', '126'),
    row('status', '주소', '', '', 'UNKNOWN'), 'missing,경기,,주소,,,,OPEN', 'short,경기',
  ));
  assert.equal(parsed.stores.length, 1);
  assert.equal(parsed.stores[0].latitude, 0);
  assert.equal(parsed.warnings.length, 8);
  assert.ok(parsed.warnings.every((warning) => Number.isInteger(warning.row)));
});

test('server directory renders OPEN store text without keys or external coordinate requests', async () => {
  let calls = 0;
  let text = csv(row('open', '최초 HTML 주소'), row('closed', '닫힌 매장 주소', '', '', 'CLOSED'));
  const { readStoreDirectory } = loadTypeScript('src/lib/stores.ts', {
    'node:fs/promises': { readFile: async (filename, encoding) => {
      assert.ok(filename.endsWith(path.join('data', 'stores.csv')));
      assert.equal(encoding, 'utf8');
      return text;
    } },
  });
  const previousFetch = global.fetch;
  global.fetch = async () => { calls++; throw new Error('must not geocode'); };
  try {
    const directory = await readStoreDirectory();
    assert.equal(directory.error, false);
    assert.equal(directory.stores.length, 1);
    assert.equal(directory.stores[0].id, 'open');
    assert.equal(directory.stores[0].address, '최초 HTML 주소');
    assert.equal(directory.stores[0].latitude, null);
    assert.equal(calls, 0);
    text = header;
    assert.deepEqual(plain(await readStoreDirectory()), { stores: [], error: false });
  } finally {
    global.fetch = previousFetch;
  }
});

test('server directory safely distinguishes malformed or missing CSV from a valid empty list', async () => {
  let text = csv(row('duplicate', '주소'), row('duplicate', '다른 주소'));
  let unreadable = false;
  const { readStoreDirectory } = loadTypeScript('src/lib/stores.ts', {
    'node:fs/promises': { readFile: async () => {
      if (unreadable) throw new Error('private filesystem path');
      return text;
    } },
  });
  assert.deepEqual(plain(await readStoreDirectory()), { stores: [], error: true });
  text = 'id,name\ninvalid,row';
  assert.deepEqual(plain(await readStoreDirectory()), { stores: [], error: true });
  unreadable = true;
  assert.deepEqual(plain(await readStoreDirectory()), { stores: [], error: true });
});

test('OPEN filtering, supplied coordinates and empty lists work without a REST key', async () => {
  let calls = 0;
  const geocoder = createStoreGeocoder({ fetch: async () => { calls++; throw new Error('must not fetch'); } });
  const result = await loadStoresFromCsv(csv(
    row('open', '주소', '37.35', '126.93'), row('closed', '주소', '', '', 'CLOSED'),
    row('missing', '다른 주소'),
  ), undefined, geocoder);
  assert.equal(calls, 0);
  assert.equal(result.total, 2);
  assert.equal(result.withCoordinates, 1);
  assert.equal(result.stores[1].coordinateStatus, 'missing');
  assert.equal(result.warnings[0].code, 'GEOCODING_UNAVAILABLE');
  const blank = await loadStoresFromCsv(header, undefined, geocoder);
  assert.deepEqual(plain(blank), { stores: [], total: 0, withCoordinates: 0 });
  await loadStoresFromCsv(csv(row('provided', '주소', '37.3', '126.9'), row('closed', '주소', '', '', 'CLOSED')), 'test-key', geocoder);
  assert.equal(calls, 0);
});

test('geocoding tries original then cleaned address and validates the keyword candidate address', async () => {
  const queries = [];
  const geocoder = createStoreGeocoder({ fetch: async (url, options) => {
    const parsed = new URL(url);
    queries.push([parsed.pathname, parsed.searchParams.get('query')]);
    assert.equal(options.headers.Authorization, 'KakaoAK test-key');
    assert.equal(options.cache, 'no-store');
    if (parsed.pathname.includes('/address.')) return empty();
    return Response.json({ documents: [
      { address_name: '경기 군포시 산본로 100', x: '126.1', y: '37.1' },
      { road_address_name: '경기도 군포시 산본로 1', x: '126.932', y: '37.359' },
    ] });
  } });
  const result = await loadStoresFromCsv(csv(row('S01', '경기도 군포시 산본로 1 (빌딩) 2층')), 'test-key', geocoder);
  assert.equal(queries.length, 3);
  assert.equal(queries[0][1], '경기도 군포시 산본로 1 (빌딩) 2층');
  assert.equal(queries[1][1], '경기도 군포시 산본로 1');
  assert.ok(queries[2][0].includes('/keyword.'));
  assert.equal(result.stores[0].latitude, 37.359);
  assert.equal(result.stores[0].coordinateStatus, 'geocoded');
  assert.equal(result.stores[0].address, '경기도 군포시 산본로 1 (빌딩) 2층');
  assert.equal(cleanStoreAddress('경기 군포시 산본로 1, 2층, 102호'), '경기 군포시 산본로 1');
  assert.equal(cleanStoreAddress('경기 군포시 산본로 1 101동 102호'), '경기 군포시 산본로 1');
});

test('stores without an address remain listed and never request coordinates', async () => {
  let calls = 0;
  const geocoder = createStoreGeocoder({ fetch: async () => { calls++; throw new Error('must not geocode'); } });
  const source = csv('pending,,주소 준비 매장,,,,,OPEN');
  const parsed = parseStoresCsv(source);
  assert.equal(parsed.stores.length, 1);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.stores[0].region, '');
  for (const key of [undefined, 'test-key']) {
    const result = await loadStoresFromCsv(source, key, geocoder);
    assert.equal(result.total, 1);
    assert.equal(result.withCoordinates, 0);
    assert.equal(result.stores[0].address, '');
    assert.equal(result.stores[0].coordinateStatus, 'missing');
    assert.deepEqual(plain(result.warnings), [{ code: 'MISSING_ADDRESS', message: '매장 주소를 준비 중입니다.', storeId: 'pending' }]);
  }
  assert.equal(calls, 0);
  const invalid = parseStoresCsv(csv('known,,주소 있는 매장,경기 군포시 산본로 1,,,,OPEN'));
  assert.equal(invalid.stores.length, 0);
  assert.equal(invalid.warnings[0].code, 'INVALID_ROW');
});

test('road building identity survives Korean building details, road spacing and attached numbers', async () => {
  const cases = [
    ['경기도 성남시 중원구 원터로 119 지층 일부', '경기 성남시 중원구 원터로 119'],
    ['강원특별자치도 동해시 청운1길 55-2 다동 5,6호', '강원특별자치도 동해시 청운1길 55-2'],
    ['경기도 고양시 일산동구 중앙로 1129 서관동 1층 1046호', '경기 고양시 일산동구 중앙로 1129'],
    ['전남광주통합특별시 광양시 광양읍 와룡길 43 상가동 지하2층 201호', '전남광주통합특별시 광양시 광양읍 와룡길 43'],
    ['충청남도 천안시 동남구 신부8길 21 상가 1-1 2동 지하 1층', '충남 천안시 동남구 신부8길 21'],
    ['경기도 평택시 안중읍 안현로서 8길 57 1층 190호', '경기 평택시 안중읍 안현로서8길 57'],
    ['경기도 평택시 평남로 705 대산빌딩 1동 지하2층 1호', '경기 평택시 평남로 705'],
    ['경기도 용인시 수지구 수지로 342번길 17 108호', '경기 용인시 수지구 수지로342번길 17'],
    ['전남광주통합특별시 나주시 송월 18길 15 상가동 105호', '전남광주통합특별시 나주시 송월18길 15'],
    ['전남광주통합특별시 여수시 시청동 5길 17-4 1층', '전남광주통합특별시 여수시 시청동5길 17-4'],
    ['세종특별자치시 한누리대로311 2층 206호', '세종특별자치시 한누리대로 311'],
    ['충청북도 충주시 주덕읍 화개2길 3 가A동 103-1호', '충북 충주시 주덕읍 화개2길 3'],
  ];
  for (const [original, returned] of cases) {
    const geocoder = createStoreGeocoder({ fetch: async () => found('37.359', '126.932', returned) });
    const escaped = `"${original.replaceAll('"', '""')}"`;
    const result = await loadStoresFromCsv(csv(row('S01', escaped)), 'test-key', geocoder);
    assert.equal(result.withCoordinates, 1, original);
    assert.equal(result.stores[0].address, original);
    assert.equal(result.warnings, undefined);
  }
});

test('only verified provincial aliases and Bongdam district expansion match', async () => {
  const cases = [
    ['광주광역시 광산구 월계로 118번길 20 1층', '전남광주통합특별시 광산구 월계로118번길 20'],
    ['광주광역시 북구 우치로 126번길 4', '전남광주통합특별시 북구 우치로126번길 4'],
    ['전라남도 나주시 빛가람로 800 상가 제1동 103호', '전남광주통합특별시 나주시 빛가람로 800'],
    ['경기도 화성시 봉담읍 와우로 15번길 55-9 상가동 1층 105호', '경기 화성시 효행구 봉담읍 와우로15번길 55-9'],
  ];
  for (const [original, returned] of cases) {
    const geocoder = createStoreGeocoder({ fetch: async () => found('37.359', '126.932', returned) });
    const result = await loadStoresFromCsv(csv(row('S01', original)), 'test-key', geocoder);
    assert.equal(result.withCoordinates, 1, original);
  }
  for (const returned of [
    '경기 화성시 만세구 봉담읍 와우로15번길 55-9',
    '경기 화성시 효행구 남양읍 와우로15번길 55-9',
    '경기 용인시 기흥구 수지로342번길 17',
  ]) {
    const original = returned.includes('수지로')
      ? '경기도 용인시 수지구 수지로 342번길 17 108호'
      : '경기도 화성시 봉담읍 와우로 15번길 55-9 상가동 1층 105호';
    const geocoder = createStoreGeocoder({ fetch: async (url) => new URL(url).pathname.includes('/address.') ? found('37.359', '126.932', returned) : empty() });
    const result = await loadStoresFromCsv(csv(row('S01', original)), 'test-key', geocoder);
    assert.equal(result.withCoordinates, 0, returned);
  }
});

test('normalization never merges distinct building numbers, sub-numbers or roads', async () => {
  const original = '경기도 용인시 수지구 수지로 342번길 17 108호';
  for (const returned of [
    '경기 용인시 수지구 수지로342번길 170',
    '경기 용인시 수지구 수지로342번길 17-1',
    '경기 용인시 수지구 수지로343번길 17',
  ]) {
    const geocoder = createStoreGeocoder({ fetch: async (url) => new URL(url).pathname.includes('/address.') ? found('37.359', '126.932', returned) : empty() });
    const result = await loadStoresFromCsv(csv(row('S01', original)), 'test-key', geocoder);
    assert.equal(result.withCoordinates, 0, returned);
  }
  assert.equal(cleanStoreAddress('경기 군포시 산본로 1 00'), '경기 군포시 산본로 1 00');
  assert.equal(cleanStoreAddress('경기 군포시 산본로 17-1 2층'), '경기 군포시 산본로 17-1');
});

test('uncertain keyword matches and invalid provider coordinates retain list entries without pins', async () => {
  const geocoder = createStoreGeocoder({ fetch: async (url) => {
    const parsed = new URL(url);
    if (parsed.searchParams.get('query') === '경기 군포시 산본로 2') return found('91', '126.93', '경기 군포시 산본로 2');
    if (parsed.pathname.includes('/address.')) return empty();
    return found('37.3', '126.9', '완전히 다른 주소');
  } });
  const result = await loadStoresFromCsv(csv(row('wrong', '원래 주소'), row('coords', '경기 군포시 산본로 2')), 'test-key', geocoder);
  assert.equal(result.total, 2);
  assert.equal(result.withCoordinates, 0);
  assert.ok(result.stores.every((store) => store.latitude === null && store.coordinateStatus === 'failed'));
  assert.deepEqual(new Set(result.warnings.map((warning) => warning.code)), new Set(['GEOCODING_NOT_FOUND', 'GEOCODING_INVALID_RESPONSE']));
});

test('address geocoding rejects similar mismatches, region/street centroids and untyped results', async () => {
  const input = '경기 군포시 산본로 1';
  for (const document of [
    addressDocument('경기 군포시 산본로 100'),
    { ...addressDocument(input), address_type: 'REGION' },
    { ...addressDocument(input), address_type: 'ROAD' },
    { address_name: input, x: '126.932', y: '37.359' },
  ]) {
    const geocoder = createStoreGeocoder({ fetch: async (url) =>
      new URL(url).pathname.includes('/address.') ? Response.json({ documents: [document] }) : empty(),
    });
    const result = await loadStoresFromCsv(csv(row('S01', input)), 'test-key', geocoder);
    assert.equal(result.total, 1);
    assert.equal(result.withCoordinates, 0);
    assert.equal(result.stores[0].coordinateStatus, 'failed');
    assert.equal(result.warnings[0].code, 'GEOCODING_NOT_FOUND');
  }
});

test('complete-address matching finds the correct result and uses matching nested road/parcel coordinates', async () => {
  const road = '경기도 군포시 산본로 1';
  const parcel = '경기도 군포시 산본동 100';
  const document = {
    address_type: 'REGION_ADDR', address_name: parcel, x: '126.9', y: '37.3',
    road_address: { address_name: '경기 군포시 산본로 1', x: '126.932', y: '37.359' },
    address: { address_name: '경기 군포시 산본동 100', x: '126.931', y: '37.358' },
  };
  const geocoder = createStoreGeocoder({ fetch: async () => Response.json({ documents: [
    addressDocument('경기 군포시 산본로 100'), document,
  ] }) });
  const result = await loadStoresFromCsv(csv(
    row('road', `${road} (상가) 2층`), row('parcel', parcel),
  ), 'test-key', geocoder);
  assert.equal(result.withCoordinates, 2);
  assert.equal(result.stores[0].latitude, 37.359);
  assert.equal(result.stores[0].longitude, 126.932);
  assert.equal(result.stores[0].address, `${road} (상가) 2층`);
  assert.equal(result.stores[1].latitude, 37.358);
  assert.equal(result.stores[1].longitude, 126.931);
});

test('an unrelated raw-address result falls through to a matching cleaned-address retry', async () => {
  const original = '경기 군포시 산본로 1 (상가) 2층';
  const cleaned = '경기 군포시 산본로 1';
  const queries = [];
  const geocoder = createStoreGeocoder({ fetch: async (url) => {
    const parsed = new URL(url);
    const query = parsed.searchParams.get('query');
    queries.push(query);
    assert.ok(parsed.pathname.includes('/address.'));
    return found('37.359', '126.932', query === original ? '경기 군포시 산본로 100' : cleaned);
  } });
  const result = await loadStoresFromCsv(csv(row('S01', original)), 'test-key', geocoder);
  assert.deepEqual(queries, [original, cleaned]);
  assert.equal(result.withCoordinates, 1);
  assert.equal(result.stores[0].coordinateStatus, 'geocoded');
});

test('conflicting coordinates for the same address remain unresolved in address and keyword searches', async () => {
  const address = '경기 군포시 산본로 1';
  for (const endpoint of ['address', 'keyword']) {
    const geocoder = createStoreGeocoder({ fetch: async (url) => {
      if (endpoint === 'keyword' && new URL(url).pathname.includes('/address.')) return empty();
      const documents = endpoint === 'address' ? [
        addressDocument(address, '37.359', '126.932'), addressDocument(address, '37.3', '126.9'),
      ] : [
        { road_address_name: address, y: '37.359', x: '126.932' },
        { road_address_name: address, y: '37.3', x: '126.9' },
      ];
      return Response.json({ documents });
    } });
    const result = await loadStoresFromCsv(csv(row('S01', address)), 'test-key', geocoder);
    assert.equal(result.withCoordinates, 0);
    assert.equal(result.stores[0].coordinateStatus, 'failed');
  }
});

test('identical addresses deduplicate in-flight work; changed addresses/keys do not reuse cached coordinates', async () => {
  let time = 1000;
  let calls = 0;
  const geocoder = createStoreGeocoder({ now: () => time, fetch: async (url) => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return found('37.359', '126.932', new URL(url).searchParams.get('query'));
  } });
  const source = csv(row('S01', '경기 군포시 산본로 1'), row('S02', '경기 군포시 산본로 1'));
  const [first, second] = await Promise.all([
    loadStoresFromCsv(source, 'key-a', geocoder), loadStoresFromCsv(source, 'key-a', geocoder),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.withCoordinates, 2);
  assert.equal(second.withCoordinates, 2);
  await loadStoresFromCsv(source, 'key-a', geocoder);
  assert.equal(calls, 1);
  await loadStoresFromCsv(csv(row('S01', '경기 군포시 산본로 2')), 'key-a', geocoder);
  assert.equal(calls, 2);
  await loadStoresFromCsv(source, 'key-b', geocoder);
  assert.equal(calls, 3);
  time += 24 * 60 * 60 * 1000 + 1;
  await loadStoresFromCsv(source, 'key-a', geocoder);
  assert.equal(calls, 4);
});

test('one failed network row is isolated, transient errors retry and negative cache expires sooner than success', async () => {
  let time = 1000;
  let brokenCalls = 0;
  let noMatchCalls = 0;
  const geocoder = createStoreGeocoder({ now: () => time, fetch: async (url) => {
    const query = new URL(url).searchParams.get('query');
    if (query === '연결 오류') { brokenCalls++; throw new Error('private provider details'); }
    if (query === '없는 주소') { noMatchCalls++; return empty(); }
    return found('37.359', '126.932', query);
  } });
  const source = csv(row('broken', '연결 오류'), row('none', '없는 주소'), row('ok', '경기 군포시 산본로 1'));
  const first = await loadStoresFromCsv(source, 'test-key', geocoder);
  assert.equal(first.total, 3);
  assert.equal(first.withCoordinates, 1);
  assert.equal(brokenCalls, 1);
  assert.equal(noMatchCalls, 2);
  await loadStoresFromCsv(source, 'test-key', geocoder);
  assert.equal(brokenCalls, 1);
  assert.equal(noMatchCalls, 2);
  time += 16000;
  await loadStoresFromCsv(source, 'test-key', geocoder);
  assert.equal(brokenCalls, 2);
  assert.equal(noMatchCalls, 2);
  time += 5 * 60 * 1000;
  await loadStoresFromCsv(source, 'test-key', geocoder);
  assert.equal(noMatchCalls, 4);
  assert.ok(!JSON.stringify(first).includes('private provider details'));
});

test('authentication/quota errors suppress queued calls and remain distinct sanitized diagnostics', async () => {
  for (const [status, payload, expected] of [
    [401, { message: 'secret-key', code: -401 }, 'GEOCODING_AUTHENTICATION'],
    [429, { errorType: 'RequestThrottled' }, 'GEOCODING_QUOTA'],
    [400, { code: -10 }, 'GEOCODING_QUOTA'],
    [400, { code: -11 }, 'GEOCODING_QUOTA'],
  ]) {
    let calls = 0;
    const geocoder = createStoreGeocoder({ concurrency: 1, fetch: async () => {
      calls++;
      return Response.json(payload, { status });
    } });
    const result = await loadStoresFromCsv(csv(...Array.from({ length: 8 }, (_, index) => row(`S${index}`, `주소 ${index}`))), 'secret-key', geocoder);
    assert.equal(calls, 1);
    assert.equal(result.total, 8);
    assert.equal(result.withCoordinates, 0);
    assert.ok(result.warnings.every((warning) => warning.code === expected));
    assert.ok(!JSON.stringify(result).includes('secret-key'));
  }
});

test('the shared limiter bounds concurrent network requests across API batches', async () => {
  let active = 0;
  let highest = 0;
  const geocoder = createStoreGeocoder({ concurrency: 3, fetch: async (url) => {
    active++;
    highest = Math.max(highest, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    return found('37.359', '126.932', new URL(url).searchParams.get('query'));
  } });
  await Promise.all([0, 1].map((batch) => loadStoresFromCsv(csv(...Array.from({ length: 10 }, (_, index) => row(`S${index}`, `경기 군포시 산본로 ${batch * 10 + index + 1}`))), 'test-key', geocoder)));
  assert.equal(highest, 3);
});

test('GET rereads changed CSV, returns no-store, separates zero stores from validation/file failures', async () => {
  let text = header;
  let unreadable = false;
  let reads = 0;
  const { GET } = loadTypeScript('src/app/api/stores/route.ts', {
    '@/lib/stores': { loadStoresFromCsv, StoresDataError },
    'node:fs/promises': { readFile: async (filename) => {
      reads++;
      assert.ok(filename.endsWith(path.join('data', 'stores.csv')));
      if (unreadable) throw new Error('private filesystem path');
      return text;
    } },
  });
  const originalKey = process.env.KAKAO_REST_API_KEY;
  delete process.env.KAKAO_REST_API_KEY;
  try {
    const emptyResponse = await GET();
    assert.equal(emptyResponse.status, 200);
    assert.equal(emptyResponse.headers.get('Cache-Control'), 'no-store');
    assert.equal((await emptyResponse.json()).total, 0);
    text = csv(row('added', '신규 주소', '37.3', '126.9'));
    assert.equal((await (await GET()).json()).total, 1);
    text = csv(row('added', '수정 주소', '37.4', '127.0'));
    assert.equal((await (await GET()).json()).stores[0].address, '수정 주소');
    text = csv(row('added', '수정 주소', '37.4', '127.0', 'CLOSED'));
    assert.equal((await (await GET()).json()).total, 0);
    text = csv(row('duplicate', '주소'), row('duplicate', '다른 주소'));
    assert.equal((await GET()).status, 422);
    unreadable = true;
    const failure = await GET();
    assert.equal(failure.status, 500);
    assert.ok(!(await failure.text()).includes('private filesystem path'));
    assert.equal(reads, 6);
  } finally {
    if (originalKey === undefined) delete process.env.KAKAO_REST_API_KEY;
    else process.env.KAKAO_REST_API_KEY = originalKey;
  }
});
