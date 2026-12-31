/* بەشی داتا. هەر گۆڕانکارییەک یەک دێڕە کە لە هەردوو فۆڵدەردا دەنووسرێت پێش ئەوەی بەرنامەکە بڵێت پاشەکەوت کرا.
   fs(ops): کردارەکان بە ڕیز جێبەجێ دەکات. {k:read|append|write|del|move|list, f:فۆڵدەر, p:ڕێچکە, d:دەق, b:1 ئەگەر base64, must:1 ئەگەر سەرنەکەوت ئەوانی دوای جێبەجێ ناکرێن} → [{e:0|errno, d}] */
(root => {
  const COLLS = ['units', 'rosters', 'parties', 'settings', 'pay'], ROTATE = 1 << 20;
  const enc = new TextEncoder(), dec = new TextDecoder();

  /* SHA-256 (crypto.subtle لەم جۆرە پەڕەیەدا نییە) */
  const K = new Uint32Array(64), H0 = new Uint32Array(8);
  { let n = 0; for (let i = 2; n < 64; i++) { let p = 1; for (let j = 2; j * j <= i; j++) if (i % j == 0) { p = 0; break; } if (p) { if (n < 8) H0[n] = (i ** .5 % 1) * 2 ** 32; K[n++] = (i ** (1 / 3) % 1) * 2 ** 32; } } }
  function sha(s) {
    const m = typeof s == 'string' ? enc.encode(s) : s, l = m.length, n = (l + 72) >> 6 << 6, b = new Uint8Array(n), v = new DataView(b.buffer), h = H0.slice(), w = new Uint32Array(64);
    b.set(m); b[l] = 128; v.setUint32(n - 8, l / 2 ** 29); v.setUint32(n - 4, l << 3);
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = v.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10); }
      let [a, B, c, d, e, f, g, q] = h;
      for (let i = 0; i < 64; i++) {
        const t = q + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & B ^ a & c ^ B & c) | 0;
        q = g; g = f; f = e; e = d + t | 0; d = c; c = B; B = a; a = t + u | 0;
      }
      h[0] += a; h[1] += B; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += q;
    }
    let r = ''; for (const x of h) r += x.toString(16).padStart(8, '0'); return r;
  }

  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pipe = async (u, t) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
  const gzip = s => pipe(enc.encode(s), new CompressionStream('gzip')), gunzip = async u => dec.decode(await pipe(u, new DecompressionStream('gzip')));

  /* هەمان شێوەی فایلی بەرنامەی ویندۆز، بۆیە کۆپی تەواو لە نێوانیاندا دەگوازرێتەوە */
  const seal = b => `{"sum":"${sha(b)}","body":${b}}\n`, HEAD = 81;
  const unseal = s => { s = s.replace(/[\r\n]+$/, ''); const b = s.slice(HEAD, -1); return s.startsWith('{"sum":"') && s.endsWith('}') && sha(b) == s.slice(8, 72) ? b : null; };
  const lineOf = r => { const j = JSON.stringify(r); return sha(j).slice(0, 16) + ' ' + j + '\n'; };
  const obj = x => x && typeof x == 'object' && !Array.isArray(x);
  const fresh = () => ({ v: 1, seq: 0, time: '', meta: {}, docs: Object.fromEntries(COLLS.map(c => [c, {}])) });
  const clean = d => { const o = fresh().docs; for (const c of COLLS) if (obj(d?.[c])) for (const k in d[c]) if (obj(d[c][k])) o[c][k] = d[c][k]; return o; };
  const parse = s => { if (!s) return null; try { const b = unseal(s); if (!b) return null; const x = JSON.parse(b); return Number.isSafeInteger(x.seq) && obj(x.docs) ? { v: 1, seq: x.seq, time: String(x.time || ''), meta: obj(x.meta) ? x.meta : {}, docs: clean(x.docs) } : null; } catch { return null; } };
  const readLog = s => { const out = []; for (const l of (s || '').split('\n')) { if (l.length < 18 || l[16] != ' ') continue; const j = l.slice(17); if (sha(j).slice(0, 16) != l.slice(0, 16)) continue; try { const r = JSON.parse(j); if (Number.isSafeInteger(r.seq)) out.push(r); } catch { } } return out; };
  const apply = (s, r) => { if (r.reset) { s.docs = fresh().docs; s.meta = {}; } for (const [c, i, v] of r.w || []) if (s.docs[c]) { if (v) s.docs[c][i] = v; else delete s.docs[c][i]; } for (const k in r.m || {}) if (r.m[k]) s.meta[k] = r.m[k]; else delete s.meta[k]; s.seq = r.seq; s.time = r.t || s.time; };
  const count = d => COLLS.reduce((n, c) => n + Object.keys(d[c]).length, 0);
  /* هەمان ناوەڕۆک بە هەر ڕیزبەندییەک */
  const canon = x => Array.isArray(x) ? '[' + x.map(canon) + ']' : obj(x) ? '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])) + '}' : JSON.stringify(x);
  const two = n => String(n).padStart(2, '0'), stamp = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;
  const BK = /^backup_(\d{4}-\d\d-\d\d)_(\d\d-\d\d)-\d\d_(\d+)\.json\.gz$/, PH = /^([\w-]{1,80})\.(jpg|png|webp)$/, TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  const README = '\ufeffئەم فۆڵدەرە داتای بەرنامەی هێڵکارییەکەی تێدایە. تکایە مەیسڕەوە.\r\n\r\ndata.json: هەموو داتاکان\r\nchanges.log: تۆماری هەر گۆڕانکارییەک\r\nphotos: وێنەی کەسەکان\r\nbackups: باک‌ئەپەکان\r\n';

  root.OrgStore = async (fs, opt = {}) => {
    const S = { notice: '', extra: null, err: ['', '', ''], draft: '' };
    let st = fresh(), pre2 = '', chain = Promise.resolve(), snapT = 0, logSize = 0, lastBackup = 0, lastAt = 0, dirty = false, bad = new Set(), mirrorLag = false;
    const pf = (f, p) => f == 2 ? pre2 + p : p, op = (k, f, p, x = {}) => ({ k, f, p: pf(f, p), ...x });
    const one = async o => (await fs([o]))[0], read = async (f, p, b) => { const r = await one(op('read', f, p, b ? { b: 1 } : {})); return r.e ? null : r.d; }, list = async (f, p) => (await one(op('list', f, p))).d || [];
    const serial = fn => { const r = chain.then(fn, fn); chain = r.catch(() => { }); return r; };
    const dirs = () => S.extra ? [0, 1, 2] : [0, 1];

    async function folder(f) {
      const [a, b, o, l] = (await fs(['data.json', 'data.prev.json', 'changes.old.log', 'changes.log'].map(p => op('read', f, p)))).map(r => r.e ? null : r.d);
      const cur = parse(a), prev = parse(b), recs = [...readLog(o), ...readLog(l)], bases = [cur, prev, fresh()].filter(Boolean).sort((x, y) => y.seq - x.seq), found = !!(a || b || recs.length);
      let best = null, hole = false; const written = cur ? cur.seq : -1;
      for (const s of bases) { let h = false; for (const r of recs) if (r.seq > s.seq) { if (r.reset || r.seq == s.seq + 1) apply(s, r); else h = true; } if (!best || s.seq > best.seq) { best = s; hole = h; } }
      return { st: best, found, hole, damaged: a != null && !cur, max: Math.max(best.seq, ...recs.map(r => r.seq)), log: l || '', cur, written };
    }
    async function backups(f) { return (await list(f, 'backups')).map(x => ({ m: BK.exec(x.n), s: x.s })).filter(x => x.m).map(x => ({ name: x.m[0], date: x.m[1], time: x.m[2].replace('-', ':'), seq: +x.m[3], size: x.s })).sort((a, b) => a.name < b.name ? 1 : -1); }
    async function readBackup(f, n) { const d = await read(f, 'backups/' + n, 1); if (!d) return null; try { return parse(await gunzip(un64(d))); } catch { return null; } }
    async function keep(s) { const had = new Set((await list(0, 'backups')).map(x => x.n)); let t = Date.now(), n; do n = `backup_${stamp(new Date(t))}_${s.seq}.json.gz`; while (had.has(n) && (t += 1000)); const d = b64(await gzip(seal(JSON.stringify(s)))); const r = await fs(dirs().map(f => op('write', f, 'backups/' + n, { d, b: 1 }))); if (r.every(x => x.e)) throw Error('backup'); return n; }

    /* وێنەی تەواوی داتاکە دەنووسێتەوە. کۆنەکە وەک data.prev.json دەمێنێتەوە */
    async function snapshot() {
      clearTimeout(snapT); snapT = 0; const s = seal(JSON.stringify(st)), rot = logSize > (opt.rotate || ROTATE);
      for (const f of dirs()) {
        const r = await fs([op('write', f, 'data.new.json', { d: s, must: 1 }), op('move', f, 'data.json', { to: pf(f, 'data.prev.json') }), op('move', f, 'data.new.json', { to: pf(f, 'data.json') })]);
        S.err[f] = r[0].e || r[2].e ? 'e' + (r[0].e || r[2].e) : ''; if (S.err[f]) { bad.add(f); continue; } bad.delete(f);
        if (rot || f == 2 && mirrorLag) await fs([op('move', f, 'changes.log', { to: pf(f, 'changes.old.log') })]);
        const t = await one(op('list', f, '')); const have = new Set((t.d || []).map(x => x.n)); if (!have.has('data.prev.json')) await one(op('write', f, 'data.prev.json', { d: s })); if (!have.has('مەیسڕەوە.txt')) await one(op('write', f, 'مەیسڕەوە.txt', { d: README }));
      }
      if (rot) logSize = 0; mirrorLag = false; dirty = false; if (bad.size > 1 && bad.has(0) && bad.has(1)) throw Error('disk');
    }
    const soon = () => { dirty = true; if (!snapT) snapT = setTimeout(() => serial(snapshot).catch(() => { }), opt.delay ?? 700); };

    async function commit(r) {
      const rec = { seq: st.seq + 1, t: new Date().toISOString(), ...r }, d = lineOf(rec);
      const x = await fs([op('append', 0, 'changes.log', { d }), op('append', 1, 'changes.log', { d })]);
      if (x[0].e && x[1].e) { const c = st; st = { ...st, docs: structuredClone(st.docs), meta: { ...st.meta } }; apply(st, rec); try { await snapshot(); } catch (e) { st = c; throw Error('disk'); } return; }
      x.forEach((v, f) => { if (v.e) { bad.add(f); S.err[f] = 'e' + v.e; } });
      apply(st, rec); logSize += d.length; soon();
      if (S.extra && !mirrorLag) fs([op('append', 2, 'changes.log', { d })]).then(v => { if (v[0].e) { S.err[2] = 'e' + v[0].e; mirrorLag = true; } }, () => { mirrorLag = true; });
    }

    /* هەر وێنە و باک‌ئەپێک لە فۆڵدەرێکدا نەبێت، لە ئەوی ترەوە کۆپی دەکرێت */
    async function sync() {
      const F = dirs(), L = []; for (const f of F) L[f] = { photos: new Set((await list(f, 'photos')).filter(x => PH.test(x.n) && x.s > 0).map(x => x.n)), backups: new Set((await list(f, 'backups')).filter(x => BK.test(x.n) && x.s > 0).map(x => x.n)) };
      for (const k of ['photos', 'backups']) for (const n of new Set(F.flatMap(f => [...L[f][k]]))) { const miss = F.filter(f => !L[f][k].has(n)); if (!miss.length) continue; const d = await read(F.find(f => L[f][k].has(n)), k + '/' + n, 1); if (d) await fs(miss.map(f => op('write', f, k + '/' + n, { d, b: 1 }))); }
    }
    async function backup(force) {
      if (!force && (st.seq == lastBackup || !count(st.docs))) return; if (force && st.seq == lastBackup && lastAt && Date.now() - lastAt < 1000) return; await keep(st); lastBackup = st.seq; lastAt = Date.now();
      const days = new Set(), lim = stamp(new Date(Date.now() - 90 * 864e5)).slice(0, 10), l = await backups(0), del = l.filter((b, i) => { if (i < 20) { days.add(b.date); return false; } if (days.has(b.date) || b.date < lim) return true; days.add(b.date); return false; });
      if (del.length) await fs(dirs().flatMap(f => del.map(b => op('del', f, 'backups/' + b.name))));
    }
    const replace = async docs => { if (count(st.docs)) await backup(true); await commit({ reset: true, w: COLLS.flatMap(c => Object.entries(docs[c]).map(([i, v]) => [c, i, v])) }); await snapshot(); };
    const addPhoto = async (id, type, d) => { const x = Object.keys(TYPES).find(k => TYPES[k] == type); if (!x || !/^[\w-]{1,80}$/.test(id) || !d) return false; const r = await fs(dirs().map(f => op('write', f, `photos/${id}.${x}`, { d, b: 1 }))); if (r[0].e && r[1].e) throw Error('disk'); return true; };

    /* ---- خوێندنەوەی سەرەتا ---- */
    async function attach() { pre2 = ''; const r = await one({ k: 'list', f: 2, p: '' }); if (r.e) return false; pre2 = (r.d || []).some(x => x.n == 'data.json' || x.n == 'changes.log') ? '' : 'OrgChart-Data/'; return true; }
    const X = [await folder(0), await folder(1)], found = X.some(x => x.found);
    let [best, other] = X[1].st.seq > X[0].st.seq || X[1].st.seq == X[0].st.seq && X[1].st.time > X[0].st.time ? [X[1], X[0]] : X;
    st = best.st; const differ = other.st.seq > 0 && canon(other.st.docs) != canon(st.docs), max = Math.max(X[0].max, X[1].max), damaged = X.some(x => x.damaged);
    if (differ) await keep(other.st).catch(() => { });
    if (found && !st.seq) for (const f of [0, 1]) for (const b of await backups(f)) { if (st.seq) break; const s = await readBackup(f, b.name); if (s) { st = s; S.notice = 'فایلی سەرەکی تێکچوو بوو، داتاکان لە دوا باک‌ئەپەوە گەڕێنرانەوە.'; } }
    if (found && !st.seq && damaged) S.notice = 'فایلەکانی داتا تێکچوون و باک‌ئەپێکی ساغ نەدۆزرایەوە. ئەگەر کۆپییەکت هەیە، لە ڕێکخستنەکان بیگەڕێنەرەوە.'; else if (damaged && !S.notice) S.notice = 'فایلێکی داتا تێکچوو بوو و لە کۆپییەکەی ترەوە چاک کرایەوە.';
    logSize = Math.max(X[0].log.length, X[1].log.length);
    const equal = X.every(x => x.cur && x.st.seq == st.seq) && !differ;
    if (!equal || X.some(x => x.hole) || max > st.seq) {
      /* دێڕە پچڕاوەکان لە تۆمارە نوێیەکە جیا دەکرێنەوە، بۆ ئەوەی هەرگیز بە هەڵە نەگەڕێنەوە */
      const s = stamp(); for (const f of [0, 1]) { if (X[f].damaged) await one(op('move', f, 'data.json', { to: `damaged_${s}.json` })); if (X[f].hole || X[f].max > st.seq || X[f].st.seq < st.seq && X[f].found) await one(op('move', f, 'changes.log', { to: `changes.${s}.log` })); }
      st.seq = Math.max(st.seq, max) + (X.some(x => x.hole) || max > st.seq ? 1 : 0); if (st.seq || found) { logSize = 0; } await snapshot();
    } else if (X.some(x => x.written < st.seq)) soon();
    S.draft = await read(0, 'draft.json') ?? await read(1, 'draft.json') ?? '';
    { const l = await backups(0); if (l[0]) lastBackup = l[0].seq; }
    if (opt.extra) { S.extra = opt.extra; const ok = await attach(); if (!ok) { S.err[2] = 'open'; mirrorLag = true; } }
    serial(async () => { if (S.extra && !S.err[2]) { const c = await folder(2); if (c.st.seq > 0 && canon(c.st.docs) != canon(st.docs) && c.st.seq >= st.seq) await keep(c.st).catch(() => { }); await snapshot(); } await sync(); await backup(false); }).catch(() => { });

    return Object.assign(S, {
      docs: () => structuredClone(st.docs), seq: () => st.seq, backups: () => backups(0),
      save: w => serial(() => { for (const x of w) if (!Array.isArray(x) || !COLLS.includes(x[0]) || typeof x[1] != 'string' || !x[1] || x[1].length > 128 || x[2] != null && !obj(x[2])) throw Error('invalid'); return w.length ? commit({ w }) : 0; }),
      setDraft: t => serial(async () => { S.draft = t; const r = await fs([0, 1].map(f => t ? op('write', f, 'draft.json', { d: t }) : op('del', f, 'draft.json'))); if (r[0].e && r[1].e) throw Error('disk'); }),
      addPhoto: (type, d) => serial(async () => { const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); if (!await addPhoto(id, type, d)) throw Error('invalid'); return id; }),
      settle: () => serial(async () => { if (dirty || bad.size) await snapshot(); }), backup: () => serial(() => backup(true)), autoBackup: () => serial(() => backup(false)),
      restore: n => serial(async () => { let s = null; if (BK.test(n)) for (const f of dirs()) s ??= await readBackup(f, n); if (!s) throw Error('invalid'); await replace(s.docs); }),
      full: () => serial(async () => { const photos = []; const seen = new Set(); for (const f of [0, 1]) for (const x of await list(f, 'photos')) { const m = PH.exec(x.n); if (!m || seen.has(m[1])) continue; const d = await read(f, 'photos/' + x.n, 1); if (d) { seen.add(m[1]); photos.push({ id: m[1], type: TYPES[m[2]], data: d }); } } return seal(JSON.stringify({ format: 'orgchart-full', time: new Date().toISOString(), docs: st.docs, photos })); }),
      import: u8 => serial(async () => { let x = null; try { const t = u8[0] == 0x1f && u8[1] == 0x8b ? await gunzip(u8) : dec.decode(u8), b = unseal(t); x = b && JSON.parse(b); } catch { } if (!obj(x?.docs)) throw Error('invalid'); const d = clean(x.docs); if (!count(d)) throw Error('invalid'); for (const p of Array.isArray(x.photos) ? x.photos : []) await addPhoto(String(p.id), p.type, p.data); await replace(d); }),
      /* فۆڵدەری سێیەم. ئەگەر داتای پێشووی تێدابوو ون نابێت */
      setExtra: name => serial(async () => { S.err[2] = ''; S.extra = null; pre2 = ''; mirrorLag = false; bad.delete(2); if (!name) return 'off'; if (!await attach()) throw Error('open'); const c = await folder(2); S.extra = name; let r = 'on'; if (c.st.seq > 0 && canon(c.st.docs) != canon(st.docs)) { if (!count(st.docs)) { await sync(); await commit({ reset: true, w: COLLS.flatMap(k => Object.entries(c.st.docs[k]).map(([i, v]) => [k, i, v])) }); r = 'adopted'; } else { await keep(c.st); r = 'kept'; } } if (c.found && c.max >= st.seq) await one(op('move', 2, 'changes.log', { to: pf(2, `changes.${stamp()}.log`) })); await snapshot(); if (S.err[2]) throw Error('open'); await sync(); await backup(true); return r; })
    });
  };
  root.OrgStore.sha = sha; root.OrgStore.b64 = b64;
})(typeof window == 'undefined' ? globalThis : window);
