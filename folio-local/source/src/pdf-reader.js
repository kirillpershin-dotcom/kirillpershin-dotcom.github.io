let engine;

async function pdfEngine() {
  engine ??= import(new URL("./pdfjs/pdf.min.mjs",location.href).href).then((pdf) => {
    pdf.GlobalWorkerOptions.workerSrc = "./pdfjs/pdf.worker.min.mjs";
    return pdf;
  });
  return engine;
}

export async function openPdf(source) {
  const pdf = await pdfEngine();
  const options = typeof source === "string" ? {url:source} : {data:new Uint8Array(await source.arrayBuffer())};
  const task = pdf.getDocument({
    ...options,cMapUrl:"./pdfjs/cmaps/",cMapPacked:true,standardFontDataUrl:"./pdfjs/standard_fonts/",
    wasmUrl:"./pdfjs/wasm/",enableXfa:false,isEvalSupported:false
  });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy().catch(() => {});
    if (error.name === "PasswordException") throw new Error("PDF защищён паролем. Загрузите копию, которую можно открыть без пароля.");
    throw new Error("Не удалось открыть PDF. Проверьте, что файл читается в обычном просмотрщике.");
  }
}

const normalized = (text) => text.replace(/\s+/gu," ").trim();
const trimmedKey = (text) => normalized(text.normalize("NFKC").toLowerCase()).replace(/[^\p{L}\p{N}]+/gu,"");
const sectionPattern = /^(?:(?:\d+(?:\.\d+)*\.?|[IVX]+[.])\s+)?(?:chapter|part|section|глава|часть|раздел|abstract|introduction|background|methods?|materials and methods|results?|discussion|conclusions?|limitations?|references|acknowledg[e]?ments?|abstract|введение|методы|материалы и методы|результаты|обсуждение|выводы|заключение|литература)(?:\s*[:.]?\s*$|\s+\d+\b)/i;
const numberedHeading = /^(?:\d+(?:\.\d+)*\.?|[IVX]+[.])\s+\p{L}/u;

function extractLines(items, height, width) {
  const entries = items.filter((item) => typeof item.str === "string" && item.str.trim()).map((item) => ({
    text:item.str.normalize("NFKC").replace(/[\u0000-\u001F\u007F-\u009F\u00AD]/g,""),
    x:item.transform[4],y:height-item.transform[5],width:item.width,
    size:Math.hypot(item.transform[2],item.transform[3]),font:item.fontName
  }));
  entries.sort((a,b) => a.y-b.y || a.x-b.x);
  const rows = [];
  for (const entry of entries) {
    const row = rows.at(-1);
    if (row && Math.abs(entry.y-row.y) < Math.max(2,entry.size*.23)) row.items.push(entry);
    else rows.push({y:entry.y,items:[entry]});
  }
  const lines = [];
  for (const row of rows) {
    const lineItems = row.items.sort((a,b) => a.x-b.x);
    let line;
    for (const item of lineItems) {
      const gap = line ? item.x-line.end : Infinity;
      if (line && gap < Math.max(11,item.size*1.25)) {
        const separator = gap > item.size*.16 && !/\s$/.test(line.text) && !/^\s/.test(item.text) ? " " : "";
        line.text += separator + item.text;
        line.end = Math.max(line.end,item.x+item.width);
        line.size = Math.max(line.size,item.size);
      } else {
        line = {text:item.text,x:item.x,end:item.x+item.width,y:row.y,size:item.size,font:item.font};
        lines.push(line);
      }
    }
  }
  const center = width/2;
  const left = lines.filter((line) => line.x < center-width*.1 && line.end <= center+width*.015 && line.end-line.x > width*.18);
  const right = lines.filter((line) => line.x >= center-width*.015 && line.x < center+width*.12 && line.end-line.x > width*.18);
  if (left.length < 6 || right.length < 6) return lines;
  const last = Math.min(left.at(-1).y,right.at(-1).y);
  const start = Math.max(left[0].y,right[0].y);
  if (last-start < height*.12) return lines;
  // Full-width lines break two-column runs. Read the left column before the right in each run.
  const result = [];
  let l = [], r = [];
  const flush = () => { result.push(...l,...r); l=[]; r=[]; };
  for (const line of lines) {
    if (line.y < start-52 || line.y > last+50 || (line.x < center-width*.1 && line.end > center+width*.11)) {
      flush();
      result.push(line);
    } else if (line.x < center-width*.025) l.push(line);
    else r.push(line);
  }
  flush();
  return result;
}

function heading(line, typical, fonts) {
  const text = normalized(line.text);
  if (text.length < 3 || text.length > 135 || /[;,]$|^https?:|@/.test(text)) return false;
  const spaced = /^(?:[\p{L}]\s){3,}[\p{L}]$/u.test(text) ? text.replaceAll(" ","") : text;
  if ((!text.endsWith(".") && sectionPattern.test(spaced)) || /^(chapter|глава|part|часть)\s+(?:[\divx]+)\b/i.test(spaced)) return true;
  if (line.y < 38 || text.endsWith(".") || /^(?:fig(?:ure)?\.?|table|рис\.?|таблица)\s+\d/i.test(text)) return false;
  const font = fonts.get(line.font);
  const distinct = font && (font.chars < typical.chars*.2) && line.size >= typical.size*.92;
  return (numberedHeading.test(text) && distinct) ||
    (line.size >= typical.size*1.38 && text.split(" ").length < 15);
}

