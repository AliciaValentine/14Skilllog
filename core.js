(function (root) {
  "use strict";

  const patchKey = p => { const [a, b = "0"] = String(p).split("."); return Number(a) * 100 + Number(b.padEnd(2, "0")); };

  const half = s => String(s).replace(/[０-９．，％]/g, c => "0123456789.,%"["０１２３４５６７８９．，％".indexOf(c)]);
  const num = s => { const m = half(s).replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
  const val = s => /^Instant$/i.test(String(s)) ? 0 : num(s);

  const LOWER_BETTER = new Set(["キャスト", "リキャスト", "消費MP", "蓄積時間"]);
  const NEUTRAL = new Set(["修得レベル"]);
  const FIELDS = [["level", "修得レベル"], ["cast", "キャスト"], ["recast", "リキャスト"], ["cost", "消費MP"], ["range", "距離"], ["radius", "範囲"]];

  function judge(label, a, b, ov) {
    const x = val(a), y = val(b);
    if (x === null || y === null || x === y) return "chg";
    const arrow = y > x ? "inc" : "dec";
    const listed = list => Array.isArray(list) && list.some(t => half(t) === half(b));
    if (ov && listed(ov.buff)) return "buff " + arrow;
    if (ov && listed(ov.nerf)) return "nerf " + arrow;
    if (!label || NEUTRAL.has(label)) return "chg";
    return ((LOWER_BETTER.has(label) ? y < x : y > x) ? "buff " : "nerf ") + arrow;
  }
  const labelBefore = s => (s.match(/([^\s　：。、]+)：$/) || [])[1];

  function at(v, patch) {
    const limit = patchKey(patch);
    let cur, best = -1;
    for (const p of Object.keys(v)) {
      const k = patchKey(p);
      if (k <= limit && k > best) { best = k; cur = v[p]; }
    }
    return cur === undefined ? null : cur;
  }
  function changedPatches(v, patches) {
    return patches.filter((p, i) => i > 0 && p in v && JSON.stringify(v[p]) !== JSON.stringify(at(v, patches[i - 1])));
  }
  function notesFor(act, left) {
    return (act.notes || []).filter(n => patchKey(n.patch) > patchKey(left)).sort((a, b) => patchKey(a.patch) - patchKey(b.patch));
  }
  function known(mode, patch, index) {
    return mode !== "pvp" || patchKey(patch) >= patchKey(index.pvpSince);
  }

  const NUM = "[0-9０-９][0-9０-９,，.．]*[%％]?";
  const isNum = t => /^[0-9０-９]/.test(t);
  const tokens = s => String(s).match(new RegExp(NUM + "|[\\s\\S]", "g")) || [];
  function diff(a, b, ov) {
    const A = tokens(a), B = tokens(b), n = A.length, m = B.length;
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const left = [], right = [];
    let dels = [], inss = [];
    const flush = () => {
      const dn = dels.filter(isNum), inn = inss.filter(s => isNum(s.t));
      let k = 0;
      for (const t of dels) left.push({ t, k: "old" });
      for (const s of inss) right.push({ t: s.t, k: isNum(s.t) && k < dn.length && dn.length === inn.length ? judge(labelBefore(b.slice(0, s.o)), dn[k++], s.t, ov) : "chg" });
      dels = []; inss = [];
    };
    const off = []; let o = 0; for (const x of B) { off.push(o); o += x.length; }
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { flush(); left.push({ t: A[i], k: "eq" }); right.push({ t: B[j], k: "eq" }); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) dels.push(A[i++]);
      else { inss.push({ t: B[j], o: off[j] }); j++; }
    }
    while (i < n) dels.push(A[i++]);
    while (j < m) { inss.push({ t: B[j], o: off[j] }); j++; }
    flush();
    return { left, right };
  }

  const DOT_LABEL = /^(威力|回復力)$/;
  const dotKind = line => (String(line || "").match(/継続ダメージ|継続回復/) || [])[0];
  const totalLabel = d => (d.label === "威力" ? "総威力" : "総回復") + (d.cond ? `（${d.cond}）` : "");
  function dots(text) {
    const lines = String(text || "").split("\n"), out = [];
    let from = 0;
    lines.forEach((line, i) => {
      const kind = dotKind(line);
      const p = kind && (lines[i + 1] || "").match(/^(威力|回復力)：(.+)$/);
      const t = p && (lines[i + 2] || "").match(/^効果時間：(.+)秒$/);
      const power = p && num(p[2]), seconds = t && num(t[1]);
      if (!power || !seconds) return;
      const before = lines.slice(from, i), ticks = Math.floor(seconds / 3);
      const add = (direct, cond) => out.push({ kind, label: p[1], ...(cond ? { cond } : {}), direct, power, seconds, ticks, total: direct + power * ticks });
      const combo = /^コンボボーナス：/.test(line)
        ? before.map(x => x.match(new RegExp("^(コンボ時.*)" + p[1] + "：(.+)$"))).filter(m => m && num(m[2])) : [];
      if (combo.length) combo.forEach(m => add(num(m[2]), m[1]));
      else {
        const hit = before.filter(x => x.startsWith(p[1] + "：")).pop();
        add((hit && num(hit.slice(p[1].length + 1))) || 0);
      }
      from = i + 3;
    });
    return out;
  }

  function changedNumbers(l, r) {
    const out = [];
    for (const [k, label] of FIELDS) {
      const a = l[k] || "", b = r[k] || "";
      if (a !== b && a && b) out.push({ label, a, b, cls: judge(label, a, b) });
    }
    const pick = t => {
      const m = {}, lines = String(t || "").split("\n");
      lines.forEach((line, i) => {
        const re = new RegExp("([^\\s　：。、]+)：(" + NUM + ")", "g");
        let x;
        while ((x = re.exec(line))) {
          const kind = x.index === 0 && DOT_LABEL.test(x[1]) && dotKind(lines[i - 1]);
          const k = kind ? "継続" : x[1] === "回復力" ? "回復" : x[1];
          (m[k] = m[k] || []).push(x[2]);
        }
      });
      return m;
    };
    const a = pick(l.text), b = pick(r.text);
    for (const k of Object.keys(a)) {
      if (!(k in b) || a[k].length !== b[k].length) continue;
      a[k].forEach((x, i) => { if (x !== b[k][i]) out.push({ label: k, a: x, b: b[k][i], cls: judge(k, x, b[k][i], r) }); });
    }
    const da = dots(l.text), db = dots(r.text);
    if (da.length === db.length) da.forEach((x, i) => {
      const y = db[i], label = totalLabel(x);
      if (x.kind === y.kind && x.cond === y.cond && x.total !== y.total) out.push({ label, a: String(x.total), b: String(y.total), cls: judge(label, x.total, y.total) });
    });
    return out;
  }

  const escAttr = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const iconHtml = (src, letter) => src
    ? `<img class="icon" src="${escAttr(src)}" alt="" width="40" height="40" loading="lazy">`
    : `<span class="icon" aria-hidden="true">${escAttr(letter)}</span>`;

  function toHash(state, skillName) {
    const parts = [["job", state.job], ["mode", state.mode], ["left", state.left], ["right", state.right]];
    if (state.view === "skill") parts.push(["skill", skillName || state.skill]);
    else if (state.only) parts.push(["only", "1"]);
    return parts.map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
  }
  function fromHash(hash) {
    const text = String(hash || "").replace(/^#/, "");
    if (!text) return {};
    const q = new URLSearchParams(text), out = {};
    const job = q.get("job"), mode = q.get("mode"), skill = q.get("skill");
    if (job && /^[a-z]+$/.test(job)) out.job = job;
    if (mode === "pvp" || mode === "pve") out.mode = mode;
    for (const k of ["left", "right"]) if (/^\d+\.\d+$/.test(q.get(k) || "")) out[k] = q.get(k);
    if (skill) out.skill = skill;
    out.view = skill ? "skill" : "job";
    out.only = !skill && q.get("only") === "1";
    return out;
  }

  const api = { iconHtml, patchKey, half, num, judge, at, changedPatches, notesFor, known, tokens, diff, changedNumbers, dots, totalLabel, toHash, fromHash, FIELDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SkillLogCore = api;
})(typeof window !== "undefined" ? window : globalThis);
