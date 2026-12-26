(function () {
  "use strict";
  const { iconHtml, patchKey, judge, at, changedPatches, notesFor, known, diff, changedNumbers, dots, totalLabel, toHash, fromHash, FIELDS } = window.SkillLogCore;
  const INDEX = window.SKILLLOG_INDEX;
  const PATCHES = INDEX.patches.map(p => p.patch);
  const NOTE_URL = Object.fromEntries(INDEX.patches.map(p => [p.patch, p.url]));
  const UNKNOWN = "このパッチの内容は、公式の情報から復元できていません。";

  const state = { view: "job", job: INDEX.jobs[0].id, mode: "pvp", skill: "", left: "", right: "", only: false };
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pIdx = p => PATCHES.indexOf(p);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function loadJob(id, done) {
    const jobs = window.SKILLLOG_JOBS || {};
    if (jobs[id]) return done();
    const s = document.createElement("script");
    s.src = "data/" + encodeURIComponent(id) + ".js";
    s.onload = done;
    s.onerror = () => { $("table").innerHTML = `<div class="row"><div class="name"></div><div class="side"><p class="none">データを読めませんでした。</p></div><div class="side"></div></div>`; };
    document.head.appendChild(s);
  }

  function nameOf(act) {
    const keys = Object.keys(act.v).sort((a, b) => patchKey(b) - patchKey(a));
    for (const k of keys) if (act.v[k] && act.v[k].name) return act.v[k].name;
    return act.id;
  }
  const kindOf = c => c && c.kind ? c.kind : "";

  function paint(segs) {
    let out = "", run = "", kind = "eq";
    const end = () => { if (run) out += kind === "eq" ? run : `<span class="${kind}">${run}</span>`; run = ""; };
    for (const s of segs) {
      if (s.k !== kind || /buff|nerf/.test(s.k)) { end(); kind = s.k; }
      run += esc(s.t).replace(/\n/g, "<br>");
    }
    end();
    return out;
  }

  function metaHtml(s, other, which) {
    const items = FIELDS.filter(([k]) => s[k]).map(([k, label]) => {
      const v = esc(s[k]);
      const changed = other && (other[k] || "") !== s[k];
      const cls = which === "left" ? "old" : changed ? judge(label, other[k] || "", s[k]) : "";
      return `<span>${label} <b>${changed ? `<span class="${cls}">${v}</span>` : v}</b></span>`;
    });
    return items.length ? `<p class="meta">${items.join("")}</p>` : "";
  }
  function dotsHtml(s, other, which) {
    const mine = dots(s.text), theirs = other ? dots(other.text) : [];
    return mine.map((x, i) => {
      const y = theirs.length === mine.length ? theirs[i] : null, label = totalLabel(x);
      const changed = y && y.total !== x.total;
      const cls = !changed ? "" : which === "left" ? "old" : judge(label, y.total, x.total);
      const v = x.total.toLocaleString("ja-JP");
      return `<p class="dot">${esc(label)} <b>${changed ? `<span class="${cls}">${v}</span>` : v}</b>（${x.direct ? `${esc((x.cond || "") + (x.label === "威力" ? "威力" : "回復"))} ${x.direct.toLocaleString("ja-JP")} ＋ ` : ""}継続 ${x.power.toLocaleString("ja-JP")} × ${x.ticks} 回）</p>`;
    }).join("");
  }
  function sideHtml(s, other, d, which, isKnown) {
    const label = which === "left" ? state.left : state.right;
    const open = `<div class="side" data-label="パッチ ${esc(label)}">`;
    if (!isKnown) return `${open}<p class="none">${UNKNOWN}</p></div>`;
    if (!s) return `${open}<p class="none">このパッチには、このスキルがありません。</p></div>`;
    const body = d ? paint(which === "left" ? d.left : d.right) : esc(s.text || "").replace(/\n/g, "<br>");
    const lost = (s.unrestored || []).map(n => `<p class="unrest">復元できなかった変更（パッチノートの記述）：${esc(n).replace(/\n/g, "<br>")}</p>`).join("");
    const unseen = (s.unseen || []).filter(n => !((other && other.unseen) || []).includes(n)).map(n => `<p class="unrest">説明文に現れない変更（パッチノートの記述）：${esc(n).replace(/\n/g, "<br>")}</p>`).join("");
    return `${open}${metaHtml(s, other, which)}<p class="text">${body}</p>${dotsHtml(s, other, which)}${lost}${unseen}</div>`;
  }
  const sumItem = n => `<span class="item"><span class="k">${esc(n.label)}</span> ${esc(n.a)} → <span class="${n.cls}">${esc(n.b)}</span></span>`;

  function betweenHtml(versions) {
    const mid = changedPatches(versions, PATCHES).filter(p => pIdx(p) > pIdx(state.left) && pIdx(p) <= pIdx(state.right));
    return mid.length > 1 ? `<span class="kind">この間の変更：パッチ ${mid.join("、")}</span>` : "";
  }

  function rowHtml(act, linkName) {
    const kl = known(state.mode, state.left, INDEX), kr = known(state.mode, state.right, INDEX);
    const l = kl ? at(act.v, state.left) : null, r = kr ? at(act.v, state.right) : null;
    if (kl && kr && !l && !r) return "";
    if (!kr || (!kl && !r)) return "";
    const comparable = kl && kr;
    const isSame = comparable && same(l, r);
    if (state.view === "job" && state.only && isSame) return "";
    const status = !comparable ? ["t-unk", "比較できません"] : isSame ? ["t-same", "変更なし"] : !l ? ["t-add", "追加"] : !r ? ["t-rem", "削除"] : ["t-chg", "変更"];
    const d = comparable && l && r && !isSame ? diff(l.text || "", r.text || "", r) : null;
    const between = comparable && !isSame ? betweenHtml(act.v) : "";
    const name = nameOf(act);
    const nm = linkName
      ? `<button type="button" class="link" data-skill="${esc(act.id)}">${esc(name)}</button>`
      : `<span class="nm">${esc(name)}</span>`;
    const sum = d ? changedNumbers(l, r).map(sumItem).join("") : "";
    const notes = kl ? notesFor(act, state.left).map(n => `<p class="annot">注記：ゲーム内の説明文がこの文面になったのは、パッチ ${esc(n.patch)} です。効果は、それより前からこの文面のとおりでした。パッチノートの記述：${esc(n.text).replace(/\n/g, " ")}</p>`).join("") : "";
    return `<div class="row ${isSame ? "same" : ""}">
      <div class="name">${iconHtml(act.icon, name[0] || "")}<span>${nm}<span class="kind">${esc(kindOf(r || l))}</span><span class="tag ${status[0]}">${status[1]}</span>${between}</span></div>
      ${sideHtml(l, r, d, "left", kl)}${sideHtml(r, l, d, "right", kr)}
      ${sum ? `<div class="sum">${sum}</div>` : ""}${notes}
    </div>`;
  }

  function hpRowHtml(hp) {
    const l = at(hp, state.left), r = at(hp, state.right);
    if (l === null || r === null) return "";
    const isSame = l === r;
    if (state.only && isSame) return "";
    const f = v => v.toLocaleString("ja-JP");
    return `<div class="row hp ${isSame ? "same" : ""}">
      <div class="name"><span class="icon" aria-hidden="true">HP</span><span><span class="nm">最大 HP</span><span class="kind">ジョブごとの固定値</span><span class="tag ${isSame ? "t-same" : "t-chg"}">${isSame ? "変更なし" : "変更"}</span>${isSame ? "" : betweenHtml(hp)}</span></div>
      <div class="side" data-label="パッチ ${esc(state.left)}"><span class="big">${isSame ? f(l) : `<span class="old">${f(l)}</span>`}</span></div>
      <div class="side" data-label="パッチ ${esc(state.right)}"><span class="big">${isSame ? f(r) : `<span class="${judge("最大HP", l, r)}">${f(r)}</span>`}</span></div>
    </div>`;
  }

  function fill(sel, items, value) {
    sel.innerHTML = items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
    sel.value = value;
  }

  function render() {
    const single = PATCHES.length < 2;
    if (single) { state.left = state.right = PATCHES[0]; }
    else {
      if (pIdx(state.left) < 0 || pIdx(state.left) >= PATCHES.length - 1) state.left = PATCHES[PATCHES.length - 2];
      if (pIdx(state.right) <= pIdx(state.left)) state.right = PATCHES[pIdx(state.left) + 1];
    }
    const job = window.SKILLLOG_JOBS[state.job], set = job[state.mode];
    const short = a => a.id.slice(a.id.indexOf("/") + 1);
    const byName = set.actions.find(a => short(a) === state.skill);
    if (!set.actions.some(a => a.id === state.skill)) state.skill = byName ? byName.id : set.actions.length ? set.actions[0].id : "";
    $("mode-pvp").setAttribute("aria-pressed", state.mode === "pvp");
    $("mode-pve").setAttribute("aria-pressed", state.mode === "pve");
    $("btn-only").setAttribute("aria-pressed", state.only);
    let jobsHtml = "", role = null;
    for (const j of INDEX.jobs) {
      if (j.role !== role) { jobsHtml += (role === null ? "" : "</span>") + `<span class="role">`; role = j.role; }
      const face = j.icon ? `<img src="${esc(j.icon)}" alt="" width="40" height="40">` : esc(j.name[0]);
      jobsHtml += `<button type="button" class="job" data-job="${esc(j.id)}" aria-pressed="${j.id === state.job}" aria-label="${esc(j.name)}" title="${esc(j.name)}">${face}</button>`;
    }
    $("jobs").innerHTML = jobsHtml + "</span>";
    fill($("sel-left"), (single ? PATCHES : PATCHES.slice(0, -1)).map(p => [p, "パッチ " + p]), state.left);
    fill($("sel-right"), (single ? PATCHES : PATCHES.filter(p => pIdx(p) > pIdx(state.left))).map(p => [p, "パッチ " + p]), state.right);
    $("sel-left").disabled = $("sel-right").disabled = single;
    $("note-left").href = NOTE_URL[state.left];
    $("note-right").href = NOTE_URL[state.right];
    $("back-wrap").hidden = state.view !== "skill";
    $("btn-only").hidden = state.view !== "job";
    $("history-win").hidden = state.view !== "skill";

    const modeName = state.mode === "pvp" ? "PvP" : "PvE";
    const jobIcon = job.icon ? `<img class="job-icon" src="${esc(job.icon)}" alt="" width="24" height="24">` : "";
    const head = `<div class="row head"><div>スキル</div><div>パッチ ${esc(state.left)}</div><div>パッチ ${esc(state.right)}</div></div>`;
    const empty = msg => `<div class="row"><div class="name"></div><div class="side"><p class="none">${msg}</p></div><div class="side"></div></div>`;
    let rows = "";
    if (state.view === "job") {
      $("table-title").innerHTML = `${jobIcon}${esc(job.name)}　${modeName}`;
      if (set.hp) rows += hpRowHtml(set.hp);
      let section = null;
      for (const a of set.actions) {
        const html = rowHtml(a, true);
        if (!html) continue;
        if (a.section !== section) { section = a.section; rows += `<div class="row sec"><div>${esc(section)}</div></div>`; }
        rows += html;
      }
      if (!known(state.mode, state.right, INDEX)) rows += empty(UNKNOWN);
      rows = rows || empty("選んだ二つのパッチの間で、変わったスキルはありません。");
    } else {
      const act = set.actions.find(a => a.id === state.skill);
      $("table-title").innerHTML = `${jobIcon}${esc(job.name)}　${modeName}　${esc(act ? nameOf(act) : "")}`;
      rows = (act && rowHtml(act, false)) || empty(known(state.mode, state.right, INDEX) ? "選んだ二つのパッチには、このスキルがありません。" : UNKNOWN);
      const ch = act ? changedPatches(act.v, PATCHES).filter(p => known(state.mode, PATCHES[pIdx(p) - 1], INDEX)) : [];
      $("chips").innerHTML = ch.length
        ? ch.map(p => `<button type="button" class="btn" data-patch="${esc(p)}" aria-pressed="${state.right === p && state.left === PATCHES[pIdx(p) - 1]}">パッチ ${esc(p)}</button>`).join("")
        : `<span class="none">選べるパッチの範囲では、変わっていません。</span>`;
    }
    $("table").innerHTML = head + rows;
    syncUrl(set, short);
  }
  let lastHash = null, lastPage = null;
  function syncUrl(set, short) {
    const cur = set.actions.find(a => a.id === state.skill);
    const unique = cur && set.actions.filter(a => short(a) === short(cur)).length === 1;
    const hash = "#" + toHash(state, cur ? (unique ? short(cur) : cur.id) : "");
    const page = state.view + "/" + state.job + (state.view === "skill" ? "/" + state.skill : "");
    if (hash === lastHash) { lastPage = page; return; }
    try { history[lastPage !== null && page !== lastPage ? "pushState" : "replaceState"](null, "", hash); } catch (e) { location.hash = hash; }
    lastHash = hash; lastPage = page;
  }
  function readUrl() {
    const h = fromHash(location.hash);
    if (h.job && !INDEX.jobs.some(j => j.id === h.job)) delete h.job;
    for (const k of ["left", "right"]) if (h[k] && pIdx(h[k]) < 0) delete h[k];
    Object.assign(state, h);
    lastHash = location.hash; lastPage = null;
  }
  const show = () => loadJob(state.job, render);

  function start() {
    let listScroll = 0;
    const backToList = () => { if (state.view === "job") window.scrollTo(0, listScroll); };
    $("btn-back").onclick = () => { state.view = "job"; show(); backToList(); };
    $("mode-pvp").onclick = () => { state.mode = "pvp"; state.view = "job"; show(); };
    $("mode-pve").onclick = () => { state.mode = "pve"; state.view = "job"; show(); };
    $("btn-only").onclick = () => { state.only = !state.only; show(); };
    $("jobs").addEventListener("click", e => {
      const b = e.target.closest("button[data-job]");
      if (b) { state.job = b.dataset.job; state.view = "job"; show(); }
    });
    $("sel-left").onchange = e => { state.left = e.target.value; show(); };
    $("sel-right").onchange = e => { state.right = e.target.value; show(); };
    $("table").addEventListener("click", e => {
      const b = e.target.closest("button[data-skill]");
      if (b) { listScroll = window.scrollY; state.skill = b.dataset.skill; state.view = "skill"; show(); window.scrollTo(0, 0); }
    });
    $("chips").addEventListener("click", e => {
      const b = e.target.closest("button[data-patch]");
      if (b) { state.right = b.dataset.patch; state.left = PATCHES[pIdx(b.dataset.patch) - 1]; show(); }
    });
    const root = document.documentElement;
    let theme = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    try { theme = localStorage.getItem("skilllog-theme") || theme; } catch (e) {}
    const applyTheme = () => { root.dataset.theme = theme; $("btn-theme").textContent = theme === "dark" ? "テーマ：ダーク" : "テーマ：ライト"; };
    $("btn-theme").onclick = () => { theme = theme === "dark" ? "light" : "dark"; try { localStorage.setItem("skilllog-theme", theme); } catch (e) {} applyTheme(); };
    applyTheme();
    window.addEventListener("popstate", () => { readUrl(); show(); backToList(); });
    window.addEventListener("hashchange", () => { if (location.hash !== lastHash) { readUrl(); show(); } });
    readUrl();
    show();
  }
  start();
})();