function lineText(lines) {
  const paragraphs = [];
  let paragraph = "";
  let previous;
  for (const line of lines) {
    const text = normalized(line.text);
    if (!text) continue;
    if (previous && (line.y < previous.y-10 || line.y-previous.y > Math.max(line.size,previous.size)*1.75)) {
      paragraphs.push(paragraph);
      paragraph = "";
    }
    const hyphenated = /[\p{L}]-$/u.test(paragraph) && /^[\p{Ll}]/u.test(text);
    paragraph = hyphenated ? paragraph.slice(0,-1)+text : paragraph ? paragraph+" "+text : text;
    previous = line;
  }
  if (paragraph) paragraphs.push(paragraph);
  return paragraphs.join("\n\n");
}

async function outlineEntries(pdf) {
  const entries = [];
  async function visit(items, level) {
    for (const item of items ?? []) {
      if (entries.length >= 1500) return;
      if (item.dest) {
        try {
          const destination = typeof item.dest === "string" ? await pdf.getDestination(item.dest) : item.dest;
          const ref = destination?.[0];
          const page = (Number.isInteger(ref) ? ref : await pdf.getPageIndex(ref))+1;
          if (page>=1 && page<=pdf.numPages && item.title.trim()) entries.push({page,title:normalized(item.title.replace(/[\u0000-\u001F\u007F-\u009F]/g,"")),level:Math.min(level,6)});
        } catch { /* An unresolved PDF outline destination can be recovered by page headings. */ }
      }
      await visit(item.items,level+1);
    }
  }
  await visit(await pdf.getOutline(),0);
  return entries;
}

function findBoundaries(pages, outline) {
  const found = [];
  const seen = new Set();
  const outlineByPage = Map.groupBy ? Map.groupBy(outline,(item) => item.page) : new Map();
  if (!Map.groupBy) for (const item of outline) outlineByPage.set(item.page,[...(outlineByPage.get(item.page) ?? []),item]);
  const duplicateHeadings = new Map();
  for (const page of pages) {
    for (const line of page.lines.filter((line) => line.y < 38 || line.y > page.height-36)) {
      const key = trimmedKey(line.text).replace(/\d+/g,"");
      if (key.length > 3) duplicateHeadings.set(key,(duplicateHeadings.get(key) ?? 0)+1);
    }
  }
  for (const page of pages) {
    page.lines = page.lines.filter((line) => {
      if (line.y >= 38 && line.y <= page.height-36) return true;
      const key = trimmedKey(line.text).replace(/\d+/g,"");
      return !/^\d+$/.test(line.text.trim()) && (duplicateHeadings.get(key) ?? 0)<2;
    });
    const usage = new Map();
    for (const line of page.lines) {
      const key = line.font;
      const item = usage.get(key) ?? {chars:0,size:line.size};
      item.chars += line.text.length;
      usage.set(key,item);
    }
    const typical = [...usage.values()].sort((a,b) => b.chars-a.chars)[0] ?? {size:11,chars:1};
    const pageOutline = outlineByPage.get(page.number) ?? [];
    const anchored = new Set();
    for (const entry of pageOutline) {
      const key = trimmedKey(entry.title);
      const index = page.lines.findIndex((line) => {
        const candidate = trimmedKey(line.text);
        return candidate.length >= 6 && (candidate===key || candidate.startsWith(key) || key.startsWith(candidate));
      });
      // Multiple outline entries may share one page. Prefer visible headings where coordinates are unavailable.
      if (index >= 0 || !anchored.size) {
        const line = Math.max(0,index);
        if (!anchored.has(line)) {
          found.push({...entry,line});
          anchored.add(line);
        }
      }
    }
    for (const [index,line] of page.lines.entries()) {
      if (anchored.has(index) || !heading(line,typical,usage)) continue;
      const raw = normalized(line.text);
      const title = /^(?:[\p{L}]\s){3,}[\p{L}]$/u.test(raw) ? raw.replaceAll(" ","").replace(/^abstract$/i,"Abstract") : raw;
      if (title.length < 3 || seen.has(trimmedKey(title)) || /^articleinfo$/i.test(title) ||
          (!sectionPattern.test(title) && !numberedHeading.test(title) && page.number===1 && !pageOutline.length)) continue;
      const level = Math.min((title.match(/^\d+(?:\.\d+)+/)?.[0].split(".").length ?? 1)-1,6);
      found.push({page:page.number,line:index,title,level});
      seen.add(trimmedKey(title));
    }
  }
  return found.sort((a,b) => a.page-b.page || a.line-b.line);
}

