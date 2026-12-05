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
    return s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, "").replace(/\s+/g, " ").trim();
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
    else if (/بستام|بررسی\s+آقای|نظر\s+بستام|تایید\s+بستام|تأیید\s+بستام/.test(clean)) tone = "amber";
    else if (/منتظر مدیر|نظر مدیر|پلن مدیر|همسویی با مدیر|تصمیم مدیر|جلسه با مدیر|ابلاغ پلن/.test(clean) && !/برگزار شد/.test(clean)) {
      tone = "violet";
      needsManager = true;
    } else if (/گیر|بلوکه|متوقف|معلق|هنوز|منتظر|نشده|معطل/.test(clean)) tone = "amber";
    else if (/تست|جلسه|در حال|شروع|انجام شد|برگزار/.test(clean)) tone = "blue";

    let statusText = null;
    const explicit = clean.match(/وضعیت(?:ش|شو)?\s*(?:رو|را)?\s*(?:عوض کن(?:\s+به)?|بکن(?:\s+به)?|کن(?:\s+به)?|شد|بشه|به)\s+([^،.]{2,70})/);
    if (explicit) statusText = explicit[1].trim();
    else if (/دستورالعمل/.test(clean) && /منتظر|نشده|گیر|هنوز/.test(clean)) statusText = "منتظر انتشار دستورالعمل";
    else if (tone === "green") statusText = "در حال اجرا";
    else if (tone === "amber" && /بستام/.test(clean)) statusText = "گیرکرده";
    else if (tone === "violet") {
      const waiting = clean.match(/منتظر\s+([^،.]{3,48})/);
      statusText = waiting ? "منتظر " + waiting[1].trim() : "منتظر مدیر";
    } else if (tone === "amber") {
      const waiting = clean.match(/منتظر\s+([^،.]{3,42})/);
      statusText = waiting ? "منتظر " + waiting[1].trim() : "گیر کرده";
    } else if (tone === "blue") statusText = clean.split("،")[0].slice(0, 64);

    let remaining = null;
    const rem = clean.match(/(?:باقی\s*مانده|گام بعدی|کار بعدی)\s*[:：-]?\s*(.+)$/);
    if (rem) remaining = polishReport(rem[1]);

    let done = null;
    if (/انجام شد|برگزار شد|لانچ|تمام شد|بسته شد/.test(clean)) done = clean;

    return { progress, tone, statusText, needsManager, remaining, done };
  }

  function mentionedProcess(project, text) {
    const hay = norm(text);
    const items = [].concat(project.processes || [], project.targetProcess ? [project.targetProcess] : []);
    let best = "";
    items.forEach((item) => {
      const name = norm(item.name).replace(/^فرآیند\s+/, "");
      if (name.length >= 3 && hay.indexOf(name) >= 0 && name.length > best.length) best = item.name;
    });
    return best;
  }

  function polishReport(text) {
    let s = norm(text);
    if (!s) return "";
    s = s
      .replace(/^(خب|ببین|آره|سلام)[،.\s]+/g, "")
      .replace(/من\s+(?:می\s*خوام|میخوام)\s+(?:یه\s+|یک\s+)?(?:آپدیت|گزارش)\s+(?:بدم|بگم|کنم)\s*/g, "")
      .replace(/(?:یه|یک)\s+آپدیتی?\s+(?:بدم|بگم|کنم)\s*/g, "")
      .replace(/(?:در خصوص|راجع به|درباره)\s+(?:یکی از\s+)?پروژه\s*ها[،]?\s*/g, "")
      .replace(/(^|[\s،])(?:در خصوص|راجع به|درباره)\s+پروژه\s+\S+\s*/g, "$1")
      .replace(/(?:صرف|فقط|تنها)\s+پروژه\s+/g, "")
      .replace(/دوباره\s+مجدداً?\s+پیگیری کردم|مجدداً?\s+پیگیری کردم|دوباره\s+پیگیری کردم/g, "پیگیری مجدد انجام شد")
      .replace(/از اون طرف/g, "")
      .replace(/گفتن که/g, "اعلام شد که")
      .replace(/گفتن/g, "اعلام شد")
      .replace(/منتشر می\s*شه/g, "منتشر می‌شود")
      .replace(/نمی\s*شه/g, "نمی‌شود")
      .replace(/می\s*شه/g, "می‌شود")
      .replace(/الان هم از اون سه روز هم گذشته ولی/g, "مهلت سه روزه گذشته است اما")
      .replace(/از اون سه روز هم گذشته/g, "مهلت سه روزه گذشته است")
      .replace(/ولی /g, "اما ")
      .replace(/دیگه/g, "دیگر")
      .replace(/اعلام شد تا /g, "اعلام شد که تا ")
      .replace(/اما مهلت سه روزه گذشته است اما/g, "اما مهلت سه روزه گذشته است و")
      .replace(/هنوز نشده/g, "هنوز انجام نشده است")
      .replace(/پیگیری مجدد انجام شد\s+اعلام شد/g, "پیگیری مجدد انجام شد و اعلام شد")
      .replace(/(^|[\s،])من\s+/g, "$1")
      .replace(/\s+/g, " ")
      .replace(/^[،\s]+/, "")
      .trim();
    if (wantsNewProject(text)) {
      s = s
        .replace(/^(?:یه|یک)\s+پروژه(?:\s+جدید)?\s*(?:رو\s+|را\s+)?(?:به\s+اسم|به\s+نام|با\s+نام|تحت\s+عنوان)\s+/g, "پروژه ")
        .replace(/\s+(?:(?:رو|را)\s+)?(?:اضافه کن|اضافه بکن|بساز|تعریف کن|ایجاد کن|ثبت کن)(?=\s|[.،:]|$)/g, " تعریف شد")
        .replace(/\s+با\s+(?=فرآیند)/g, ". شامل ")
        .replace(/\s+/g, " ")
        .trim();
    }
    const sentences = s.split(/(?<=[.؟!])\s+/).map((part) => part.trim()).filter((part) => part.length > 8);
    const pool = sentences.length ? sentences : [s];
    s = pool.slice(0, 4).join(" ").replace(/\s+/g, " ").trim();
    if (s && !/[.؟!]$/.test(s)) s += ".";
    return s;
  }

  function contentWords(text) {
    const stop = {
      من: 1, که: 1, رو: 1, را: 1, از: 1, به: 1, با: 1, این: 1, اون: 1, آن: 1, یک: 1, یه: 1,
      برای: 1, تا: 1, در: 1, هم: 1, شد: 1, است: 1, هست: 1, بود: 1, شده: 1, می: 1, های: 1, ها: 1,
      پروژه: 1, کن: 1, کنم: 1, بدم: 1, گفت: 1, ولی: 1, اما: 1, اگر: 1, روی: 1, باید: 1, الان: 1,
      حالا: 1, بعد: 1, قبل: 1, هنوز: 1, خیلی: 1, فقط: 1, صرف: 1, تنها: 1, یکی: 1, باشه: 1, باشد: 1
    };
    const seen = [];
    norm(text).split(/[^\u0600-\u06FF0-9a-zA-Z]+/).forEach((word) => {
      if (word.length < 3 || stop[word] || seen.indexOf(word) >= 0) return;
      seen.push(word);
    });
    return seen;
  }

  function wordHits(needles, haystack) {
    return needles.filter((word) => haystack.some((other) => other.indexOf(word) >= 0 || word.indexOf(other) >= 0)).length;
  }

  function faithful(report, transcript) {
    const heard = contentWords(transcript);
    const said = contentWords(report);
    if (!heard.length) return said.length > 0;
    if (!said.length) return false;
    const covers = wordHits(heard, said) / heard.length;
    const invented = said.filter((word) => !heard.some((other) => other.indexOf(word) >= 0 || word.indexOf(other) >= 0)).length / said.length;
    const nums = norm(transcript).match(/[0-9۰-۹]+/g) || [];
    const written = norm(report);
    if (nums.some((num) => written.indexOf(num) < 0)) return false;
    return covers >= 0.34 && invented <= 0.5;
  }

  function looksRaw(updateText, transcript) {
    const report = norm(updateText);
    const heard = norm(transcript);
    if (!report) return true;
    if (heard && report === heard) return true;
    if (/آپدیت|می\s*خوام|می‌خوام|در خصوص|من یه|من یک/.test(report)) return true;
    if (heard && report.length > 140 && report.length >= heard.length * 0.9) return true;
    return false;
  }

  function ensureReport(action, source) {
    if (!action || action.type !== "update_project") return;
    const heard = norm(source || "");
    const basis = heard || norm(action.updateText || "");
    if (looksRaw(action.updateText, heard) || (heard && !faithful(action.updateText, heard))) {
      action.updateText = polishReport(basis);
    }
    if (action.processNote && (looksRaw(action.processNote, heard) || (heard && !faithful(action.processNote, heard)))) {
      action.processNote = action.updateText;
    }
  }

  function spokenStatus(text) {
    const clean = norm(text);
    if (!clean) return "";
    const commanded = clean.match(/وضعیت(?:ش|شو)?\s*(?:رو|را)?\s*(?:عوض کن(?:\s+به)?|تغییر بده(?:\s+به)?|بکن(?:\s+به)?|کن(?:\s+به)?|بگذار|بذار|شد|بشه|به)\s+([^،.]{2,40})/);
    if (commanded) return canonicalStatus(commanded[1], "");
    if (/لانچ شد|لانچ‌شده|لانچ شده/.test(clean) && !/نشده|هنوز/.test(clean)) return "در حال اجرا";
    const named = clean.match(/وضعیت(?:ش|شو)?\s+(?:رو\s+|را\s+)?(?:به\s+)?(در حال اجرا|در حال انجام|در حال اصلاح فرآیند|در حال تحلیل|تست ذینفعان|گیرکرده|گیر کرده|متوقف|منتظر انتشار|منتظر مدیر|لانچ‌شده|لانچ شده)/);
    return named ? canonicalStatus(named[1], "") : "";
  }

  function statusFromNote(text) {
    const inferred = infer(text);
    if (inferred.tone !== "green" && inferred.tone !== "amber" && inferred.tone !== "violet") return null;
    const fallback = inferred.tone === "violet" ? "منتظر مدیر" : (inferred.tone === "green" ? "در حال اجرا" : "گیرکرده");
    return {
      statusText: canonicalStatus(inferred.statusText || "", fallback),
      tone: inferred.tone,
      needsManager: inferred.tone === "violet"
    };
  }

  function actionFrom(project, text) {
    const clean = norm(text);
    const inferred = infer(clean);
    const spoken = spokenStatus(clean);
    const fromNote = spoken ? null : statusFromNote(clean);
    const processName = mentionedProcess(project, clean);
    const statusText = spoken || (fromNote ? fromNote.statusText : "");
    const tone = spoken ? toneOfLabel(spoken, inferred.tone) : (fromNote ? fromNote.tone : "");
    const needsManager = spoken ? /منتظر مدیر|نظر مدیر/.test(spoken) : !!(fromNote && fromNote.needsManager);
    return {
      type: "update_project",
      projectId: project.id,
      projectName: project.name,
      segment: clean,
      updateText: polishReport(clean),
      newProgress: inferred.progress,
      newStatusText: statusText,
      newStatusTone: tone,
      appendDone: null,
      newRemaining: inferred.remaining,
      needsManager: needsManager,
      managerTag: needsManager ? "منتظر مدیر" : "",
      processName: processName || null,
      processNote: processName ? polishReport(clean) : null
    };
  }

  function wantsNewProject(text) {
    const s = norm(text);
    if (/پروژه\s+جدید|سرفصل\s+جدید|پروژه\s+تازه/.test(s)) return true;
    return /(?:اضافه کن|اضافه کنم|تعریف کن|تعریف کنم|ایجاد کن|ایجاد کنم|بساز|بسازم|ثبت کن|ثبت کنم)/.test(s)
      && /(?:یک|یه)\s+پروژه|پروژه\s+جدید|سرفصل\s+جدید/.test(s);
  }

  function canonicalStatus(label, fallback) {
    const text = norm(label);
    if (!text) return fallback || "در حال انجام";
    if (/لانچ|در حال اجرا/.test(text)) return "در حال اجرا";
    if (/منتظر\s*مدیر|نظر مدیر/.test(text)) return "منتظر مدیر";
    if (/منتظر انتشار/.test(text)) return "منتظر انتشار";
    if (/گیر|متوقف|بلوکه|معلق/.test(text)) return "گیرکرده";
    if (/اصلاح/.test(text)) return "در حال اصلاح فرآیند";
    if (/تحلیل/.test(text)) return "در حال تحلیل";
    if (/ذینفع|uat/i.test(text)) return "تست ذینفعان";
    if (/در حال انجام/.test(text)) return "در حال انجام";
    return text.length <= 40 ? text : (fallback || "در حال انجام");
  }

  function toneOfLabel(label, fallback) {
    const text = norm(label);
    if (/لانچ|در حال اجرا/.test(text)) return "green";
    if (/مدیر/.test(text)) return "violet";
    if (/گیر|متوقف|تاخیر|تأخیر|بلوکه|معلق/.test(text)) return "amber";
    if (fallback === "green" || fallback === "blue" || fallback === "amber" || fallback === "violet") return fallback;
    return "blue";
  }

  function cleanProcessName(value) {
    let name = norm(value)
      .replace(/^(?:فرآیند|زیر\s*شاخه|زیرشاخه)\s+/, "")
      .replace(/^(?:یک|یه|و)\s+/, "")
      .replace(/\s+(?:است|هست|داره|دارد|باشه|باشد)$/g, "")
      .replace(/[.:؛!?؟]+$/g, "")
      .trim();
    if (name.length < 2 || name.length > 50) return "";
    if (/^(?:جدید|پروژه|وضعیت|در حال|سه|دو|چهار|داره|دارد|است|هست|کن|کنم|باشه|باشد)$/.test(name)) return "";
    return "فرآیند " + name;
  }

  function fallbackName(text) {
    let s = norm(text);
    s = s.replace(/^(?:خب|ببین|آره|سلام)\s+/, "");
    s = s.replace(/^(?:من\s+)?(?:می\s*خوام|میخوام|لطفا)\s+/, "");
    s = s.replace(/^(?:یه|یک)\s+پروژه(?:\s+جدید)?\s*(?:رو\s+)?(?:تعریف کنم|اضافه کنم|بسازم|ایجاد کنم|ثبت کنم|تعریف کن|اضافه کن|بساز)?\s*/, "");
    s = s.replace(/^(?:به\s+اسم|به\s+نام|با\s+نام|اسمش|نامش)\s+/, "");
    const cut = s.split(/\s+(?:با|که|دارای|شامل|وضعیت|فرآیند|زیر)|[،.؟!:：]/)[0].trim();
    if (cut.length >= 2 && !/^(?:پروژه|جدید)$/.test(cut)) return cut.slice(0, 60);
    return "پروژه جدید";
  }

  function guessProjectName(text) {
    const s = norm(text);
    const named = s.match(/(?:به\s+اسم|به\s+نام|با\s+نام|تحت\s+عنوان|اسمش|نامش)\s+(.+?)(?=\s+(?:با|که|دارای|شامل|وضعیت|فرآیند|سه|دو|چهار|پنج)|[،.؟!:：]|$)/);
    if (named) {
      const name = norm(named[1]).replace(/^(?:یک|یه|پروژه|جدید)\s+/g, "").replace(/\s+(?:رو|را|است|هست|باشد|باشه)$/g, "").trim();
      if (name.length >= 2 && name.length <= 70) return name;
    }
    const colon = s.match(/پروژه(?:\s+جدید)?\s*[:：-]\s*([^،.؟!]{2,70})/);
    if (colon) {
      const name = norm(colon[1]).replace(/^(?:یک|یه|جدید)\s+/g, "").trim();
      if (name.length >= 2 && name.length <= 70) return name;
    }
    const loose = s.match(/پروژه(?:\s+جدید)?\s+(.+?)(?=\s+(?:با|که|دارای|شامل|وضعیت|رو|را|فرآیند)|[،.؟!]|$)/);
    if (loose) {
      const name = norm(loose[1]).replace(/^(?:یک|یه|جدید|به\s+اسم|به\s+نام)\s+/g, "").trim();
      if (name.length >= 2 && name.length <= 70 && !/^(?:اضافه|تعریف|ایجاد|ثبت|کن|کنم)$/.test(name)) return name;
    }
    return fallbackName(text);
  }

  function guessProcesses(text) {
    const s = norm(text);
    const found = [];
    const add = (value) => {
      const name = cleanProcessName(value);
      if (name && found.indexOf(name) < 0) found.push(name);
    };
    const named = /فرآیند\s+(?!ها\b|های\b)(.+?)(?=(?:\s+و\s+)?فرآیند\s+|[،.:]|$)/g;
    let match;
    while ((match = named.exec(s))) add(match[1]);
    if (!found.length) {
      const listed = s.match(/(?:فرآیندها|سه\s+تا\s+فرآیند|دو\s+تا\s+فرآیند|چهار\s+تا\s+فرآیند|پنج\s+تا\s+فرآیند|چند\s+(?:تا\s+)?فرآیند|زیر\s*شاخه\s*ها|زیرشاخه\s*ها|زیرمجموعه|شامل)\s*(?:اش|هاش)?\s*(?:داره|دارد|عبارتند از)?\s*[:：]?\s*(.+)$/);
      if (listed) {
        let tail = listed[1].split(/\s+وضعیت|\s+پیشرفت|\s+درصد/)[0];
        const colon = tail.match(/[:：]\s*(.+)$/);
        if (colon) tail = colon[1];
        tail.split(/،|؛|\s+و\s+/).forEach(add);
      }
    }
    return found.map((name) => ({ name: name, status: "در حال انجام", tone: "blue", note: "" }));
  }

  function asProcessList(value) {
    const rows = [];
    (Array.isArray(value) ? value : []).forEach((item) => {
      const source = typeof item === "string" ? { name: item } : (item || {});
      const name = cleanProcessName(source.name || source.title || "");
      if (!name || rows.some((row) => row.name === name)) return;
      const status = canonicalStatus(source.status || source.statusText || "", "در حال انجام");
      rows.push({
        name: name,
        status: status,
        tone: toneOfLabel(status, source.tone),
        note: source.note || ""
      });
    });
    return rows;
  }

  function knownProject(action, projects) {
    if (!action) return false;
    const name = norm(action.projectName || action.name || "");
    return (projects || []).some((project) => {
      if (action.projectId && project.id === action.projectId) return true;
      if (!name) return false;
      if (norm(project.name) === name) return true;
      return aliasesFor(project).some((alias) => alias === name);
    });
  }

  function blankCreate(text) {
    const cursor = /cursor|کرسر/i.test(text);
    const hamra = /همرا|بیزاجی/.test(text);
    const inferred = infer(text);
    const statusText = canonicalStatus(inferred.statusText && inferred.statusText.length <= 40 ? inferred.statusText : "", inferred.tone === "violet" ? "منتظر مدیر" : (inferred.tone === "amber" ? "گیرکرده" : "در حال انجام"));
    const tone = toneOfLabel(statusText, inferred.tone || "blue");
    return {
      type: "create_project",
      group: cursor ? "cursor" : "new",
      platform: cursor ? "Cursor" : hamra ? "سامانه همرا (بیزاجی)" : "ماژول HR & Staff",
      name: guessProjectName(text),
      statusText: statusText,
      statusTone: tone,
      progress: inferred.progress == null ? 0 : inferred.progress,
      remaining: inferred.remaining || "",
      done: polishReport(text),
      needsManager: !!inferred.needsManager,
      managerTag: inferred.needsManager ? "منتظر مدیر" : "",
      processes: guessProcesses(text).map((item) => ({ name: item.name, status: statusText, tone: tone, note: "" }))
    };
  }

  function createFromAction(action, text) {
    const created = blankCreate(text);
    const name = norm(action.name || action.projectName || action.title || "");
    if (name) created.name = name;
    if (action.group === "cursor" && /cursor|کرسر/i.test(text)) created.group = "cursor";
    else if (action.group === "ongoing" || action.group === "new") created.group = action.group;
    const status = action.statusText || action.newStatusText;
    if (status) {
      created.statusText = canonicalStatus(status, created.statusText);
      created.statusTone = toneOfLabel(created.statusText, action.statusTone || action.newStatusTone);
    }
    const progress = action.progress != null ? action.progress : action.newProgress;
    if (progress != null && progress !== "" && !Number.isNaN(Number(progress))) created.progress = Number(progress);
    if (action.remaining || action.newRemaining) created.remaining = action.remaining || action.newRemaining;
    const report = String(action.done || action.updateText || "").trim();
    if (report && report !== "پروژه با ویس ثبت شد.") created.done = report;
    if (action.needsManager != null) created.needsManager = !!action.needsManager;
    if (action.managerTag) created.managerTag = action.managerTag;
    if (Array.isArray(action.processes)) created.processes = asProcessList(action.processes);
    else {
      const processes = asProcessList(action.subprocesses);
      if (processes.length) created.processes = processes;
    }
    if (created.name === "پروژه جدید" && !(action.name || action.projectName || action.title)) created.name = fallbackName(action.updateText || action.done || text);
    return created;
  }

  function finalizeActions(actions, text, projects) {
    const creates = [];
    const updates = [];
    (Array.isArray(actions) ? actions : []).forEach((action) => {
      if (!action) return;
      const type = action.type || "";
      const creating = type === "create_project" || type === "add_project" || type === "new_project" || type === "create";
      const unnamedUpdate = (type === "update_project" || !type) && !knownProject(action, projects);
      if (creating || unnamedUpdate) {
        const created = createFromAction(action, text);
        if (created.name) creates.push(created);
        return;
      }
      if (type === "update_project") updates.push(action);
    });
    if (!creates.length && wantsNewProject(text)) {
      const created = blankCreate(text);
      const named = created.name && !knownProject({ projectName: created.name }, projects) && created.name !== "پروژه جدید";
      if (created.name && (!updates.length || named)) creates.push(created);
    }
    const seenName = {};
    const keptCreates = [];
    creates.forEach((action) => {
      const key = norm(action.name);
      if (!key || seenName[key]) return;
      seenName[key] = true;
      keptCreates.push(action);
    });
    return limitToSpoken(updates, text, projects).concat(keptCreates);
  }

  function interpretLocally(raw, projects) {
    const text = norm(raw);
    const list = Array.isArray(projects) ? projects : [];
    const actions = [];
    let rest = text;
    const createRe = /(?:یک|یه)\s+پروژه(?:\s+جدید)?(?:\s+هم)?\s*(?:رو\s+)?(?:به\s+اسم|به\s+نام|با\s+نام|تحت\s+عنوان)?\s+(.+?)\s*(?:رو|را)?\s*(?:اضافه کن|اضافه بکن|بساز|تعریف کن|ایجاد کن)(?:\s+با\s+(?:فرآیند|زیر\s*شاخه)[^.]*)?(?=$|[.،؛\n])/gi;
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
        statusText: "در حال انجام",
        statusTone: "blue",
        progress: 0,
        done: polishReport(full),
        segment: norm(full),
        remaining: "",
        processes: guessProcesses(full),
        needsManager: /مدیر/.test(full),
        managerTag: /مدیر/.test(full) ? "نیازمند نظر مدیر" : "",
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

    return { transcript: text, actions: finalizeActions(actions, text, list), engine: "local" };
  }

  function idsInText(text, projects) {
    const ids = [];
    findHits(text, projects).forEach((hit) => {
      if (ids.indexOf(hit.project.id) < 0) ids.push(hit.project.id);
    });
    return ids;
  }

  function spokenProjectIds(text, projects) {
    const clean = norm(text);
    const marked = clean.match(/(?:صرف|فقط|تنها)\s+(?:در خصوص\s+|راجع به\s+|درباره\s+)?(?:پروژه\s+)?([^.]{2,80})/);
    if (marked) {
      const only = idsInText(marked[1], projects);
      if (only.length) return only;
    }
    return idsInText(clean, projects);
  }

  function limitToSpoken(actions, text, projects) {
    const list = Array.isArray(actions) ? actions : [];
    const ids = spokenProjectIds(text, projects);
    const updates = list.filter((action) => action.type === "update_project");
    if (!ids.length) return updates.length > 1 ? list.filter((action) => action.type !== "update_project") : list;
    return list.filter((action) => action.type !== "update_project" || ids.indexOf(action.projectId) >= 0);
  }

  function repairResult(result, originalText, projects) {
    const text = norm(originalText || (result && result.transcript) || "");
    const actions = Array.isArray(result && result.actions) ? result.actions : [];
    if (!actions.length) return interpretLocally(text, projects);
    actions.forEach((action) => {
      if (action.type !== "update_project") return;
      const project = (projects || []).find((item) => item.id === action.projectId);
      if (project) {
        const processName = mentionedProcess(project, text);
        if (processName) action.processName = processName;
      }
      if (action.processName && !action.processNote) action.processNote = action.updateText;
      const basis = action.segment || (actions.length === 1 ? text : (action.updateText || text));
      ensureReport(action, basis);
      const spoken = spokenStatus(basis);
      const fromNote = spoken ? null : statusFromNote(action.updateText || basis);
      if (spoken) {
        action.newStatusText = spoken;
        action.newStatusTone = toneOfLabel(spoken, "");
        action.needsManager = /منتظر مدیر|نظر مدیر/.test(spoken);
        action.managerTag = action.needsManager ? "منتظر مدیر" : "";
      } else if (fromNote) {
        action.newStatusText = fromNote.statusText;
        action.newStatusTone = fromNote.tone;
        action.needsManager = fromNote.needsManager;
        action.managerTag = fromNote.needsManager ? "منتظر مدیر" : "";
      } else {
        action.newStatusText = "";
        action.newStatusTone = "";
        action.needsManager = false;
        action.managerTag = "";
      }
      const inferred = infer(action.updateText || basis);
      if (action.newProgress == null) action.newProgress = inferred.progress;
      if (!action.newRemaining) action.newRemaining = inferred.remaining;
    });
    return { transcript: result.transcript || text, actions, engine: result.engine || "gemini" };
  }

  function chooseResult(geminiResult, text, projects) {
    const local = interpretLocally(text, projects);
    (local.actions || []).forEach((action) => ensureReport(action, action.segment || action.updateText || ""));
    if (!geminiResult || !Array.isArray(geminiResult.actions) || !geminiResult.actions.length) return local;
    const repaired = repairResult(geminiResult, text, projects);
    const gemActions = finalizeActions(repaired.actions, text, projects);
    const spoken = spokenProjectIds(text, projects);
    const merged = [];
    const seenUpdate = {};
    const seenCreate = {};
    function take(action) {
      if (!action) return;
      if (action.type === "update_project") {
        if (!action.projectId || seenUpdate[action.projectId]) return;
        if (spoken.length && spoken.indexOf(action.projectId) < 0) return;
        seenUpdate[action.projectId] = true;
        ensureReport(action, action.segment || action.updateText || "");
        merged.push(action);
        return;
      }
      if (action.type !== "create_project") return;
      const key = norm(action.name || "");
      if (!key || seenCreate[key]) return;
      seenCreate[key] = true;
      merged.push(action);
    }
    (local.actions || []).forEach((action) => {
      if (action.type !== "update_project") {
        take(action);
        return;
      }
      const gem = gemActions.find((item) => item.type === "update_project" && item.projectId === action.projectId);
      if (gem && gem.updateText && action.segment && faithful(gem.updateText, action.segment)) action.updateText = gem.updateText;
      take(action);
    });
    gemActions.forEach((action) => {
      if (action.type === "update_project" && spoken.length && spoken.indexOf(action.projectId) < 0) return;
      if (action.type === "update_project" && !spoken.length && gemActions.filter((item) => item.type === "update_project").length > 2) return;
      take(action);
    });
    if (!merged.length) return local;
    return {
      transcript: (geminiResult && geminiResult.transcript) || local.transcript || text,
      actions: merged,
      engine: (geminiResult && geminiResult.engine) || "local"
    };
  }

  return { interpretLocally, repairResult, chooseResult, polishReport, norm };
});
