(function () {
  "use strict";

  const PDF_WORKER = window.PDF_WORKER_BLOB_URL || "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const PRICEBOOK_KEY = "metcash-pricebook-v1";
  const LINKS_KEY = "metcash-pricebook-links-v1";

  // x-coordinate ranges of the Metcash invoice table columns.
  const COLUMN_RANGES = [
    { key: "item", min: 35, max: 80, kind: "text" },
    { key: "description", min: 80, max: 270, kind: "description" },
    { key: "plu", min: 270, max: 303, kind: "compact" },
    { key: "origin", min: 303, max: 333, kind: "compact" },
    { key: "quantity", min: 333, max: 380, kind: "number" },
    { key: "unit", min: 380, max: 425, kind: "compact" },
    { key: "unitCost", min: 425, max: 460, kind: "number" },
    { key: "special", min: 460, max: 490, kind: "flag" },
    { key: "totalQuantity", min: 490, max: 530, kind: "number" },
    { key: "costUnit", min: 530, max: 575, kind: "number" },
    { key: "totalCost", min: 575, max: 611, kind: "number" },
    { key: "gst", min: 611, max: 620, kind: "flag" },
    { key: "units", min: 620, max: 650, kind: "compact" },
    { key: "retailRrp", min: 650, max: 700, kind: "number" },
    { key: "retailTotal", min: 700, max: 748, kind: "number" },
    { key: "gp", min: 748, max: 790, kind: "number" }
  ];

  const TABLE_COLUMNS = [
    { key: "page", label: "Page", kind: "integer" },
    { key: "item", label: "Item", kind: "text" },
    { key: "description", label: "Item Description", kind: "description" },
    { key: "trueCost", label: "Actual Cost", kind: "trueCost" },
    { key: "pricebook", label: "Price Book Item", kind: "pricebook" },
    { key: "pbCost", label: "Price Book Cost", kind: "money4" },
    { key: "change", label: "Change", kind: "change" },
    { key: "changePct", label: "Change %", kind: "pct" },
    { key: "pbSell", label: "Sell", kind: "money2" },
    { key: "pbGp", label: "Price Book GP %", kind: "pct" },
    { key: "newGp", label: "GP % at Actual Cost", kind: "pct" },
    { key: "plu", label: "PLU", kind: "compact" },
    { key: "quantity", label: "Quantity", kind: "number" },
    { key: "unit", label: "Unit", kind: "compact" },
    { key: "unitCost", label: "Cost", kind: "number" },
    { key: "totalQuantity", label: "Total Quantity", kind: "number" },
    { key: "costUnit", label: "Cost/Unit", kind: "number" },
    { key: "totalCost", label: "Total Cost", kind: "number" },
    { key: "units", label: "Units", kind: "compact" },
    { key: "retailRrp", label: "Retail RRP", kind: "number" },
    { key: "gp", label: "Invoice GP %", kind: "number" }
  ];

  const NOISE_TOKENS = new Set([
    "CERT", "SPECIAL", "SPECIALS", "BUY", "PER", "THE", "AND", "OF", "AU", "AUS", "AUSTRALIAN",
    "LOOSE", "MEDIUM", "MED", "PREMIUM", "GENERIC", "PP", "HI", "FRESH", "KG", "EACH", "EA",
    "BUNCH", "BUN", "PUNNET", "PKT", "PACK", "P", "TAG", "STAGE", "LARGE", "LGE", "LRG", "SMALL"
  ]);

  const state = {
    fileName: "",
    rows: [],
    unfulfilled: [],
    pages: 0,
    metadata: {},
    pricebook: null,
    links: {},
    wizard: null
  };

  const $ = id => document.getElementById(id);
  const els = {
    dropZone: $("dropZone"),
    fileInput: $("fileInput"),
    fileName: $("fileName"),
    pbDropZone: $("pbDropZone"),
    pbFileInput: $("pbFileInput"),
    pbFileName: $("pbFileName"),
    pbMeta: $("pbMeta"),
    pbNotice: $("pbNotice"),
    downloadBtn: $("downloadBtn"),
    matchBtn: $("matchBtn"),
    clearBtn: $("clearBtn"),
    rowsFact: $("rowsFact"),
    pagesFact: $("pagesFact"),
    invoiceFact: $("invoiceFact"),
    dateFact: $("dateFact"),
    summaryChips: $("summaryChips"),
    message: $("message"),
    statusPill: $("statusPill"),
    rowCount: $("rowCount"),
    emptyState: $("emptyState"),
    tableWrap: $("tableWrap"),
    tableHead: $("tableHead"),
    tableBody: $("tableBody"),
    unfulfilledSection: $("unfulfilledSection"),
    unfulfilledCount: $("unfulfilledCount"),
    unfulfilledList: $("unfulfilledList"),
    wizard: $("wizard"),
    wizardStep: $("wizardStep"),
    wizardInvoice: $("wizardInvoice"),
    wizardSearch: $("wizardSearch"),
    wizardList: $("wizardList"),
    wizardClose: $("wizardClose"),
    wizardUnlink: $("wizardUnlink"),
    wizardSkipAll: $("wizardSkipAll"),
    wizardSkip: $("wizardSkip"),
    wizardLink: $("wizardLink")
  };

  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;

  state.pricebook = readStorage(PRICEBOOK_KEY, null);
  if (state.pricebook && !Array.isArray(state.pricebook.entries)) state.pricebook = null;
  state.links = readStorage(LINKS_KEY, {}) || {};

  wireDropZone(els.dropZone, els.fileInput, handleInvoiceFile);
  wireDropZone(els.pbDropZone, els.pbFileInput, handlePricebookFile);

  els.downloadBtn.addEventListener("click", downloadWorkbook);
  els.clearBtn.addEventListener("click", clearInvoice);
  els.matchBtn.addEventListener("click", () => openWizard(unknownRowIndexes(), false));

  els.tableBody.addEventListener("click", event => {
    const button = event.target.closest("button[data-row]");
    if (!button) return;
    openWizard([Number(button.dataset.row)], true);
  });

  els.wizardSearch.addEventListener("input", () => renderCandidates());
  els.wizardList.addEventListener("click", event => {
    const li = event.target.closest("li[data-index]");
    if (!li || !state.wizard) return;
    state.wizard.selected = Number(li.dataset.index);
    renderCandidates(true);
  });
  els.wizardList.addEventListener("dblclick", event => {
    const li = event.target.closest("li[data-index]");
    if (!li || !state.wizard) return;
    state.wizard.selected = Number(li.dataset.index);
    wizardLinkSelected();
  });
  els.wizardLink.addEventListener("click", wizardLinkSelected);
  els.wizardSkip.addEventListener("click", wizardNext);
  els.wizardSkipAll.addEventListener("click", closeWizard);
  els.wizardClose.addEventListener("click", closeWizard);
  els.wizardUnlink.addEventListener("click", wizardUnlink);
  els.wizardSearch.addEventListener("keydown", event => {
    if (!state.wizard) return;
    const list = state.wizard.candidates || [];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!list.length) return;
      const pos = list.findIndex(c => c.index === state.wizard.selected);
      const next = event.key === "ArrowDown" ? Math.min(list.length - 1, pos + 1) : Math.max(0, pos - 1);
      state.wizard.selected = list[next].index;
      renderCandidates(true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      wizardLinkSelected();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && state.wizard) closeWizard();
  });

  renderHeader();
  renderPricebookInfo();
  render();

  // ---------- File handling ----------

  function wireDropZone(zone, input, handler) {
    input.addEventListener("change", event => {
      const file = event.target.files && event.target.files[0];
      if (file) handler(file);
      input.value = "";
    });
    ["dragenter", "dragover"].forEach(name => zone.addEventListener(name, event => {
      event.preventDefault();
      zone.classList.add("is-over");
    }));
    ["dragleave", "drop"].forEach(name => zone.addEventListener(name, event => {
      event.preventDefault();
      zone.classList.remove("is-over");
    }));
    zone.addEventListener("drop", event => {
      const file = event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handler(file);
    });
  }

  async function handleInvoiceFile(file) {
    if (!window.pdfjsLib || !window.XLSX) {
      setMessage("PDF or Excel library did not load. Refresh this page.", "error");
      return;
    }
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      setMessage("Select a PDF invoice file.", "error");
      return;
    }

    clearRowsOnly();
    state.fileName = file.name;
    els.fileName.textContent = file.name;
    setBusy("Reading PDF");
    setMessage("Reading invoice rows...");

    try {
      const result = await parseInvoicePdf(file);
      state.rows = result.rows;
      state.unfulfilled = result.unfulfilled;
      state.pages = result.pages;
      state.metadata = result.metadata;
      applyPricebook();

      if (!state.rows.length) {
        setMessage("No invoice rows were found. This page expects the Metcash invoice format.", "error");
        setBusy("No rows");
      } else {
        setMessage("Read " + state.rows.length + " rows." + (state.pricebook ? "" : " Load a price book to compare costs."), "success");
        setBusy("Parsed");
      }
      render();
      maybeStartWizard();
    } catch (error) {
      console.error(error);
      setMessage(error.message || "Could not read this PDF.", "error");
      setBusy("Error");
    }
  }

  async function handlePricebookFile(file) {
    if (!window.XLSX) {
      setMessage("Excel library did not load. Refresh this page.", "error");
      return;
    }
    if (!/\.xlsx?$/i.test(file.name)) {
      setMessage("Select a price book .xlsx file.", "error");
      return;
    }

    setBusy("Reading price book");
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array" });
      const parsed = parsePricebook(workbook);
      if (!parsed.entries.length) {
        setMessage("No products were found in that price book. Expected the Price Book Report export (APN, Description, $U/Co, $Sell).", "error");
        setBusy("Error");
        return;
      }
      state.pricebook = {
        fileName: file.name,
        loadedAt: new Date().toISOString(),
        generated: parsed.generated,
        entries: parsed.entries
      };
      writeStorage(PRICEBOOK_KEY, state.pricebook);
      renderPricebookInfo();
      applyPricebook();
      render();
      setMessage("Price book loaded: " + parsed.entries.length + " products.", "success");
      setBusy("Ready");
      maybeStartWizard();
    } catch (error) {
      console.error(error);
      setMessage("Could not read that price book: " + (error.message || error), "error");
      setBusy("Error");
    }
  }

  // ---------- Price book parsing ----------

  function parsePricebook(workbook) {
    const entries = [];
    const seen = new Set();
    let generated = "";

    for (const sheetName of workbook.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: true, defval: null });
      let cols = null;

      for (let r = 0; r < rows.length; r += 1) {
        const row = rows[r] || [];
        const cells = row.map(cell => (cell === null || cell === undefined ? "" : String(cell).trim()));

        const generatedCell = cells.find(cell => /^Generated\s/i.test(cell));
        if (generatedCell && !generated) generated = generatedCell.replace(/^Generated\s+/i, "");

        // Header row ("APN", "Description", ...). The cost/sell sub-headers sit on the next row.
        const apnCol = cells.findIndex(cell => /^APN$/i.test(cell));
        const descCol = cells.findIndex(cell => /^Description$/i.test(cell));
        if (apnCol !== -1 && descCol !== -1) {
          const sub = (rows[r + 1] || []).map(cell => (cell === null || cell === undefined ? "" : String(cell).trim()));
          const find = (list, pattern) => list.findIndex(cell => pattern.test(cell));
          cols = {
            apn: apnCol,
            itemNo: find(cells, /^Item\s*No$/i),
            directNo: find(cells, /^Direct\s*No$/i),
            description: descCol,
            cartonQty: find(cells, /^C\/?\s*Qty$/i),
            promo: find(cells, /^Promo/i),
            gst: find(cells, /^GST$/i),
            cartonCost: firstFound(find(sub, /C\/\s*Co/i), find(cells, /C\/\s*Co/i)),
            unitCost: firstFound(find(sub, /U\/\s*Co/i), find(cells, /U\/\s*Co/i)),
            sell: firstFound(find(sub, /Sell/i), find(cells, /Sell/i)),
            gp: firstFound(find(sub, /GP/i), find(cells, /GP/i))
          };
          continue;
        }

        if (!cols || cols.unitCost === -1) continue;
        const description = cleanSpaces(cells[cols.description]);
        const unitCost = toNumber(cells[cols.unitCost]);
        if (!description || unitCost === "") continue;

        const entry = {
          apn: compact(cells[cols.apn]),
          itemNo: cols.itemNo >= 0 ? compact(cells[cols.itemNo]) : "",
          directNo: cols.directNo >= 0 ? compact(cells[cols.directNo]) : "",
          description,
          cartonQty: cols.cartonQty >= 0 ? toNumber(cells[cols.cartonQty]) : "",
          cartonCost: cols.cartonCost >= 0 ? toNumber(cells[cols.cartonCost]) : "",
          unitCost,
          sell: cols.sell >= 0 ? toNumber(cells[cols.sell]) : "",
          gp: cols.gp >= 0 ? toNumber(cells[cols.gp]) : "",
          gst: isGstFlag(cols.gst >= 0 ? cells[cols.gst] : "")
        };
        const key = entryKey(entry);
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push(entry);
      }
    }
    return { entries, generated };
  }

  function firstFound(a, b) {
    return a !== -1 ? a : b;
  }

  function isGstFlag(value) {
    return /^(Y|YES|\*|GST)$/i.test(String(value || "").trim());
  }

  function entryKey(entry) {
    return (entry.apn || "") + "|" + entry.description.toUpperCase();
  }

  // ---------- Matching ----------

  function applyPricebook() {
    for (const row of state.rows) clearMatchFields(row);
    if (!state.pricebook) return;

    const entries = state.pricebook.entries;
    const byKey = new Map(entries.map((entry, index) => [entryKey(entry), index]));
    const byApn = new Map();
    const byCode = new Map();
    const byDesc = new Map();
    entries.forEach((entry, index) => {
      if (entry.apn && !byApn.has(entry.apn)) byApn.set(entry.apn, index);
      for (const code of [entry.itemNo, entry.directNo]) {
        if (code && !byCode.has(code)) byCode.set(code, index);
      }
      const norm = normaliseDescription(entry.description);
      if (norm && !byDesc.has(norm)) byDesc.set(norm, index);
    });

    for (const row of state.rows) {
      const link = state.links[row.item];
      let index;
      if (link) {
        index = byKey.get(link.key);
        if (index === undefined && link.apn) index = byApn.get(link.apn);
        if (index === undefined) index = entries.findIndex(entry => entry.description.toUpperCase() === String(link.description || "").toUpperCase());
        if (index !== undefined && index !== -1) {
          setMatch(row, index, "Linked");
          continue;
        }
      }
      index = byCode.get(row.item);
      if (index !== undefined) {
        setMatch(row, index, "Item no. match");
        continue;
      }
      index = byDesc.get(normaliseDescription(row.description));
      if (index !== undefined) {
        setMatch(row, index, "Exact name match");
      }
    }
  }

  function setMatch(row, index, how) {
    const entry = state.pricebook.entries[index];
    row.match = entry;
    row.matchIndex = index;
    row.matchHow = how;

    const actual = toNumber(row.trueCost);
    row.pbCost = entry.unitCost;
    row.pbSell = entry.sell;
    row.pbGp = entry.gp;
    row.change = "";
    row.changePct = "";
    row.newGp = "";
    row.priceDirection = "";

    if (actual !== "" && entry.unitCost !== "") {
      row.change = round(actual - entry.unitCost, 4);
      row.changePct = entry.unitCost ? round((row.change / entry.unitCost) * 100, 1) : "";
      if (row.change > 0.00005) row.priceDirection = "up";
      if (row.change < -0.00005) row.priceDirection = "down";
    }
    if (actual !== "" && entry.sell) {
      const sellExGst = entry.gst ? entry.sell / 1.1 : entry.sell;
      row.newGp = round(((sellExGst - actual) / sellExGst) * 100, 1);
    }
  }

  function clearMatchFields(row) {
    for (const key of ["match", "matchIndex", "matchHow", "pbCost", "pbSell", "pbGp", "change", "changePct", "newGp", "priceDirection"]) {
      row[key] = key === "match" ? null : "";
    }
  }

  function normaliseDescription(value) {
    return cleanSpaces(String(value || "").toUpperCase().replace(/[^A-Z0-9]+/g, " "));
  }

  function tokens(value) {
    const expanded = String(value || "").toUpperCase()
      .replace(/\bS\s*\/\s*LESS\b/g, "SEEDLESS")
      .replace(/\bW\s*\/\s*MELON\b/g, "WATERMELON")
      .replace(/\bR\s*\/\s*MELON\b/g, "ROCKMELON")
      .replace(/\bSMTH\b/g, "SMITH");
    return normaliseDescription(expanded)
      .split(" ")
      .filter(Boolean)
      .map(token => token.replace(/(\d+)(G|GM|GMS|GRAM|GRAMS)$/, "$1G").replace(/(\d+)(KG|KGS)$/, "$1KG"))
      .filter(token => !NOISE_TOKENS.has(token));
  }

  function stem(token) {
    if (/^\d/.test(token)) return token;
    return token.replace(/IES$/, "Y").replace(/(OES|ES)$/, "O").replace(/S$/, "");
  }

  function tokenScore(a, b) {
    if (a === b) return 1;
    const sa = stem(a);
    const sb = stem(b);
    if (sa === sb) return 0.95;
    if (sa.length >= 3 && sb.length >= 3 && (sa.startsWith(sb) || sb.startsWith(sa))) return 0.7;
    return 0;
  }

  function scoreCandidate(row, entry) {
    const invoiceTokens = tokens(row.description);
    const entryTokens = tokens(entry.description);
    if (!invoiceTokens.length || !entryTokens.length) return 0;

    let matched = 0;
    invoiceTokens.forEach((token, position) => {
      let best = 0;
      for (const candidate of entryTokens) best = Math.max(best, tokenScore(token, candidate));
      // The first word of the invoice description is usually the product type, so weight it.
      matched += best * (position === 0 ? 2 : 1);
    });
    let entryMatched = 0;
    for (const token of entryTokens) {
      let best = 0;
      for (const candidate of invoiceTokens) best = Math.max(best, tokenScore(token, candidate));
      entryMatched += best;
    }
    const recall = matched / (invoiceTokens.length + 1);
    const precision = entryMatched / entryTokens.length;
    let score = recall * 0.65 + precision * 0.35;
    if (score === 0) return 0;

    // Same selling unit (KG vs each) is a strong hint.
    const invoiceKg = /KG/i.test(row.units || "");
    const entryKg = /\bKG\b|PER KG/i.test(entry.description) && !/\d\s*KG\b/i.test(entry.description);
    if (invoiceKg === entryKg) score += 0.08;

    // A similar cost is a mild hint.
    const actual = toNumber(row.trueCost);
    if (actual !== "" && entry.unitCost) {
      const ratio = Math.abs(actual - entry.unitCost) / Math.max(actual, entry.unitCost);
      score += Math.max(0, 0.12 * (1 - ratio * 2));
    }
    return score;
  }

  function unknownRowIndexes() {
    if (!state.pricebook) return [];
    return state.rows.map((row, index) => (row.match ? -1 : index)).filter(index => index !== -1);
  }

  function maybeStartWizard() {
    const unknown = unknownRowIndexes();
    if (state.pricebook && state.rows.length && unknown.length) openWizard(unknown, false);
  }

  // ---------- Wizard ----------

  function openWizard(rowIndexes, single) {
    if (!state.pricebook) {
      setMessage("Load a price book first, then link items.", "error");
      return;
    }
    if (!rowIndexes.length) return;
    state.wizard = { queue: rowIndexes.slice(), position: 0, single, selected: null, candidates: [] };
    els.wizard.classList.remove("hidden");
    showWizardStep();
  }

  function showWizardStep() {
    const wizard = state.wizard;
    if (!wizard) return;
    if (wizard.position >= wizard.queue.length) {
      closeWizard();
      return;
    }
    const row = state.rows[wizard.queue[wizard.position]];
    els.wizardStep.textContent = wizard.single
      ? (row.match ? "Change or remove the price book link for this item" : "Choose the price book product for this item")
      : "Item " + (wizard.position + 1) + " of " + wizard.queue.length + " not found in the price book";
    els.wizardSkip.textContent = wizard.single ? "Cancel" : "Skip";
    els.wizardSkipAll.classList.toggle("hidden", wizard.single);
    els.wizardUnlink.classList.toggle("hidden", !(state.links[row.item]));

    const actual = toNumber(row.trueCost);
    els.wizardInvoice.innerHTML =
      "<div class=\"desc\">" + escapeHtml(row.description || "(no description)") + "</div>" +
      "<div class=\"meta\">" +
      "<span>Item <strong>" + escapeHtml(row.item) + "</strong></span>" +
      (row.plu ? "<span>PLU <strong>" + escapeHtml(row.plu) + "</strong></span>" : "") +
      "<span>Pack <strong>" + escapeHtml([row.quantity, row.unit].filter(Boolean).join(" ")) + "</strong></span>" +
      "<span>Actual cost <strong>" + (actual === "" ? "-" : "$" + actual.toFixed(4)) + "</strong> / " + escapeHtml(row.units || "unit") + "</span>" +
      (row.match ? "<span>Currently linked to <strong>" + escapeHtml(row.match.description) + "</strong></span>" : "") +
      "</div>";

    wizard.selected = row.match ? row.matchIndex : null;
    wizard.ranked = state.pricebook.entries
      .map((entry, index) => ({ entry, index, score: scoreCandidate(row, entry) }))
      .sort((a, b) => b.score - a.score || a.entry.description.localeCompare(b.entry.description));
    els.wizardSearch.value = "";
    renderCandidates();
    setTimeout(() => els.wizardSearch.focus(), 0);
  }

  function renderCandidates(keepScroll) {
    const wizard = state.wizard;
    if (!wizard) return;
    const query = normaliseDescription(els.wizardSearch.value);
    let list;
    if (query) {
      const words = query.split(" ");
      list = wizard.ranked.filter(({ entry }) => {
        const hay = normaliseDescription(entry.description + " " + entry.apn + " " + entry.itemNo + " " + entry.directNo);
        return words.every(word => hay.includes(word));
      }).slice(0, 60);
    } else {
      list = wizard.ranked.filter(candidate => candidate.score > 0).slice(0, 12);
      if (!list.length) list = wizard.ranked.slice(0, 12);
    }

    if (wizard.selected === null && list.length && !query) wizard.selected = list[0].index;
    if (wizard.selected !== null && !list.some(c => c.index === wizard.selected) && query && list.length) {
      wizard.selected = list[0].index;
    }
    wizard.candidates = list;

    const linkedCount = countLinksByEntry();
    const scrollTop = els.wizardList.scrollTop;
    els.wizardList.innerHTML = list.length ? list.map(({ entry, index }) => {
      const others = linkedCount.get(entryKey(entry)) || 0;
      const meta = [
        entry.apn ? "APN " + entry.apn : "",
        entry.cartonQty !== "" ? "Carton qty " + entry.cartonQty : "",
        entry.sell !== "" ? "Sell $" + Number(entry.sell).toFixed(2) : "",
        entry.gp !== "" ? "GP " + entry.gp + "%" : ""
      ].filter(Boolean).join(" · ");
      return "<li class=\"candidate" + (index === wizard.selected ? " selected" : "") + "\" data-index=\"" + index + "\">" +
        "<span class=\"c-name\">" + escapeHtml(entry.description) + "</span>" +
        "<span class=\"c-cost\">$" + Number(entry.unitCost).toFixed(4) + "</span>" +
        "<span class=\"c-meta\">" + escapeHtml(meta) +
        (others ? " · <span class=\"c-linked\">already linked to " + others + " invoice item" + (others === 1 ? "" : "s") + "</span>" : "") +
        "</span></li>";
    }).join("") : "<li class=\"candidates-empty\">No price book products match that search.</li>";
    if (keepScroll) els.wizardList.scrollTop = scrollTop;
    else els.wizardList.scrollTop = 0;

    const selectedEl = els.wizardList.querySelector(".candidate.selected");
    if (keepScroll && selectedEl) selectedEl.scrollIntoView({ block: "nearest" });
    els.wizardLink.disabled = wizard.selected === null;
  }

  function countLinksByEntry() {
    const counts = new Map();
    for (const link of Object.values(state.links)) {
      counts.set(link.key, (counts.get(link.key) || 0) + 1);
    }
    return counts;
  }

  function wizardLinkSelected() {
    const wizard = state.wizard;
    if (!wizard || wizard.selected === null) return;
    const row = state.rows[wizard.queue[wizard.position]];
    const entry = state.pricebook.entries[wizard.selected];
    state.links[row.item] = {
      key: entryKey(entry),
      apn: entry.apn,
      description: entry.description,
      invoiceDescription: row.description,
      linkedAt: new Date().toISOString()
    };
    writeStorage(LINKS_KEY, state.links);
    applyPricebook();
    render();
    wizardNext();
  }

  function wizardUnlink() {
    const wizard = state.wizard;
    if (!wizard) return;
    const row = state.rows[wizard.queue[wizard.position]];
    delete state.links[row.item];
    writeStorage(LINKS_KEY, state.links);
    clearMatchFields(row);
    applyPricebook();
    render();
    wizardNext();
  }

  function wizardNext() {
    if (!state.wizard) return;
    state.wizard.position += 1;
    showWizardStep();
  }

  function closeWizard() {
    state.wizard = null;
    els.wizard.classList.add("hidden");
    render();
  }

  // ---------- Invoice PDF parsing ----------

  async function parseInvoicePdf(file) {
    const data = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data }).promise;
    const rows = [];
    const allLineText = [];
    const documentLines = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const fragments = textContent.items
        .map(item => ({ text: String(item.str || ""), x: item.transform[4], y: item.transform[5] }))
        .filter(fragment => fragment.text.trim().length > 0);

      for (const line of groupFragmentsByLine(fragments)) {
        const ordered = line.fragments.slice().sort((a, b) => a.x - b.x);
        const lineText = cleanSpaces(ordered.map(fragment => fragment.text.trim()).join(" "));
        allLineText.push(lineText);
        documentLines.push({ page: pageNumber, text: lineText, fragments: ordered });
        const parsed = parseInvoiceLine(ordered, pageNumber);
        if (parsed) {
          parsed.rawText = lineText;
          rows.push(parsed);
        }
      }
    }

    return {
      pages: pdf.numPages,
      rows,
      unfulfilled: parseUnfulfilledItems(documentLines, rows),
      metadata: parseMetadata(allLineText)
    };
  }

  function groupFragmentsByLine(fragments) {
    const sorted = fragments.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const fragment of sorted) {
      let line = lines.find(candidate => Math.abs(candidate.y - fragment.y) <= 2.5);
      if (!line) {
        line = { y: fragment.y, fragments: [] };
        lines.push(line);
      }
      line.fragments.push(fragment);
      line.y = (line.y * (line.fragments.length - 1) + fragment.y) / line.fragments.length;
    }
    return lines;
  }

  function isItemCodeFragment(fragment) {
    // Metcash item codes are usually 6 digits but some (e.g. 89949 MANGO CERT) are shorter.
    return fragment.x >= 35 && fragment.x < 80 && /^\d{4,7}$/.test(fragment.text.trim());
  }

  function parseInvoiceLine(fragments, pageNumber) {
    if (!fragments.some(isItemCodeFragment)) return null;
    // A real invoice line always has a cost per unit.
    if (!fragments.some(fragment => fragment.x >= 530 && fragment.x < 575)) return null;

    const row = { page: pageNumber };
    for (const column of COLUMN_RANGES) row[column.key] = "";

    for (const fragment of fragments) {
      const text = fragment.text.trim();
      if (!text) continue;
      const column = COLUMN_RANGES.find(candidate => fragment.x >= candidate.min && fragment.x < candidate.max);
      if (!column) continue;
      row[column.key] = appendCell(row[column.key], text, column.kind);
      if (text.includes("$")) row.special = appendCell(row.special, "$", "flag");
      if (text.includes("*") && fragment.x >= 575 && fragment.x < 650) row.gst = appendCell(row.gst, "*", "flag");
    }

    for (const column of COLUMN_RANGES) {
      if (column.kind === "number") row[column.key] = normaliseNumber(row[column.key]);
      if (column.kind === "compact") row[column.key] = compact(row[column.key]);
      if (column.kind === "flag") row[column.key] = normaliseFlag(row[column.key]);
    }

    row.item = compact(row.item);
    row.description = cleanSpaces(row.description);
    row.trueCost = calculateTrueCost(row.costUnit);
    return row.item ? row : null;
  }

  function parseUnfulfilledItems(lines, rows) {
    const rowsByItem = new Map(rows.map(row => [compact(row.item), row]));
    const found = [];
    let inSection = false;
    let seenSection = false;
    let reason = "";
    let lastPage = 0;

    for (const line of lines) {
      const text = cleanSpaces(line.text);
      if (!text) continue;

      if (line.page !== lastPage) {
        inSection = false;
        lastPage = line.page;
      }

      if (/^(unfulfilled|unsupplied|not\s+supplied|non[-\s]?supply)\b.*$/i.test(text) && text.split(" ").length <= 4) {
        inSection = true;
        seenSection = true;
        continue;
      }

      // The section can continue on the next page after the repeated page header.
      if (!inSection && seenSection && (/^Item\s+Quantity\s+Unit$/i.test(text) || /^Reason\s*:/i.test(text))) {
        inSection = true;
      }
      if (!inSection) continue;

      if (/^(Service fee|Cost of Stock|This invoice|www\.)/i.test(text) || isInvoiceRowLine(line)) {
        inSection = false;
        continue;
      }

      const reasonMatch = text.match(/^Reason\s*:\s*(.*)$/i);
      if (reasonMatch) {
        reason = cleanSpaces(reasonMatch[1]);
        continue;
      }
      if (/^Item\s+Quantity\s+Unit$/i.test(text)) continue;

      const itemMatch = text.match(/^(?:(\d{4,7})\s+)?(.+?)\s+(\d+(?:\.\d+)?)\s+([A-Za-z][A-Za-z0-9\/]*)$/);
      if (!itemMatch) continue;

      const code = itemMatch[1] || "";
      const invoiceRow = code ? rowsByItem.get(code) : null;
      found.push({
        item: code,
        description: cleanSpaces(itemMatch[2]) || (invoiceRow ? invoiceRow.description : ""),
        quantity: itemMatch[3],
        unit: itemMatch[4].toUpperCase(),
        reason: reason || "Reason not stated on invoice",
        page: line.page
      });
    }

    const unique = new Map();
    for (const item of found) {
      const key = [item.item, item.description, item.quantity, item.reason].join("|").toLowerCase();
      if (!unique.has(key)) unique.set(key, item);
    }
    return Array.from(unique.values());
  }

  function isInvoiceRowLine(line) {
    return Array.isArray(line.fragments) && line.fragments.some(isItemCodeFragment) &&
      line.fragments.some(fragment => fragment.x >= 530 && fragment.x < 575);
  }

  function parseMetadata(lines) {
    const joined = lines.join("\n");
    const invoiceMatch = joined.match(/\b(\d{6})\s+(\d{7})\s+(\d{7})\s+(\d{2}\/\d{2}\/\d{2})\b/);
    const orderLine = lines.find(line => /\bN\d{5,}\b/.test(line)) || "";
    const orderMatch = orderLine.match(/\b(N\d{5,})\b\s+(.+)$/);
    return {
      customerNumber: invoiceMatch ? invoiceMatch[1] : "",
      orderNumber: invoiceMatch ? invoiceMatch[2] : "",
      invoiceNumber: invoiceMatch ? invoiceMatch[3] : "",
      invoiceDate: invoiceMatch ? invoiceMatch[4] : "",
      yourOrderNumber: orderMatch ? orderMatch[1] : "",
      yourReference: orderMatch ? cleanSpaces(orderMatch[2]) : ""
    };
  }

  // ---------- Rendering ----------

  function renderHeader() {
    els.tableHead.innerHTML = "<tr>" + TABLE_COLUMNS.map(column => {
      const numberClass = isNumericColumn(column) ? " class=\"number\"" : "";
      return "<th" + numberClass + " data-column=\"" + escapeHtml(column.key) + "\">" + escapeHtml(column.label) + "</th>";
    }).join("") + "</tr>";
  }

  function renderPricebookInfo() {
    const pb = state.pricebook;
    els.pbDropZone.classList.toggle("loaded", Boolean(pb));
    els.pbFileName.textContent = pb ? pb.fileName : "No price book loaded";
    els.pbMeta.textContent = pb
      ? pb.entries.length + " products" + (pb.generated ? " · generated " + pb.generated : "") + " · drop a new one to replace"
      : "Saved in this browser once loaded";
  }

  function render() {
    const hasRows = state.rows.length > 0;
    const unknown = unknownRowIndexes();
    els.rowsFact.textContent = String(state.rows.length);
    els.pagesFact.textContent = String(state.pages || 0);
    els.invoiceFact.textContent = state.metadata.invoiceNumber || "-";
    els.dateFact.textContent = state.metadata.invoiceDate || "-";
    els.rowCount.textContent = hasRows ? state.rows.length + " rows" : "No rows";
    els.downloadBtn.disabled = !hasRows;
    els.clearBtn.disabled = !state.fileName && !hasRows;
    els.matchBtn.disabled = !unknown.length;
    els.matchBtn.textContent = unknown.length ? "Match " + unknown.length + " unknown item" + (unknown.length === 1 ? "" : "s") : "Match unknown items";
    els.pbNotice.classList.toggle("hidden", Boolean(state.pricebook) || !hasRows);
    renderSummary(unknown.length);

    if (!hasRows) {
      els.emptyState.classList.remove("hidden");
      els.tableWrap.classList.add("hidden");
      els.unfulfilledSection.classList.add("hidden");
      els.tableBody.innerHTML = "";
      els.unfulfilledList.innerHTML = "";
      return;
    }

    els.emptyState.classList.add("hidden");
    els.tableWrap.classList.remove("hidden");
    els.unfulfilledSection.classList.remove("hidden");

    els.tableBody.innerHTML = state.rows.map((row, rowIndex) => {
      const unknownRow = state.pricebook && !row.match;
      return "<tr" + (unknownRow ? " class=\"unknown-row\"" : "") + ">" + TABLE_COLUMNS.map(column => {
        const classes = [
          column.key === "description" ? "description" : "",
          isNumericColumn(column) ? "number" : "",
          column.key === "trueCost" ? "true-cost" : "",
          column.key === "pricebook" ? "pricebook-cell" : "",
          (column.key === "change" || column.key === "changePct") && row.priceDirection ? "change-" + row.priceDirection : ""
        ].filter(Boolean).join(" ");
        return "<td" + (classes ? " class=\"" + classes + "\"" : "") + ">" + renderCell(row, column, rowIndex) + "</td>";
      }).join("") + "</tr>";
    }).join("");

    renderUnfulfilledItems();
  }

  function renderSummary(unknownCount) {
    if (!state.rows.length) {
      els.summaryChips.innerHTML = "";
      return;
    }
    if (!state.pricebook) {
      els.summaryChips.innerHTML = "<span class=\"chip unknown\">No price book loaded</span>";
      return;
    }
    const up = state.rows.filter(row => row.priceDirection === "up").length;
    const down = state.rows.filter(row => row.priceDirection === "down").length;
    const same = state.rows.filter(row => row.match && !row.priceDirection).length;
    els.summaryChips.innerHTML =
      "<span class=\"chip up\">Increased <strong>" + up + "</strong></span>" +
      "<span class=\"chip down\">Decreased <strong>" + down + "</strong></span>" +
      "<span class=\"chip\">Unchanged <strong>" + same + "</strong></span>" +
      "<span class=\"chip unknown\">Unknown <strong>" + unknownCount + "</strong></span>";
  }

  function renderCell(row, column, rowIndex) {
    const value = row[column.key];
    switch (column.kind) {
      case "trueCost": {
        const parts = ["<span>" + (value === "" ? "" : Number(value).toFixed(4)) + "</span>"];
        if (row.priceDirection) parts.push(renderPriceChangeIcon(row));
        if (row.special) parts.push("<span class=\"special-tag\" title=\"Special price\">SPECIAL</span>");
        return "<span class=\"actual-cost-content\">" + parts.join("") + "</span>";
      }
      case "pricebook": {
        if (!state.pricebook) return "";
        if (!row.match) {
          return "<span class=\"pb-match\"><span class=\"unknown-label\">UNKNOWN</span>" +
            "<button class=\"small link-btn\" type=\"button\" data-row=\"" + rowIndex + "\">Link</button></span>";
        }
        return "<span class=\"pb-match\"><span><span class=\"pb-name\">" + escapeHtml(row.match.description) + "</span>" +
          "<span class=\"pb-how\">" + escapeHtml(row.matchHow + (row.match.apn ? " · APN " + row.match.apn : "")) + "</span></span>" +
          "<button class=\"small ghost\" type=\"button\" data-row=\"" + rowIndex + "\">Change</button></span>";
      }
      case "money4":
        return value === "" || value === undefined ? "" : Number(value).toFixed(4);
      case "money2":
        return value === "" || value === undefined ? "" : Number(value).toFixed(2);
      case "change":
        return value === "" || value === undefined ? "" : (value > 0 ? "+" : "") + Number(value).toFixed(4);
      case "pct":
        return value === "" || value === undefined ? "" : (column.key === "changePct" && value > 0 ? "+" : "") + Number(value).toFixed(1) + "%";
      default:
        return escapeHtml(value === undefined || value === null ? "" : value);
    }
  }

  function renderPriceChangeIcon(row) {
    const direction = row.priceDirection;
    const label = "Cost " + (direction === "up" ? "increased" : "decreased") + " from price book " + Number(row.pbCost).toFixed(4);
    const path = direction === "up" ? "M4 10l4-4 4 4M8 6v8" : "M4 6l4 4 4-4M8 10V2";
    return "<span class=\"price-change " + direction + "\" title=\"" + escapeHtml(label) + "\" aria-label=\"" + escapeHtml(label) + "\">" +
      "<svg width=\"16\" height=\"16\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\">" +
      "<path d=\"" + path + "\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg></span>";
  }

  function renderUnfulfilledItems() {
    const items = state.unfulfilled || [];
    els.unfulfilledCount.textContent = items.length
      ? items.length + (items.length === 1 ? " item was not supplied." : " items were not supplied.")
      : "No unfulfilled items were found on this invoice.";

    if (!items.length) {
      els.unfulfilledList.innerHTML = "<li class=\"unfulfilled-empty\">All ordered items appear to have been supplied.</li>";
      return;
    }
    els.unfulfilledList.innerHTML = items.map(item =>
      "<li class=\"unfulfilled-item\">" +
      "<strong>" + escapeHtml([item.quantity, item.unit].filter(Boolean).join(" ") || item.item) + "</strong>" +
      "<span>" + escapeHtml(item.description || "Description not available") + (item.item ? " (" + escapeHtml(item.item) + ")" : "") + "</span>" +
      "<span class=\"unfulfilled-reason\"><strong>Reason:</strong> " + escapeHtml(item.reason) + "</span>" +
      "</li>"
    ).join("");
  }

  function isNumericColumn(column) {
    return ["number", "integer", "trueCost", "money4", "money2", "change", "pct"].includes(column.kind);
  }

  // ---------- Excel export ----------

  function downloadWorkbook() {
    if (!state.rows.length) return;
    const exportColumns = TABLE_COLUMNS;
    const headers = exportColumns.map(column => column.label);
    const data = state.rows.map(row => exportColumns.map(column => exportValue(row, column)));
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...data]);
    sheet["!cols"] = exportColumns.map(column => {
      if (column.key === "description" || column.key === "pricebook") return { wch: 34 };
      if (column.key === "page") return { wch: 6 };
      return { wch: Math.max(10, column.label.length + 2) };
    });
    state.rows.forEach((row, r) => {
      exportColumns.forEach((column, c) => {
        const cell = sheet[XLSX.utils.encode_cell({ r: r + 1, c })];
        if (!cell || cell.t !== "n") return;
        if (["trueCost", "money4", "change"].includes(column.kind)) cell.z = "0.0000";
        else if (column.kind === "pct") cell.z = "0.0";
        else if (column.kind !== "integer") cell.z = "0.00";
      });
    });

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Invoice Lines");

    const up = state.rows.filter(row => row.priceDirection === "up").length;
    const down = state.rows.filter(row => row.priceDirection === "down").length;
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ["File", state.fileName],
      ["Customer Number", state.metadata.customerNumber || ""],
      ["Order Number", state.metadata.orderNumber || ""],
      ["Invoice Number", state.metadata.invoiceNumber || ""],
      ["Invoice Date", state.metadata.invoiceDate || ""],
      ["Your Order Number", state.metadata.yourOrderNumber || ""],
      ["Your Reference", state.metadata.yourReference || ""],
      ["Rows", state.rows.length],
      ["Actual Cost", "Cost/Unit * 1.1"],
      ["Price Book", state.pricebook ? state.pricebook.fileName : "(none)"],
      ["Cost Increases", up],
      ["Cost Decreases", down],
      ["Unknown Items", unknownRowIndexes().length],
      ["Unfulfilled Items", state.unfulfilled.length]
    ]), "Summary");

    if (state.unfulfilled.length) {
      const unfulfilledSheet = XLSX.utils.aoa_to_sheet([
        ["Item", "Item Description", "Quantity", "Unit", "Reason", "Page"],
        ...state.unfulfilled.map(item => [item.item, item.description, toNumber(item.quantity), item.unit, item.reason, item.page])
      ]);
      unfulfilledSheet["!cols"] = [{ wch: 10 }, { wch: 34 }, { wch: 10 }, { wch: 8 }, { wch: 34 }, { wch: 6 }];
      XLSX.utils.book_append_sheet(workbook, unfulfilledSheet, "Unfulfilled Items");
    }

    const invoice = state.metadata.invoiceNumber ? "_" + state.metadata.invoiceNumber : "";
    const base = state.fileName.replace(/\.pdf$/i, "").replace(/[^\w.-]+/g, "_") || "invoice";
    XLSX.writeFile(workbook, base + invoice + "_pricebook.xlsx");
  }

  function exportValue(row, column) {
    if (column.key === "pricebook") {
      if (!state.pricebook) return "";
      return row.match ? row.match.description : "UNKNOWN";
    }
    if (["text", "description", "compact"].includes(column.kind)) return row[column.key] || "";
    return toNumber(row[column.key]);
  }

  // ---------- State helpers ----------

  function clearInvoice() {
    state.fileName = "";
    els.fileName.textContent = "No file selected";
    clearRowsOnly();
    setMessage(state.pricebook ? "Choose an invoice PDF." : "Load your price book, then choose an invoice PDF.");
    setBusy("Ready");
  }

  function clearRowsOnly() {
    state.rows = [];
    state.unfulfilled = [];
    state.pages = 0;
    state.metadata = {};
    render();
  }

  function setBusy(label) {
    els.statusPill.textContent = label;
  }

  function setMessage(text, type) {
    els.message.textContent = text;
    els.message.className = "message" + (type ? " " + type : "");
  }

  function readStorage(key, fallback) {
    try {
      const stored = window.localStorage.getItem(key);
      return stored ? JSON.parse(stored) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn("Could not save to browser storage.", error);
    }
  }

  // ---------- Text helpers ----------

  function appendCell(current, value, kind) {
    const cleaned = value.replace(/\s+/g, " ").trim();
    if (!current) return cleaned;
    if (kind === "description") return current + " " + cleaned;
    return current + cleaned;
  }

  function cleanSpaces(value) {
    return String(value === null || value === undefined ? "" : value).replace(/\s+/g, " ").trim();
  }

  function compact(value) {
    return cleanSpaces(value).replace(/\s+/g, "");
  }

  function normaliseFlag(value) {
    const compacted = compact(value);
    if (compacted.includes("$")) return "$";
    if (compacted.includes("*")) return "*";
    return compacted;
  }

  function normaliseNumber(value) {
    let raw = compact(value).replace(/[^0-9.\-]/g, "");
    if (!raw) return "";
    const isNegative = raw.startsWith("-") || raw.endsWith("-");
    raw = raw.replace(/-/g, "");
    const firstDot = raw.indexOf(".");
    if (firstDot !== -1) raw = raw.slice(0, firstDot + 1) + raw.slice(firstDot + 1).replace(/\./g, "");
    return isNegative ? "-" + raw : raw;
  }

  function toNumber(value) {
    if (value === "" || value === null || value === undefined) return "";
    const number = Number(String(value).replace(/[,$\s]/g, ""));
    return Number.isFinite(number) ? number : "";
  }

  function round(value, places) {
    const factor = Math.pow(10, places);
    return Math.round(value * factor) / factor;
  }

  function calculateTrueCost(costUnit) {
    const number = toNumber(costUnit);
    return number === "" ? "" : round(number * 1.1, 4);
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
})();