const PART_SIZE = 11000;
function splitPassages(passages) {
  const out = [];
  let current = [], length = 0;
  const flush = () => { if (current.length) out.push(current); current=[]; length=0; };
  for (const passage of passages) {
    let source = passage.text;
    while (source) {
      const room = PART_SIZE-length;
      if (room < 600 || current.length >= 30) { flush(); continue; }
      let end = Math.min(room,source.length);
      if (end < source.length) {
        const para = source.lastIndexOf("\n\n",end);
        const sentence = Math.max(source.lastIndexOf(". ",end),source.lastIndexOf("? ",end),source.lastIndexOf("! ",end));
        const word = source.lastIndexOf(" ",end);
        if (para >= room*.55) end = para;
        else if (sentence >= room*.60) end = sentence+1;
        else if (word > room*.70) end = word;
      }
      const text = source.slice(0,end).trim();
      if (text) { current.push({page:passage.page,text}); length += text.length; }
      source = source.slice(end).trimStart();
      if (source) flush();
    }
  }
  flush();
  return out;
}

function structure(pages, outline) {
  let candidates = findBoundaries(pages,outline);
  const abstract = candidates.find((item) => item.page===1 && /^(abstract|аннотация)$/i.test(item.title));
  if (abstract) {
    const line = pages[0].lines[abstract.line];
    if (line) {
      abstract.column = line.x;
      abstract.startY = line.y;
    }
    const offset = abstract.line;
    candidates = candidates.filter((item) => item.page>1 || item.line>=offset);
    abstract.line=0;
  }
  const fallback = [];
  if (!candidates.length || candidates[0].page>1 || candidates[0].line>0) {
    fallback.push({page:1,line:0,title:candidates.length?"Начало документа":null,level:0});
  }
  const anchors = [...fallback,...candidates];
  const sections = [];
  for (const [i,start] of anchors.entries()) {
    const next = anchors[i+1];
    const lastPage = next ? Math.max(start.page,next.page-(next.line===0 ? 1 : 0)) : pages.length;
    const windowSize = start.title ? Math.max(1,lastPage-start.page+1) : 8;
    for (let firstPage=start.page; firstPage<=lastPage; firstPage+=windowSize) {
      const endPage = Math.min(lastPage,firstPage+windowSize-1);
      const passages = [];
      for (let number=firstPage; number<=endPage; number++) {
        const lines = pages[number-1].lines;
        const from = number===start.page ? start.line : 0;
        const to = number===next?.page ? next.line : lines.length;
        let selected = lines.slice(from,to);
        if (number===start.page && start.startY!=null) {
          selected = selected.filter((line) => line.y >= start.startY-1 &&
            (start.column<90 || line.x >= start.column-10));
        }
        const text = lineText(selected);
        if (text) passages.push({page:number,text});
      }
      if (!passages.length && anchors.length>1) continue;
      sections.push({
        title:start.title ?? (firstPage===endPage ? "Страница "+firstPage : "Страницы "+firstPage+"–"+endPage),
        level:start.level,firstPage,lastPage:endPage,parts:splitPassages(passages)
      });
    }
  }
  return sections;
}

export async function indexPdf(file, progress) {
  const pdf = await openPdf(file);
  try {
    if (pdf.numPages>2000) throw new Error("В одном PDF может быть до 2 000 страниц. Загрузите нужный том или главу.");
    const {info} = await pdf.getMetadata().catch(() => ({}));
    const outline = await outlineEntries(pdf).catch(() => []);
    const pages = [];
    for (let number=1; number<=pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const bounds = page.getViewport({scale:1,rotation:0});
      pages.push({number,height:bounds.height,lines:extractLines(content.items,bounds.height,bounds.width)});
      page.cleanup();
      progress(number,pdf.numPages);
      if (number % 5 === 0) await new Promise((resolve) => setTimeout(resolve,0));
    }
    return {
      title:normalized(info?.Title || "").replace(/^[\s.]+$/,"") || file.name.replace(/\.pdf$/i,"").replace(/_/g," "),
      author:normalized(info?.Author || ""),pageCount:pdf.numPages,fileSize:file.size,filename:file.name,
      sections:structure(pages,outline)
    };
  } finally { await pdf.destroy(); }
}

export async function drawPdfPage(pdf, number, container, availableWidth) {
  const page = await pdf.getPage(number);
  const unit = page.getViewport({scale:1});
  const width = Math.min(Math.max(availableWidth,240),1000);
  const display = page.getViewport({scale:width/unit.width});
  const ratio = Math.min(globalThis.devicePixelRatio || 1,2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(display.width*ratio);
  canvas.height = Math.ceil(display.height*ratio);
  canvas.style.width = display.width+"px";
  canvas.style.height = display.height+"px";
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label","Страница PDF "+number);
  await page.render({canvas,viewport:display,transform:[ratio,0,0,ratio,0,0]}).promise;
  if (container.isConnected) container.replaceChildren(canvas);
  const content = await page.getTextContent();
  const bounds = page.getViewport({scale:1,rotation:0});
  return lineText(extractLines(content.items,bounds.height,bounds.width));
}
