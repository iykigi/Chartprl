/* پردێک لە نێوان ڕووکارەکە و بەرنامەی ئایفۆندا */
(() => {
  const native = o => webkit.messageHandlers.org.postMessage(JSON.stringify(o)).then(JSON.parse);
  const ku = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const T = t => window.orgApp.toast?.(t), b64 = async b => OrgStore.b64(new Uint8Array(await b.arrayBuffer()));
  const subs = {}; let D = null, S = null, pend = [], timer = 0, chain = Promise.resolve(), info = null;
  const first = native({ op: 'info' }).then(async i => { S = await OrgStore(ops => native({ op: 'fs', ops }).then(r => r.r), { extra: i.extra }); D = S.docs(); if (S.notice) setTimeout(() => T(S.notice), 900); return S; });
  const snapOf = c => ({ docs: Object.entries(D[c]).map(([id, v]) => ({ id, data: () => v })), metadata: { fromCache: false } });
  const fire = c => (subs[c] || []).forEach(f => f(snapOf(c)));
  /* هەموو نووسینەکانی یەک کردار پێکەوە پاشەکەوت دەکرێن: یان هەمووی یان هیچ */
  function flush() {
    clearTimeout(timer); timer = 0; const b = pend; pend = []; if (!b.length) return chain; const w = b.flatMap(x => x.w);
    return chain = chain.then(() => S.save(w)).then(() => { for (const [c, i, v] of w) if (v) D[c][i] = v; else delete D[c][i]; new Set(w.map(x => x[0])).forEach(fire); b.forEach(x => x.ok()); hint(); }, e => { b.forEach(x => x.no(e)); T('پاشەکەوت نەکرا. لەوانەیە شوێنی بەتاڵ لە ئایفۆنەکەدا نەمابێت. گۆڕانکارییەکە تۆمار نەبوو.'); });
  }
  const write = w => new Promise((ok, no) => { pend.push({ w: JSON.parse(JSON.stringify(w)), ok, no }); if (!timer) timer = setTimeout(flush, 0); });
  const db = { collection: c => ({ onSnapshot(f, bad) { (subs[c] ??= []).push(f); first.then(() => setTimeout(() => f(snapOf(c))), bad); } }), doc: p => { const [c, i] = p.split('/'); return { set: v => write([[c, i, v]]), delete: () => write([[c, i, null]]) }; }, many: l => write(l.map(([c, i, v]) => [c, i, v ?? null])) };
  /* فایل بە لیستی ناردنی ئایفۆن: AirDrop، Files، Print، WhatsApp و هتد */
  const share = async (name, blob) => { const r = await native({ op: 'share', name: name.replace(/\.sql\.txt$/, '.sql'), d: await b64(blob) }); if (!r.ok) throw Object.assign(Error('declined'), { code: r.e ? 'failed' : 'declined' }); };
  const caps = { db, assets: { async upload(b) { return { id: await S.addPhoto(b.type, await b64(b)) }; }, async delete() { } }, downloads: { async save({ filename, data }) { await share(filename, data instanceof Blob ? data : new Blob([data])); return { status: 'saved' }; } } };
  /* تا فۆڵدەرێکی هەمیشەیی هەڵنەبژێردرێت، یەک جار بیری دەخاتەوە */
  let hinted = false; const hint = () => { if (hinted || S.extra) return; hinted = true; try { if (localStorage.getItem('org-hint')) return; localStorage.setItem('org-hint', '1'); } catch { } setTimeout(() => T('بۆ ئەوەی بە سڕینەوەی بەرنامەکە داتا نەفەوتێت، لە ڕێکخستنەکان فۆڵدەرێکی iCloud هەڵبژێرە.'), 5200); };

  /* نووسینی ناتەواو لە فۆڕمەکاندا */
  let snap = null, last = '', dt = 0; const keep = () => { clearTimeout(dt); dt = 0; if (!snap || !S) return; let s = ''; try { const o = snap(); s = o.form ? JSON.stringify(o) : ''; } catch { } if (s !== last) { last = s; return S.setDraft(s).catch(() => { last = null; }); } };
  const soon = () => { if (!dt) dt = setTimeout(keep, 120); }; for (const t of ['input', 'change', 'click', 'submit', 'close', 'keyup']) document.addEventListener(t, soon, true);
  const all = async () => { await keep(); await flush(); };
  let lastBackup = Date.now(); const rest = async () => { await all(); await S?.settle(); if (Date.now() - lastBackup > 6e5) { lastBackup = Date.now(); await S.autoBackup(); } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest().catch(() => { }); }); setInterval(() => rest().catch(() => { }), 18e5);
  window.claude = { use: async n => { await first; return caps[n] || null; }, hot: { snapshot(f) { snap = f; }, ready(start) { first.then(s => { let d = {}; try { d = JSON.parse(s.draft || '{}'); } catch { } last = s.draft || ''; start(d); }, e => { document.body.insertAdjacentHTML('afterbegin', '<p style="padding:80px 20px 20px">داتاکان نەخوێنرانەوە: ' + esc(e.message) + '</p>'); }); } } };

  /* ڕەنگی کات و باتری لە سەرەوە، و لەرەی کەم لە کاتی هەڵگرتنی کارتێک */
  const root = document.documentElement; let mode = null;
  const theme = () => { const m = root.dataset.mode || ''; if (m !== mode) { mode = m; native({ op: 'theme', mode: m }).catch(() => { }); } };
  new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ['data-mode'] }); theme();
  navigator.vibrate = () => { native({ op: 'haptic' }).catch(() => { }); return true; };

  /* ---- شوێنی داتا و باک‌ئەپ ---- */
  const btn = (a, t, x = '') => `<button class="btn" data-oa="${a}" ${x}>${t}</button>`, line = (t, s, b = '') => `<div class="rw or"><span><b>${t}</b><small>${s}</small></span>${b}</div>`;
  const day = b => `${ku(b.date.split('-').map(Number).reverse().join('/'))}، ${ku(b.time)}`, good = e => e ? '<b>ئێستا نانووسرێت. داتاکە لە فۆڵدەرەکەی تردا پارێزراوە.</b>' : 'نوێیە و ساغە';
  const style = '<style>.rw.or{cursor:default;grid-template-columns:1fr auto}.rw.or+.or::before{inset-inline:16px 0}.or:hover{background:none}.or>span{min-width:0}.or small bdi{display:inline-block;overflow-wrap:anywhere}.or .btn{min-height:44px}</style>';
  const inner = () => `${style}<h3>فۆڵدەری هەمیشەیی</h3><div class="gp">${S.extra ? line(`<bdi>${esc(S.extra)}</bdi>`, S.err[2] ? '<b>ئێستا ناکرێتەوە. دووبارە هەڵیبژێرەوە.</b>' : 'نوێیە و ساغە', btn('noextra', 'لابردن')) + (S.err[2] ? line('هەڵبژاردنەوە', 'هەمان فۆڵدەر هەڵبژێرە', btn('extra', 'هەڵبژاردن')) : '') : line('فۆڵدەرێک هەڵبژێرە', 'لە iCloud Drive یان لە On My iPhone', btn('extra', 'هەڵبژاردن'))}</div><p class="note">iOS لەگەڵ سڕینەوەی هەر بەرنامەیەک فۆڵدەرەکانی ناوی دەسڕێتەوە. ئەم فۆڵدەرە هی خۆتە و دەمێنێتەوە. دوای دامەزراندنەوە هەمان فۆڵدەر هەڵبژێرەوە و داتاکان دەگەڕێنەوە.</p>
<h3>فۆڵدەرەکانی ناو بەرنامەکە</h3><div class="gp">${line('فۆڵدەری یەکەم', 'لە ئەپی Files دەیبینیت. ' + good(S.err[0]))}${line('فۆڵدەری دووەم', 'شاراوەیە. ' + good(S.err[1]))}</div><p class="note">هەر گۆڕانکارییەک یەکسەر لە هەردووکیاندا پاشەکەوت دەبێت. لەگەڵ باک‌ئەپی iCloud ی ئایفۆنەکەش هەڵدەگیرێن.</p>
<h3>باک‌ئەپ و گەڕانەوە</h3><div class="gp">${line('باک‌ئەپ ئێستا', 'خۆکارانەش هەڵدەگیرێت', btn('now', 'هەڵگرتن'))}${info.map(b => line(day(b), ku(Math.max(1, Math.round(b.size / 1024))) + ' KB', btn('back', 'گەڕاندنەوە', `data-n="${esc(b.name)}"`))).join('')}</div>
<h3>گواستنەوە لەگەڵ ویندۆز یان ئایفۆنێکی تر</h3><div class="gp">${line('ناردنی کۆپی تەواو', 'لەگەڵ وێنە و مووچەکان', btn('full', 'ناردن'))}${line('هێنانەوەی کۆپی تەواو', 'شوێنی هەموو داتاکانی ئێستا دەگرێتەوە', btn('imp', 'هەڵبژاردن'))}</div>`;
  const load = async () => { info = (await S.backups()).slice(0, 12); const e = document.getElementById('oa'); if (e) e.innerHTML = inner(); };
  const html = () => { load().catch(() => { }); return `<div id="oa">${info ? inner() : ''}</div>`; };
  const bad = x => { if (x.code == 'declined') return; T(x.message == 'invalid' ? 'ئەم فایلە کۆپییەکی ساغی ئەم بەرنامەیە نییە. داتاکانت دەستیان لێنەدراوە.' : x.message == 'open' ? 'لەم فۆڵدەرەدا نەنووسرا. فۆڵدەرێکی تر هەڵبژێرە.' : 'ئەم کارە سەرکەوتوو نەبوو. داتاکانت دەستیان لێنەدراوە.'); };
  const pick = document.createElement('input'); pick.type = 'file'; pick.id = 'oaf'; pick.hidden = true; pick.onchange = async () => { const f = pick.files[0]; if (!f) return; try { await all(); await S.import(new Uint8Array(await f.arrayBuffer())); location.reload(); } catch (x) { bad(x); } finally { pick.value = ''; } };
  document.addEventListener('DOMContentLoaded', () => document.body.append(pick));
  let sure = null;
  document.addEventListener('click', async e => {
    const b = e.target.closest?.('[data-oa]'); if (!b) return; const a = b.dataset.oa, n = b.dataset.n;
    if ((a == 'back' || a == 'imp') && sure !== b) { sure = b; const o = b.textContent; b.textContent = 'دڵنیایت؟'; b.classList.add('pri'); setTimeout(() => { if (sure === b) sure = null; b.textContent = o; b.classList.remove('pri'); }, 4000); return; }
    sure = null; if (a == 'imp') return pick.click(); b.disabled = true;
    try {
      await all();
      if (a == 'now') { await S.backup(); await load(); T('باک‌ئەپ هەڵگیرا'); }
      else if (a == 'extra') { const r = await native({ op: 'pick' }); if (r.name) { let k; try { k = await S.setExtra(r.name); } catch (x) { await S.setExtra(''); await native({ op: 'drop' }); await load(); throw x; } if (k == 'adopted') return location.reload(); await load(); T(k == 'kept' ? 'داتای پێشووی ناو فۆڵدەرەکە وەک باک‌ئەپ هەڵگیرا' : 'لێرەش هەر گۆڕانکارییەک پاشەکەوت دەبێت'); } }
      else if (a == 'noextra') { await S.setExtra(''); await native({ op: 'drop' }); await load(); }
      else if (a == 'full') await share(`OrgChart ${new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}.orgdata`, new Blob([await S.full()]));
      else if (a == 'back') { await S.restore(n); location.reload(); }
    } catch (x) { bad(x); } finally { b.disabled = false; }
  });
  window.orgApp = { html, ios: true, full: on => native({ op: 'full', on: !!on }) }; window.orgApp.full(false).catch(() => { });
})();
