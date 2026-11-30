(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HrInterpret = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const GENERIC = new Set(["سامانه", "فرآیند", "پروژه", "ماژول", "مستقل", "تحلیل", "طراحی", "کامل", "جامع", "پرسنل", "حساب"]);
  const EXTRA = {
    p1: ["جذب و استخدام", "جذب", "استخدام", "هدکانت"],
    p2: ["خروج پرسنل", "تسویه حساب", "تسویه", "استعفا", "قطع همکاری", "خروج اضطراری"],
    p3: ["اتوماسیون اداری", "دبیرخانه", "اتوماسیون"],
    p4: ["بهبود فرآیند قراردادها", "قراردادها", "قرارداد"],
    p5: ["ارزیابی عملکرد", "cdc"],
    p6: ["هوشمندسازی مستندات", "هوشمندسازی", "مستندات"],
    p7: ["ثبت مساله", "ثبت مسئله"]
  };

  function norm(value) {
    const fa = "۰۱۲۳۴۵۶۷۸۹";
    const ar = "٠١٢٣٤٥٦٧٨٩";
    let s = String(value || "");
    for (let i = 0; i < 10; i++) s = s.split(fa[i]).join(String(i)).split(ar[i]).join(String(i));
    return s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim();
  }

  function aliasesFor(project) {
    const set = new Set(EXTRA[project.id] || []);
    const add = (value) => {
      const v = norm(value).replace(/^فرآیند\s+/, "").replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
      if (v.length >= 3 && !GENERIC.has(v)) set.add(v);
    };
    add(project.name);
    add(String(project.name).replace(/\(.*?\)/g, ""));
    (project.processes || []).forEach((item) => add(item.name));
    if (project.targetProcess) add(project.targetProcess.name);
    return [...set].sort((a, b) => b.length - a.length);
  }

  function findHits(text, projects) {
    const hits = [];
    projects.forEach((project) => {
      aliasesFor(project).forEach((alias) => {
        let from = 0;
        const hay = norm(text).toLowerCase();
        const needle = alias.toLowerCase();
        while (from < hay.length) {
          const idx = hay.indexOf(needle, from);
          if (idx < 0) break;
          hits.push({ idx, len: alias.length, project });
          from = idx + alias.length;
        }
      });
    });
    hits.sort((a, b) => a.idx - b.idx || b.len - a.len);
    const kept = [];
    hits.forEach((hit) => {
      const overlaps = kept.some((prev) => !(hit.idx + hit.len <= prev.idx || prev.idx + prev.len <= hit.idx));
      if (overlaps) return;
      const last = kept[kept.length - 1];
      if (last && last.project.id === hit.project.id) return;
      kept.push(hit);
    });
    return kept;
  }

  function infer(text) {
    const clean = norm(text);
    let progress = null;
    const pct = clean.match(/(\d{1,3})\s*(?:درصد|٪|%)/);
    if (pct) {
      const n = Number(pct[1]);
      if (n >= 0 && n <= 100) progress = n;
    }
    let tone = null;
    let needsManager = null;
    if (/لانچ شد|لانچ‌شده|تمام شد|بسته شد|کامل شد/.test(clean) && !/نشده|هنوز/.test(clean)) tone = "green";
    else if (/منتظر مدیر|نظر مدیر|پلن مدیر|همسویی با مدیر|تصمیم مدیر|جلسه با مدیر|ابلاغ پلن/.test(clean) && !/برگزار شد/.test(clean)) {
      tone = "violet";
      needsManager = true;
    } else if (/گیر|بلوکه|متوقف|معلق|هنوز|منتظر|نشده|معطل/.test(clean)) tone = "amber";
    else if (/تست|جلسه|در حال|شروع|انجام شد|برگزار/.test(clean)) tone = "blue";

    let statusText = null;
    const explicit = clean.match(/وضعیت(?:ش|شو)?\s*(?:رو|را)?\s*(?:عوض کن(?:\s+به)?|بکن(?:\s+به)?|کن(?:\s+به)?|شد|بشه|به)\s+([^،.]{2,70})/);
    if (explicit) statusText = explicit[1].trim();
    else if (/دستورالعمل/.test(clean) && /منتظر|نشده|گیر|هنوز/.test(clean)) statusText = "منتظر انتشار دستورالعمل";
    else if (tone === "green") statusText = "لانچ‌شده";
    else if (tone === "violet") {
      const waiting = clean.match(/منتظر\s+([^،.]{3,48})/);
      statusText = waiting ? "منتظر " + waiting[1].trim() : "منتظر مدیر";
    } else if (tone === "amber") {
      const waiting = clean.match(/منتظر\s+([^،.]{3,42})/);
      statusText = waiting ? "منتظر " + waiting[1].trim() : "گیر کرده";
    } else if (tone === "blue") statusText = clean.split("،")[0].slice(0, 64);

    let remaining = null;
    const rem = clean.match(/(?:باقی\s*مانده|گام بعدی|کار بعدی)\s*[:：-]?\s*(.+)$/);
    if (rem) remaining = rem[1].trim();
    else if (tone === "amber" || tone === "violet") remaining = clean;

    let done = null;
    if (/انجام شد|برگزار شد|لانچ|تمام شد|بسته شد/.test(clean)) done = clean;

    return { progress, tone, statusText, needsManager, remaining, done };
  }

  function actionFrom(project, text) {
    const clean = norm(text);
    const inferred = infer(clean);
    return {
      type: "update_project",
      projectId: project.id,
      projectName: project.name,
      updateText: clean,
      newProgress: inferred.progress,
      newStatusText: inferred.statusText,
      newStatusTone: inferred.tone,
      appendDone: null,
      newRemaining: inferred.remaining,
      needsManager: inferred.needsManager,
      managerTag: inferred.needsManager ? "نیازمند نظر مدیر" : null,
      processUpdates: []
    };
  }

  function interpretLocally(raw, projects) {
    const text = norm(raw);
    const list = Array.isArray(projects) ? projects : [];
    const actions = [];
    let rest = text;
    const createRe = /(?:یک|یه)\s+پروژه(?:\s+جدید)?(?:\s+هم)?\s*(?:رو\s+)?(?:به\s+اسم|به\s+نام|با\s+نام|تحت\s+عنوان)?\s+(.+?)\s*(?:رو|را)?\s*(?:اضافه کن|اضافه بکن|بساز|تعریف کن|ایجاد کن)(?=$|[\s،؛.\n])/gi;
    rest = rest.replace(createRe, (full, name) => {
      const cleanName = norm(name).replace(/^(یک|یه|پروژه)\s+/g, "").trim();
      if (cleanName.length < 2) return " ";
      const cursor = /cursor|کرسر/i.test(full);
      const hamra = /همرا|بیزاجی/.test(full);
      actions.push({
        type: "create_project",
        group: cursor ? "cursor" : "new",
        name: cleanName,
        platform: cursor ? "Cursor" : hamra ? "سامانه همرا (بیزاجی)" : "ماژول HR & Staff",
        statusText: "تازه‌تعریف‌شده",
        statusTone: "blue",
        progress: 0,
        done: "پروژه با ویس ثبت شد.",
        remaining: "",
        needsManager: /مدیر/.test(full),
        managerTag: /مدیر/.test(full) ? "نیازمند نظر مدیر" : "",
        processes: []
      });
      return " ";
    });

    const hits = findHits(rest, list);
    if (hits.length === 1) {
      actions.push(actionFrom(hits[0].project, rest));
    } else if (hits.length > 1) {
      hits.forEach((hit, index) => {
        const start = hit.idx;
        const end = index + 1 < hits.length ? hits[index + 1].idx : rest.length;
        const chunk = rest.slice(start, end).replace(/[؛،\s]+$/g, "").trim();
        if (chunk) actions.push(actionFrom(hit.project, chunk));
      });
    }

    return { transcript: text, actions, engine: "local" };
  }

  function repairResult(result, originalText, projects) {
    const text = norm(originalText || (result && result.transcript) || "");
    const actions = Array.isArray(result && result.actions) ? result.actions : [];
    if (!actions.length) return interpretLocally(text, projects);
    actions.forEach((action) => {
      if (action.type !== "update_project") return;
      const current = norm(action.updateText || "");
      const name = norm(action.projectName || "");
      if (current.length < 18 || current === name || current === "پروژه " + name) {
        const local = interpretLocally(text, projects);
        const same = (local.actions || []).find((item) => item.type === "update_project" && item.projectId === action.projectId);
        action.updateText = same && same.updateText ? same.updateText : text;
      }
      if (!action.newStatusText || !action.newStatusTone) {
        const inferred = infer(action.updateText || text);
        if (!action.newStatusText) action.newStatusText = inferred.statusText;
        if (!action.newStatusTone) action.newStatusTone = inferred.tone;
        if (action.newProgress == null) action.newProgress = inferred.progress;
        if (!action.newRemaining) action.newRemaining = inferred.remaining;
      }
    });
    return { transcript: result.transcript || text, actions, engine: result.engine || "gemini" };
  }

  function chooseResult(geminiResult, text, projects) {
    const local = interpretLocally(text, projects);
    const localUpdates = (local.actions || []).filter((action) => action.type === "update_project");
    if (!geminiResult || !Array.isArray(geminiResult.actions) || !geminiResult.actions.length) return local;
    const repaired = repairResult(geminiResult, text, projects);
    if (localUpdates.length === 1) {
      const gemUpdates = repaired.actions.filter((action) => action.type === "update_project");
      if (gemUpdates.length !== 1 || gemUpdates[0].projectId !== localUpdates[0].projectId) return local;
      gemUpdates[0].updateText = localUpdates[0].updateText;
      if (!gemUpdates[0].newStatusText) gemUpdates[0].newStatusText = localUpdates[0].newStatusText;
      if (!gemUpdates[0].newStatusTone) gemUpdates[0].newStatusTone = localUpdates[0].newStatusTone;
      if (gemUpdates[0].newProgress == null) gemUpdates[0].newProgress = localUpdates[0].newProgress;
      if (!gemUpdates[0].newRemaining) gemUpdates[0].newRemaining = localUpdates[0].newRemaining;
    }
    return repaired;
  }

  return { interpretLocally, repairResult, chooseResult, norm };
});
