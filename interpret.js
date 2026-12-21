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
    p5: ["ارزیابی عملکرد", "cdc", "سی دی سی"],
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
    (project.processes || []).forEach((item) => {
      const bare = norm(item.name).replace(/^فرآیند\s+/, "");
      if (/که|خصوص|اینم|باید|اصلاح/.test(bare)) return;
      add(item.name);
    });
    if (project.targetProcess) add(project.targetProcess.name);
    return [...set].sort((a, b) => b.length - a.length);
  }

  function boundedIndex(hay, needle, from) {
    const letter = /[0-9A-Za-z\u0621-\u064A\u067E\u0686\u0698\u06A9\u06AF\u06CC]/;
    let idx = String(hay || "").indexOf(needle, from || 0);
    while (idx >= 0) {
      const before = idx > 0 ? hay.charAt(idx - 1) : "";
      const after = hay.slice(idx + needle.length).replace(/^(?:ست|است|ها|های)/, "");
      if (!letter.test(before) && !letter.test(after.charAt(0))) return idx;
      idx = hay.indexOf(needle, idx + Math.max(needle.length, 1));
    }
    return -1;
  }

  function findHits(text, projects) {
    const hits = [];
    const hay = norm(text).toLowerCase();
    projects.forEach((project) => {
      aliasesFor(project).forEach((alias) => {
        let from = 0;
        const needle = alias.toLowerCase();
        while (from < hay.length) {
          const idx = boundedIndex(hay, needle, from);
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
    } else if (/معلق|پاز|پندینگ|تعلیق|فعلا متوقف|موقتا متوقف/.test(clean)) tone = "slate";
    else if (/متوقف|کنسل|لغو|بلوکه/.test(clean)) tone = "rose";
    else if (/گیر|هنوز|منتظر|نشده|معطل/.test(clean)) tone = "amber";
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

  function processesMentioned(project, text) {
    const hay = norm(text);
    const items = [].concat((project && project.processes) || [], project && project.targetProcess ? [project.targetProcess] : []);
    const found = [];
    items.forEach((item) => {
      const bare = norm(item.name).replace(/^فرآیند\s+/, "");
      if (bare.length < 3 || boundedIndex(hay.toLowerCase(), bare.toLowerCase(), 0) < 0) return;
      if (found.indexOf(item.name) < 0) found.push(item.name);
    });
    return found.filter((name) => {
      const bare = norm(name).replace(/^فرآیند\s+/, "");
      return !found.some((other) => {
        if (other === name) return false;
        const otherBare = norm(other).replace(/^فرآیند\s+/, "");
        return otherBare.length > bare.length && otherBare.indexOf(bare) >= 0;
      });
    });
  }

  function explicitManager(text) {
    return /منتظر مدیر|نظر مدیر|تصمیم مدیر|جلسه با مدیر|همسویی با مدیر|ابلاغ پلن/.test(norm(text));
  }

  function looksSpoken(text) {
    const s = norm(text);
    if (!s) return true;
    return /(?:^|[\s،])(?:من|دارم|داریم|ببین|خب|آره|میخوام|می‌خوام|میکنم|می‌کنم|میکنیم|می‌کنیم|کنم|بکنم|بدم|بگم|کردم|کردیم|فرستادم|خوندم|گفتم|زدم|دادم|گرفتم|میتونم|می‌تونم|میتونن|می‌تونن|نمیتون|نمی‌تون)(?:[\s،.]|$)/.test(s)
      || /(?:^|[\s،])(?:یه|رو|دیگه|الان|حالا|اینه که|باید .+?(?:کنم|بکنم|بدم|بگم|ببینم))(?:[\s،.]|$)/.test(s)
      || /(?:می\s*کنم|می\s*شه|نمی\s*شه|انجام بدم)/.test(s);
  }

  function formalSentence(text) {
    let s = norm(text);
    if (!s) return "";
    s = s
      .replace(/^(?:(?:خب|ببین|آره|سلام|باشه|حالا|الان)\s+)+/g, "")
      .replace(/^(?:و\s+)?(?:بعدش|بعدیش|در نهایت)\s+/g, "")
      .replace(/(?:^|[\s،])ببین(?=[\s،.]|$)/g, " ")
      .replace(/دارم روش کار می\s*کنم|دارم روش کار میکنم|دارم روش کار می‌کنم/g, "کار روی آن در حال انجام است")
      .replace(/دارم روش کار می کنم/g, "کار روی آن در حال انجام است")
      .replace(/دارم روی (?:آن|اون|این) کار می\s*کنم/g, "کار روی آن در حال انجام است")
      .replace(/دارم (?:روش|روی آن|روی اون) کار میکنم/g, "کار روی آن در حال انجام است")
      .replace(/باید از (.+?) پیگیری کنم(?: ببینم کی می\s*تونن اطلاعات رو بدن| ببینم کی میتونن اطلاعات رو بدن)?/g, "پیگیری از $1 برای دریافت اطلاعات لازم است")
      .replace(/باید از (.+?) پیگیری کنم(?: ببینم)?/g, "پیگیری از $1 لازم است")
      .replace(/باید (.+?) را پیگیری کنم/g, "پیگیری $1 لازم است")
      .replace(/باید (.+?) رو پیگیری کنم/g, "پیگیری $1 لازم است")
      .replace(/باید (.+?) انجام بدم/g, "$1 باید انجام شود")
      .replace(/(.+?) انجام بدم/g, "$1 باید انجام شود")
      .replace(/فرصت داریم/g, "فرصت باقی است")
      .replace(/ببینم کی می\s*تونن اطلاعات رو بدن|ببینم کی میتونن اطلاعات رو بدن|ببینم کی می‌توانند اطلاعات را بدهند/g, "زمان دریافت اطلاعات پیگیری می‌شود")
      .replace(/کی می\s*تونن اطلاعات رو بدن|کی میتونن اطلاعات رو بدن/g, "زمان دریافت اطلاعات")
      .replace(/اطلاعات تکمیلی هنوز کامل نشده/g, "اطلاعات تکمیلی هنوز کامل نشده است")
      .replace(/هنوز کامل نشده(?! است)/g, "هنوز کامل نشده است")
      .replace(/هنوز انجام نشده(?! است)/g, "هنوز انجام نشده است")
      .replace(/هنوز نشده/g, "هنوز انجام نشده است")
      .replace(/پیگیری مجدد کردم|دوباره پیگیری کردم|مجدداً? پیگیری کردم/g, "پیگیری مجدد انجام شد")
      .replace(/ایمیل زدم/g, "ایمیل زده شد")
      .replace(/فرستادم/g, "ارسال شد")
      .replace(/ارسال کردم/g, "ارسال شد")
      .replace(/خوندم/g, "خوانده شد")
      .replace(/خواندم/g, "خوانده شد")
      .replace(/گفتم/g, "اعلام شد")
      .replace(/دیدم/g, "بررسی شد")
      .replace(/گرفتم/g, "دریافت شد")
      .replace(/نوشتم/g, "نوشته شد")
      .replace(/آماده کردم/g, "آماده شد")
      .replace(/انجام دادم/g, "انجام شد")
      .replace(/بررسی کردم/g, "بررسی شد")
      .replace(/پیگیری کردم/g, "پیگیری شد")
      .replace(/تحویل دادم/g, "تحویل شد")
      .replace(/جلسه گذاشتم/g, "جلسه گذاشته شد")
      .replace(/برگزار کردم/g, "برگزار شد")
      .replace(/منتظرم که تایید بدن|منتظرم تایید بدن/g, "منتظر تایید است")
      .replace(/گفتن که/g, "اعلام شد که")
      .replace(/گفتن/g, "اعلام شد")
      .replace(/می\s*تونن/g, "می‌توانند")
      .replace(/میتونن/g, "می‌توانند")
      .replace(/می\s*تونم/g, "می‌توان")
      .replace(/نمی\s*تونن/g, "نمی‌توانند")
      .replace(/منتشر می\s*شه/g, "منتشر می‌شود")
      .replace(/نمی\s*شه/g, "نمی‌شود")
      .replace(/می\s*شه/g, "می‌شود")
      .replace(/میشود/g, "می‌شود")
      .replace(/میکنه/g, "می‌کند")
      .replace(/میکنن/g, "می‌کنند")
      .replace(/میکنم/g, "می‌شود")
      .replace(/می کنم/g, "می‌شود")
      .replace(/می\s*کنم/g, "می‌شود")
      .replace(/(^|[\s،])رو(?=[\s،.]|$)/g, "$1را")
      .replace(/(^|[\s،])یه(?=[\s،])/g, "$1یک")
      .replace(/(^|[\s،])اون(?=[\s،.]|$)/g, "$1آن")
      .replace(/(^|[\s،])اینا(?=[\s،.]|$)/g, "$1این‌ها")
      .replace(/دیگه/g, "دیگر")
      .replace(/ولی /g, "اما ")
      .replace(/(^|[\s،])هست(?=[\s،.]|$)/g, "$1است")
      .replace(/(^|[\s،])من\s+/g, "$1")
      .replace(/(^|[\s،])دارم\s+/g, "$1")
      .replace(/را ارسال شد/g, "ارسال شد")
      .replace(/را خوانده شد/g, "خوانده شد")
      .replace(/فرصت باقی است\s+/g, "فرصت باقی است و ")
      .replace(/\s+/g, " ")
      .replace(/^[،\s]+|[،\s]+$/g, "")
      .trim();
    if (!s) return "";
    if (!/(?:است|شد|شود|نیست|دارد|لازم است)\.?$/.test(s) && /(?:نشده|نکرده|نرسیده)$/.test(s)) s += " است";
    if (s && !/[.؟!]$/.test(s)) s += ".";
    return s;
  }

  function formalizeReport(text) {
    let s = norm(text).replace(/پروژههای/g, "پروژه‌های").replace(/جمعبندی/g, "جمع‌بندی");
    if (!s) return "";
    s = s
      .replace(/^(?:(?:خب|ببین|آره|سلام|باشه)[،.\s]+)+/g, "")
      .replace(/(?:^|[\s،])ببین(?=[\s،.]|$)/g, " ")
      .replace(/(?:من\s+)?(?:می\s*خوام|میخوام)\s+(?:یه\s+|یک\s+)?(?:آپدیت|گزارش)\s+(?:بدم|بگم|کنم)\s*/g, "")
      .replace(/(?:یه|یک)\s+آپدیتی?\s+(?:بدم|بگم|کنم)\s*/g, "")
      .replace(/(?:دوباره\s+)?(?:در خصوص|راجع به|درباره)\s+(?:پروژه\s+)?[^،.]{2,40}[،.]\s*/g, "")
      .replace(/^(?:در خصوص|راجع به|درباره)\s+(?:پروژه\s+)?/g, "")
      .replace(/(?:در خصوص|راجع به|درباره)\s+(?:یکی از\s+)?پروژه\s*ها[،]?\s*/g, "")
      .replace(/(?:صرف|فقط|تنها)\s+پروژه\s+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (wantsNewProject(text)) {
      s = s
        .replace(/^(?:یه|یک)\s+پروژه(?:\s+جدید)?\s*(?:رو\s+|را\s+)?(?:به\s+اسم|به\s+نام|با\s+نام|تحت\s+عنوان)\s+/g, "پروژه ")
        .replace(/\s+(?:(?:رو|را)\s+)?(?:اضافه کن|اضافه بکن|بساز|تعریف کن|ایجاد کن|ثبت کن)(?=\s|[.،:]|$)/g, " تعریف شد")
        .replace(/\s+با\s+(?=فرآیند)/g, ". شامل ")
        .replace(/\s+/g, " ")
        .trim();
    }
    const rawParts = s.split(/(?<=[.؟!؛])\s+|\s+(?=باید\s)|(?:\s+و\s+)(?=باید\s)/).map((part) => part.trim()).filter((part) => part.length > 6);
    const pool = (rawParts.length ? rawParts : [s]).map(formalSentence).filter(Boolean);
    const kept = [];
    pool.forEach((part) => {
      const clean = part.replace(/[.؟!]$/, "").trim();
      if (clean.length < 8) return;
      if (/^(?:ببین|خب|آره)$/.test(clean)) return;
      if (kept.indexOf(part) < 0) kept.push(part);
    });
    s = kept.slice(0, 4).join(" ").replace(/\s+/g, " ").trim();
    if (s && !/[.؟!]$/.test(s)) s += ".";
    return s;
  }

  function polishReport(text) {
    return formalizeReport(text);
  }

  function editSegment(text) {
    let s = norm(text);
    s = s.replace(/^(?:خب\s+)?من\s+یک\s+خلاصه[\s\S]{0,120}?خوردم[.،]?\s*/, "");
    s = s.replace(/^(?:اولین\s+مورد|بعدش|بعدیش|و\s+در\s+نهایت|مورد\s+آخرم?)\s*/, "");
    s = s.replace(/^در خصوص .+? که اینو طبق کاری که باید انجام بدم اینه که\s*/, "");
    s = s.replace(/^در خصوص .+? که اینجا ما در اصل کاری که انجام دادیم اینه که\s*/, "");
    s = s.replace(/^(?:در مورد\s+)?فرآیند دبیرخانه است که این آخرین چیزی که اعلام شده به(?:\s+من)? که\s*/, "");
    s = s.replace(/^(?:مورد آخرم?\s*)?اینه که\s*/, "");
    s = s.replace(/^(?:یه|یک|ی)\s+پروژه(?:\s+جدید)?(?:\s+هم)?\s+هست به اسم\s+(?:پروژه\s+)?/, "");
    s = s.replace(/^(?:پروژه\s+)?\S+(?:\s+\S+)?\s+که\s+/, "");
    s = s.replace(/^\S+\s+(?=هیچی)/, "");
    s = s.replace(/^در خصوص فرآیند قراردادهاست که در خصوص فرآیند اینم\s*/, "");
    s = s.replace(/^(?:یه|یک|ی)\s+پروژه(?:\s+جدید)?(?:\s+هم)?\s+هست به اسم (?:پروژه\s+)?[^که.]{2,50}که\s*/, "");
    s = s.replace(/^اینم\s+/, "");
    s = s.replace(/^سه تا دستورالعمل توی حوزه آموزش هست که از طرف ([^.]{2,40}) آمده\s*/, "از طرف $1 سه دستورالعمل رسیده است: ");
    s = s
      .replace(/اسنادش رو خوندم/g, "اسناد خوانده شد")
      .replace(/تا\s*(\d+)\s*م این ماه فرصت داریم که/g, "مهلت تا $1 این ماه است و")
      .replace(/سمت توسعه رو از (\S+)(?:\s+من)?\s+پیگیری کنم/g, "پیگیری توسعه با $1 انجام می‌شود")
      .replace(/از اونور هم با (\S+) جلسه بذاریم که این کار رو داخل داشبوردها بیاد/g, "با $1 جلسه گذاشته می‌شود تا موضوع وارد داشبوردها شود")
      .replace(/باید به (.+?) از بچه های اداری(?:\s+من)? ایمیل زدم و قراره که این پرفورمرها رو به من بگه/g, "به $1 از تیم اداری ایمیل زده شد تا پرفورمرها را اعلام کند")
      .replace(/ما باید ورژن دو این فرآیند رو بیاریم بالا/g, "نسخه ۲ این فرآیند باید اجرا شود.")
      .replace(/باید اجرا شود زیرفرایند/g, "باید اجرا شود. زیرفرایند")
      .replace(/یه تغییراتی توی زیرفرایند تاییداتش باید انجام بدیم/g, "زیرفرایند تاییدات باید تغییر کند")
      .replace(/یه پروتوتایپ آماده کردم برای آقای بستام فرستادم و منتظرم که تایید بدن/g, "پروتوتایپ برای آقای بستام ارسال شد و منتظر تایید است")
      .replace(/این مورد خیلی مورد فورسیه/g, "این مورد فوری است")
      .replace(/یک فایل اکسل برای من آماده کردن بچه های حقوقی و فرستادن/g, "تیم حقوقی یک فایل اکسل فرستاده است")
      .replace(/من باید تحلیل کنم و دارم روی اون کار میکنم که این جمع بندی کنم و در نهایت ارسال کنم برای بچه های توسعه همرا که این فرآیند را اصلاح کنند/g, "تحلیل و جمع‌بندی در حال انجام است و بعد برای تیم توسعه همرا ارسال می‌شود تا فرآیند اصلاح شود")
      .replace(/یک دستورالعملی بود از قدیم اینم باید یه بررسی بکنم ببینم چه اتفاقی افتاده و در نهایت فرآیند داره/g, "دستورالعمل قدیمی است و باید بررسی شود چه اتفاقی افتاده. در نهایت فرآیند دارد")
      .replace(/هیچی ازش نمیدونم اونم باید بررسی بشه/g, "اطلاعاتی از آن در دست نیست و باید بررسی شود")
      .replace(/بررسی مسائل همرا در حوزه (?:اچ\s*آر|hr) هم باید بیارم توی پروژه های جدیدم/gi, "بررسی مسائل همرا در حوزه HR باید به پروژه‌های جدید اضافه شود")
      .replace(/فرستاده است تحلیل/g, "فرستاده است. تحلیل")
      .replace(/و الان مهلت/g, "مهلت")
      .replace(/خوانده شد مهلت/g, "خوانده شد. مهلت")
      .replace(/یدونه\s+/g, "")
      .replace(/پروژههای/g, "پروژه‌های")
      .replace(/جمعبندی/g, "جمع‌بندی");
    return formalizeReport(s);
  }

  function tooBroad(report) {
    const text = norm(report);
    if (!text) return true;
    const markers = text.match(/بعدش|بعدیش|پروژه جدید|مورد آخر|اولین مورد/g);
    return (markers && markers.length >= 2) || text.length > 380;
  }

  function splitTopics(text) {
    const clean = norm(text);
    const re = /(?:اولین\s+مورد|بعدش|بعدیش|مورد\s+آخر|(?:یه|یک|ی)\s+پروژه(?:\s+جدید)?(?:\s+هم)?\s+هست|و\s+در\s+نهایت\s+(?:سه|دو|یک|یه)\s+)/g;
    const starts = [];
    let match;
    while ((match = re.exec(clean))) starts.push(match.index);
    if (!starts.length) return [clean];
    const points = starts[0] > 0 ? [0].concat(starts) : starts.slice();
    const chunks = [];
    points.forEach((start, index) => {
      const end = index + 1 < points.length ? points[index + 1] : clean.length;
      const chunk = clean.slice(start, end).trim();
      if (chunk) chunks.push(chunk);
    });
    return chunks;
  }

  function explicitNewName(chunk) {
    const named = norm(chunk).match(/به\s+اسم\s+(?:پروژه\s+)?(.+?)(?=\s+که|\s+اینم|\s+هیچی|[،.]|$)/);
    if (named) {
      const name = named[1].replace(/^پروژه\s+/, "").trim();
      if (name.length >= 2 && name.length <= 60) return name;
    }
    if (/بررسی مسائل همرا در حوزه (?:اچ\s*آر|hr)/i.test(chunk)) return "بررسی مسائل همرا در حوزه HR";
    return "";
  }

  function wantsBrandNew(chunk) {
    return /پروژه\s+جدید|پروژه های جدید|به اسم پروژه /.test(norm(chunk));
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
    if (looksSpoken(report)) return true;
    if (heard && report === heard) return true;
    if (/آپدیت|می\s*خوام|می‌خوام|در خصوص|من یه|من یک/.test(report)) return true;
    if (heard && report.length > 140 && report.length >= heard.length * 0.9) return true;
    return false;
  }

  function ensureReport(action, source) {
    if (!action || action.type !== "update_project") return;
    const heard = norm(source || "");
    const basis = heard || norm(action.updateText || "");
    if (tooBroad(action.updateText) || looksRaw(action.updateText, heard)) {
      const next = editSegment(action.segment || basis);
      if (next && !tooBroad(next)) action.updateText = next;
    }
    action.updateText = formalizeReport(action.updateText || action.segment || basis);
    if (looksSpoken(action.updateText)) action.updateText = formalizeReport(action.segment || basis || action.updateText);
    if (action.processName) action.processNote = action.updateText;
  }

  function spokenStatus(text) {
    const clean = norm(text);
    if (!clean) return "";
    const commanded = clean.match(/وضعیت(?:ش|شو)?\s*(?:رو|را)?\s*(?:عوض کن(?:\s+به)?|تغییر بده(?:\s+به)?|بکن(?:\s+به)?|کن(?:\s+به)?|بگذار|بذار|شد|بشه|به)\s+([^،.]{2,40})/);
    if (commanded) return canonicalStatus(commanded[1], "");
    if (/لانچ شد|لانچ‌شده|لانچ شده/.test(clean) && !/نشده|هنوز/.test(clean)) return "در حال اجرا";
    const named = clean.match(/وضعیت(?:ش|شو)?\s+(?:رو\s+|را\s+)?(?:به\s+)?(در حال اجرا|در حال بررسی|نیازمند پیگیری از شخص دیگر|نیازمند پیگیری|منتظر تصمیم مدیر|معلق|متوقف|انجام شد|در حال انجام|در حال اصلاح فرآیند|در حال تحلیل|تست ذینفعان|گیرکرده|گیر کرده|منتظر انتشار|منتظر مدیر|لانچ‌شده|لانچ شده)/);
    return named ? canonicalStatus(named[1], "") : "";
  }

  function headlineFromReport(text) {
    const s = norm(text);
    const raw = String(text || "").replace(/\s+/g, " ").trim();
    let tone = "blue";
    let status = "در حال بررسی";
    let needsManager = false;
    if (!s) return { statusText: status, statusTone: tone, needsManager: false, remaining: "" };
    if (/(?:انجام شد|تمام شد|بسته شد|لانچ شد|لانچ‌شده|لانچ شده)/.test(s) && !/نشده|هنوز|مقرر|پیگیری|منتظر|پرفورمر/.test(s)) {
      tone = "green";
      status = "انجام شد";
    } else if (/منتظر/.test(s) && /مدیر|بستام|تایید|تأیید|تصمیم|پلن/.test(s)) {
      tone = "violet";
      status = "منتظر تصمیم مدیر";
      needsManager = true;
    } else if (/معلق|پاز|پندینگ|تعلیق|فعلا متوقف|موقتا متوقف/.test(s)) {
      tone = "slate";
      status = "معلق";
    } else if (/متوقف|کنسل|لغو|بلوکه/.test(s)) {
      tone = "rose";
      status = "متوقف";
    } else if (/پیگیری|منتظر اعلام|پرفورمر|ایمیل زده|از خانم|از آقای|از تیم|از واحد|از فرناز|از مبینا/.test(s)) {
      tone = "amber";
      status = "نیازمند پیگیری";
    } else if (/بررسی|تحلیل|مطالعه|خوانده|جمعبندی|دستورالعمل|در دست نیست|اطلاعاتی/.test(s)) {
      tone = "blue";
      status = "در حال بررسی";
    } else if (/در حال اجرا|در حال انجام|اجرا شود|پیادهسازی|پیاده سازی|لانچ|تحویل/.test(s)) {
      tone = "green";
      status = "در حال اجرا";
    }
    const remaining = raw.length > 220 ? raw.slice(0, 220).replace(/\s+\S*$/, "") : raw;
    return { statusText: status, statusTone: tone, needsManager: needsManager, remaining: remaining };
  }

  function stampHeadline(action) {
    if (!action || action.type !== "update_project") return action;
    const spoken = spokenStatus(action.updateText || action.segment || "");
    const head = headlineFromReport(action.updateText || action.segment || "");
    if (spoken) {
      action.newStatusText = spoken;
      action.newStatusTone = toneOfLabel(spoken, head.statusTone);
    } else {
      action.newStatusText = head.statusText;
      action.newStatusTone = head.statusTone;
    }
    action.needsManager = !!head.needsManager || action.newStatusTone === "violet";
    action.managerTag = action.needsManager ? "منتظر مدیر" : "";
    action.newRemaining = head.remaining || action.updateText || "";
    return action;
  }

  function actionFrom(project, text) {
    const clean = norm(text);
    const inferred = infer(clean);
    const mentioned = processesMentioned(project, clean);
    const processName = mentioned.length === 1 ? mentioned[0] : "";
    return stampHeadline({
      type: "update_project",
      projectId: project.id,
      projectName: project.name,
      segment: clean,
      updateText: editSegment(clean),
      newProgress: inferred.progress,
      newStatusText: "",
      newStatusTone: "",
      appendDone: null,
      newRemaining: inferred.remaining,
      needsManager: explicitManager(clean),
      managerTag: "",
      processName: processName || null,
      processNote: processName ? editSegment(clean) : null
    });
  }

  function wantsNewProject(text) {
    const s = norm(text);
    if (/پروژه\s+جدید|سرفصل\s+جدید|پروژه\s+تازه/.test(s)) return true;
    return /(?:اضافه کن|اضافه کنم|تعریف کن|تعریف کنم|ایجاد کن|ایجاد کنم|بساز|بسازم|ثبت کن|ثبت کنم)/.test(s)
      && /(?:یک|یه)\s+پروژه|پروژه\s+جدید|سرفصل\s+جدید/.test(s);
  }

  function canonicalStatus(label, fallback) {
    const text = norm(label);
    if (!text) return fallback || "در حال بررسی";
    if (/انجام شد|تمام شد|بسته شد/.test(text) && !/نشده|هنوز|پیگیری/.test(text)) return "انجام شد";
    if (/معلق|پاز|pause|pending|پندینگ|تعلیق|فعلا متوقف|موقتا متوقف|کنار گذاشته/.test(text)) return "معلق";
    if (/متوقف|کنسل|لغو|بلوکه/.test(text)) return "متوقف";
    if (/در حال اجرا|در حال انجام|لانچ|اصلاح فرآیند|تحویل|handover|پیاده/.test(text)) return "در حال اجرا";
    if (/منتظر\s*(?:تصمیم\s*)?مدیر|نظر مدیر|منتظر\s*(?:تایید|تأیید)|پلن مدیر|جلسه همسویی|پلن پیاده|منتظر پلن/.test(text)) return "منتظر تصمیم مدیر";
    if (/پیگیری|منتظر اعلام|پرفورمر|منتظر انتشار|انتظار انتشار|انتشار دستورالعمل/.test(text)) return "نیازمند پیگیری";
    if (/بررسی|تحلیل|ذینفع|uat|تعریف شده/.test(text)) return "در حال بررسی";
    return fallback || "در حال بررسی";
  }

  function toneOfLabel(label, fallback) {
    const text = canonicalStatus(label, "");
    if (text === "در حال اجرا" || text === "انجام شد") return "green";
    if (text === "منتظر تصمیم مدیر") return "violet";
    if (text === "نیازمند پیگیری") return "amber";
    if (text === "معلق") return "slate";
    if (text === "متوقف") return "rose";
    if (fallback === "green" || fallback === "blue" || fallback === "amber" || fallback === "violet" || fallback === "slate" || fallback === "rose") return fallback;
    return "blue";
  }

  function cleanProcessName(value) {
    let name = norm(value)
      .replace(/^(?:فرآیند|زیر\s*شاخه|زیرشاخه)\s+/, "")
      .replace(/^(?:یک|یه|و)\s+/, "")
      .replace(/\s+(?:است|هست|داره|دارد|باشه|باشد)$/g, "")
      .replace(/[.:؛!?؟]+$/g, "")
      .trim();
    if (name.length < 2 || name.length > 40) return "";
    if (/که|خصوص|اینم|باید|انجام|اصلاح کنند/.test(name)) return "";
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
    return found.map((name) => ({ name: name, status: "در حال بررسی", tone: "blue", note: "" }));
  }

  function asProcessList(value) {
    const rows = [];
    (Array.isArray(value) ? value : []).forEach((item) => {
      const source = typeof item === "string" ? { name: item } : (item || {});
      const name = cleanProcessName(source.name || source.title || "");
      if (!name || rows.some((row) => row.name === name)) return;
      const status = canonicalStatus(source.status || source.statusText || "", "در حال بررسی");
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
    const spoken = spokenStatus(text);
    const head = headlineFromReport(text);
    const statusText = spoken || head.statusText;
    const tone = spoken ? toneOfLabel(spoken, "") : head.statusTone;
    const needsManager = explicitManager(text);
    return {
      type: "create_project",
      group: cursor ? "cursor" : "new",
      platform: cursor ? "Cursor" : hamra ? "سامانه همرا (بیزاجی)" : "ماژول HR & Staff",
      name: guessProjectName(text),
      statusText: statusText,
      statusTone: tone,
      progress: inferred.progress == null ? 0 : inferred.progress,
      remaining: inferred.remaining || "",
      done: editSegment(text),
      needsManager: needsManager,
      managerTag: needsManager ? "منتظر مدیر" : "",
      processes: guessProcesses(text).map((item) => ({ name: item.name, status: statusText, tone: tone, note: "" }))
    };
  }

  function createFromAction(action, text) {
    const created = blankCreate(action.segment || action.done || action.updateText || text);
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
    if (report && report !== "پروژه با ویس ثبت شد.") created.done = formalizeReport(report);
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

  function splitSentences(text) {
    return norm(text).split(/(?<=[.!?؟؛\n])\s+/).map((part) => part.trim()).filter(Boolean);
  }

  function sentenceStart(text, index) {
    const prev = String(text || "").slice(0, index);
    let at = -1;
    const marks = /[.!?؟\n؛]+/g;
    let match;
    while ((match = marks.exec(prev))) at = match.index + match[0].length;
    if (at < 0) return 0;
    while (at < prev.length && /\s/.test(prev.charAt(at))) at += 1;
    return at;
  }

  function projectSegments(text, projects) {
    const hits = findHits(text, projects);
    if (!hits.length) return [];
    const starts = hits.map((hit, index) => {
      if (index === 0) return 0;
      const boundary = sentenceStart(text, hit.idx);
      return boundary > hits[index - 1].idx ? boundary : hit.idx;
    });
    const grouped = [];
    const byId = {};
    hits.forEach((hit, index) => {
      const start = starts[index];
      const end = index + 1 < hits.length ? starts[index + 1] : text.length;
      const chunk = text.slice(start, end).replace(/^[.\s؛،]+|[؛،\s]+$/g, "").trim();
      if (!chunk) return;
      if (!byId[hit.project.id]) {
        byId[hit.project.id] = { project: hit.project, parts: [] };
        grouped.push(byId[hit.project.id]);
      }
      byId[hit.project.id].parts.push(chunk);
    });
    return grouped.map((item) => ({ project: item.project, text: item.parts.join(" ") }));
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
      const spoken = spokenStatus(full);
      const needsManager = explicitManager(full);
      actions.push({
        type: "create_project",
        group: cursor ? "cursor" : "new",
        name: cleanName,
        platform: cursor ? "Cursor" : hamra ? "سامانه همرا (بیزاجی)" : "ماژول HR & Staff",
        statusText: spoken || "در حال بررسی",
        statusTone: spoken ? toneOfLabel(spoken, "") : "blue",
        progress: 0,
        done: polishReport(full),
        segment: norm(full),
        remaining: "",
        processes: guessProcesses(full),
        needsManager: needsManager,
        managerTag: needsManager ? "منتظر مدیر" : "",
      });
      return " ";
    });

    const kept = [];
    splitSentences(rest).forEach((sentence) => {
      if (!/(?:اضافه کن|اضافه کنم|تعریف کن|تعریف کنم|ایجاد کن|ایجاد کنم|بساز|بسازم|ثبت کن|ثبت کنم)/.test(sentence)) {
        kept.push(sentence);
        return;
      }
      if (!/(?:یک|یه)\s+پروژه|پروژه\s+جدید|پروژه\s+تازه|سرفصل\s+جدید/.test(sentence)) {
        kept.push(sentence);
        return;
      }
      const created = blankCreate(sentence);
      if (!created.name || created.name === "پروژه جدید" || knownProject({ projectName: created.name }, list)) {
        kept.push(sentence);
        return;
      }
      created.segment = norm(sentence);
      actions.push(created);
    });
    rest = kept.join(" ");
    const topics = splitTopics(rest);
    const used = {};
    topics.forEach((chunk) => {
      if (/خلاصه گزارش میخوام|به روز بشه این گزارش|گزارش رو خوردم/.test(chunk) && !/سی دی سی|تسویه|دبیرخانه|قرارداد|آموزش|اسنپ|ریفرال/.test(chunk)) return;
      const title = explicitNewName(chunk);
      if (title) {
        const existing = list.find((item) => norm(item.name) === norm(title));
        if (existing) {
          if (!used[existing.id]) {
            used[existing.id] = true;
            actions.push(actionFrom(existing, chunk));
          }
          return;
        }
      }
      if (title || wantsBrandNew(chunk)) {
        const created = blankCreate(chunk);
        created.name = title || created.name;
        created.done = editSegment(chunk);
        created.segment = norm(chunk);
        created.processes = [];
        actions.push(created);
        return;
      }
      let project = null;
      if (/آموزش/.test(chunk) && /دستورالعمل|غیاثی|idp|مدرس|کوچینگ/i.test(chunk)) {
        project = list.find((item) => /آموزش/.test(item.name)) || null;
      }
      if (!project) {
        const hits = findHits(chunk, list);
        project = hits.length ? hits[0].project : null;
      }
      if (!project || used[project.id]) return;
      used[project.id] = true;
      actions.push(actionFrom(project, chunk));
    });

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
    const keepUpdate = (action) => action.segment && norm(action.segment).length > 12;
    if (!ids.length) {
      return updates.length > 1
        ? list.filter((action) => action.type !== "update_project" || keepUpdate(action))
        : list;
    }
    return list.filter((action) => action.type !== "update_project" || keepUpdate(action) || ids.indexOf(action.projectId) >= 0);
  }

  function repairResult(result, originalText, projects) {
    const text = norm(originalText || (result && result.transcript) || "");
    const actions = Array.isArray(result && result.actions) ? result.actions : [];
    if (!actions.length) return interpretLocally(text, projects);
    actions.forEach((action) => {
      if (action.type !== "update_project") return;
      const project = (projects || []).find((item) => item.id === action.projectId);
      const basis = norm(action.segment || (actions.length === 1 ? text : (action.updateText || "")));
      const mentioned = project ? processesMentioned(project, basis) : [];
      if (mentioned.length === 1) {
        action.processName = mentioned[0];
        if (!action.processNote) action.processNote = action.updateText;
      } else {
        action.processName = null;
        action.processNote = null;
      }
      ensureReport(action, basis);
      stampHeadline(action);
      const inferred = infer(action.updateText || basis);
      if (action.newProgress == null) action.newProgress = inferred.progress;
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
        stampHeadline(action);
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
      if (gem && gem.updateText && !tooBroad(gem.updateText) && !looksRaw(gem.updateText, action.segment || "")) action.updateText = formalizeReport(gem.updateText);
      else action.updateText = editSegment(action.segment || action.updateText || "");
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

  return { interpretLocally, repairResult, chooseResult, polishReport, formalizeReport, looksSpoken, norm, headlineFromReport, stampHeadline, canonicalStatus };
});
