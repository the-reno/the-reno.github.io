"use strict";

const palette = ["#176873", "#4e648e", "#795786", "#a24019", "#906406"];
const tabs = Array.from(document.querySelectorAll(".steps [role=tab]"));
let activeStep = "dataset";
let historyView = "timeline";
let rateDetailRevision = 0;
let selectedRateButton;

const series = (label, color, points, extra = {}) => ({ label, color, points, ...extra });
const percentAxis = (value) => value.toFixed(1) + "%";
const bpAxis = (value) => Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(1);
const dateAxis = (value) => chartDate.format(new Date(value));
const quote = (rate) => (rate * 100).toFixed(4) + "%";
const signedBp = (value) => (value > 0 ? "+" : "") + bp(value);
const mixLabel = (weights) => weights.flatMap((weight, index) =>
  weight ? [weight + "% " + defaults.tenors[index]] : []
).join(" / ");

function setLegend(id, lines) {
  $(id).replaceChildren(...lines.map(({ label, color, dots, dashed }) => {
    const item = document.createElement("span");
    const key = document.createElement("i");
    key.className = dots ? "chart-key dot" : "chart-key";
    if (dashed) key.classList.add("dashed");
    key.style.setProperty("--series-color", color);
    item.append(key, label);
    return item;
  }));
}

function drawPlot(canvas, lines, { formatX, formatY, includeZero = false }) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height || !lines.length) return;
  const dpi = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpi);
  canvas.height = Math.round(height * dpi);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpi, dpi);
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = includeZero ? 0 : Infinity;
  let yMax = includeZero ? 0 : -Infinity;
  for (const line of lines) {
    for (const [x, y] of line.points) {
      xMin = Math.min(xMin, x);
      xMax = Math.max(xMax, x);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    }
  }
  if (!Number.isFinite(xMin)) return;
  const padding = (yMax - yMin || Math.max(Math.abs(yMax), 1)) * 0.08;
  yMin -= padding;
  yMax += padding;
  const left = 55;
  const right = width - 14;
  const top = 12;
  const bottom = height - 29;
  const xAt = (x) => left + (right - left) * (x - xMin) / (xMax - xMin || 1);
  const yAt = (y) => bottom - (bottom - top) * (y - yMin) / (yMax - yMin);
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#465b68";
  for (let i = 0; i <= 4; i++) {
    const value = yMin + i * (yMax - yMin) / 4;
    const y = yAt(value);
    ctx.strokeStyle = "#d8ddd9";
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillText(formatY(value), left - 8, y);
  }
  if (includeZero) {
    ctx.strokeStyle = "#839397";
    ctx.beginPath();
    ctx.moveTo(left, yAt(0));
    ctx.lineTo(right, yAt(0));
    ctx.stroke();
  }
  const countX = xMin === xMax ? 0 : width < 520 ? 2 : 4;
  for (let i = 0; i <= countX; i++) {
    const value = xMin + i * (xMax - xMin) / (countX || 1);
    ctx.textAlign = i === 0 ? "left" : i === countX ? "right" : "center";
    ctx.fillText(formatX(value), xAt(value), height - 11);
  }
  for (const { color, points, dots, dashed } of lines) {
    if (dots) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.42;
      for (const [x, y] of points) {
        ctx.beginPath();
        ctx.arc(xAt(x), yAt(y), 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.beginPath();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = color;
    ctx.setLineDash(dashed ? [6, 4] : []);
    points.forEach(([x, y], i) => i ? ctx.lineTo(xAt(x), yAt(y)) : ctx.moveTo(xAt(x), yAt(y)));
    ctx.stroke();
  }
}

function snapshots(id, items) {
  $(id).replaceChildren(...items.map(([label, value]) => {
    const item = document.createElement("div");
    const key = document.createElement("dt");
    const output = document.createElement("dd");
    key.textContent = label;
    output.textContent = value;
    item.append(key, output);
    return item;
  }));
}

function renderRates() {
  $("asof").textContent = "As of " + prettyDate(defaults.anchor_date);
  $("rate-date").textContent = "Latest observation · " + prettyDate(defaults.anchor_date);
  const source = $("rate-source");
  source.textContent = prettyDate(defaults.historical_start) + " – " +
    prettyDate(defaults.anchor_date) + " · " + defaults.source_name;
  if (defaults.source_url) {
    const link = document.createElement("a");
    link.href = defaults.source_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = defaults.source_label;
    source.append(" · ", link);
  } else if (defaults.source_label) {
    source.append(" · " + defaults.source_label);
  }
  const rows = defaults.rate_summary.rows.map(([label, ...values], index) => {
    const entry = row(label, []);
    defaults.tenors.forEach((tenor, column) => {
      const cell = entry.insertCell();
      const value = values[column];
      if (value === null) {
        cell.textContent = "—";
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "rate-detail-trigger";
      button.textContent = quote(value);
      button.dataset.tenor = tenor;
      button.dataset.measure = label;
      button.setAttribute("aria-label", tenor + " " + label.toLowerCase() + " " + quote(value));
      button.setAttribute("aria-controls", "rate-detail-panel");
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => selectRateDetail(button, true));
      cell.append(button);
    });
    entry.classList.toggle("latest-rate", index === 0);
    return entry;
  });
  $("rate-summary").tBodies[0].replaceChildren(...rows);
  $("rate-detail-source").textContent = defaults.source_name;
  $("rate-source-download").href = "/curve.csv?model=" + encodeURIComponent(defaults.model_id);
  selectRateDetail(rows[0].querySelector("button"));
}

function renderRateDetail(detail, measure, tenor) {
  const rolling = Boolean(detail.accruals);
  const table = $("rate-detail-table");
  const labels = rolling ?
    ["Start date", "End date", "Actual days", "Source rate", "Source decimal", "Period return", "Growth factor"] :
    ["Date", "Rate", "Source decimal"];
  const headings = labels.map((label) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    return th;
  });
  table.tHead.rows[0].replaceChildren(...headings);
  const inputs = document.createDocumentFragment();
  if (rolling) {
    for (const [start, end, days, rate, periodReturn, factor] of detail.accruals) {
      inputs.append(row(start, [end, number.format(days), quote(rate), rate, (periodReturn * 100).toFixed(8) + "%", factor]));
    }
  } else {
    for (const [day, rate] of detail.observations) inputs.append(row(day, [quote(rate), rate]));
  }
  table.tBodies[0].replaceChildren(inputs);
  $("rate-detail-inputs").scrollTop = 0;
  $("rate-detail-inputs").scrollLeft = 0;
  table.classList.toggle("rolling-inputs", rolling);

  let metrics = [];
  let method = "";
  const formula = $("rate-detail-formula");
  formula.hidden = !rolling;
  if (rolling) {
    metrics = [
      ["Start date", prettyDate(detail.start)],
      ["End date", prettyDate(detail.end)],
      ["Calendar days", number.format(detail.days)],
      ["Annualized return", quote(detail.value)]
    ];
    method = "Period return equals the source decimal × actual days ÷ " + detail.accrual_basis +
      ". The growth factors compound over the calculation period.";
    if (tenor === "ON") method += " Each ON quote applies until the next observation.";
    formula.textContent = detail.growth_factor + " ^ (" + detail.annual_basis + " ÷ " + number.format(detail.days) +
      ") − 1 = " + quote(detail.value);
  } else if (measure === "Average") {
    const observations = detail.observations;
    metrics = [
      ["Start date", prettyDate(observations[0][0])],
      ["End date", prettyDate(observations.at(-1)[0])],
      ["Observations", number.format(observations.length)],
      ["Average rate", quote(detail.value)]
    ];
    method = "Arithmetic mean of the observations below.";
  } else if (detail.observations.length > 1) {
    method = "This rate appears on " + number.format(detail.observations.length) + " observation dates.";
  }
  snapshots("rate-detail-metrics", metrics);
  $("rate-detail-metrics").hidden = !metrics.length;
  $("rate-detail-method").textContent = method;
  $("rate-detail-method").hidden = !method;
  $("rate-detail-results").hidden = false;
}

async function selectRateDetail(button, reveal = false) {
  const request = ++rateDetailRevision;
  const model = defaults.model_id;
  const { measure, tenor } = button.dataset;
  selectedRateButton?.setAttribute("aria-pressed", "false");
  selectedRateButton = button;
  button.setAttribute("aria-pressed", "true");
  const title = $("rate-detail-title");
  title.textContent = tenor + " · " + measure;
  $("rate-detail-results").hidden = true;
  const status = $("rate-detail-status");
  status.hidden = false;
  status.classList.remove("error");
  status.textContent = "Loading rate details…";
  if (reveal) {
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
  }
  try {
    const params = new URLSearchParams({ model, measure, tenor });
    const detail = await json("/rate-detail?" + params);
    if (request !== rateDetailRevision || defaults?.model_id !== model) return;
    renderRateDetail(detail, measure, tenor);
    status.hidden = true;
  } catch (error) {
    if (request !== rateDetailRevision || defaults?.model_id !== model) return;
    status.textContent = error.message;
    status.classList.add("error");
  }
}

function selectDecision() {
  const entry = defaults.windows[$("decision-date").selectedIndex];
  if (!entry) return;
  const values = [
    ["Starting ON quote", quote(entry.start_on_rate)],
    ["Starting 6M quote", quote(entry.start_six_month_rate)],
    ["6M − ON quoted spread", signedBp(entry.spread_bp)],
    ["Unadjusted maturity", prettyDate(entry.unadjusted_maturity)],
    ["Adjusted maturity", prettyDate(entry.maturity)],
    ["Actual accrual days", entry.days],
    ["Compounded ON holding return", quote(entry.on_return)],
    ["Locked 6M holding return", quote(entry.six_month_return)],
    ["6M − ON realized excess", signedBp(entry.excess_bp)]
  ];
  $("decision-table").tBodies[0].replaceChildren(...values.map(([name, value]) => row(name, [value])));
}

function renderHistory() {
  const { history, windows } = defaults;
  $("history-empty").hidden = Boolean(history.count);
  $("history-results").hidden = !history.count;
  $("decision-details").hidden = !history.count;
  $("history-download").hidden = !history.count;
  if (!history.count) return;
  snapshots("history-metrics", [
    ["Completed decisions", number.format(history.count)],
    ["6M win rate", percent(history.win_rate)],
    ["Average 6M excess", signedBp(history.average_excess_bp)]
  ]);
  const options = document.createDocumentFragment();
  windows.forEach(({ start }, index) => options.append(new Option(prettyDate(start), index)));
  $("decision-date").replaceChildren(options);
  selectDecision();
}

function renderCycle() {
  const summary = defaults.mirror_summary;
  const labels = ["6M excess vs. ON", "Rates up", "Rates down"];
  const heading = document.createElement("tr");
  for (const label of labels) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    heading.append(th);
  }
  $("mirror-table").tHead.replaceChildren(heading);
  const rows = [];
  if (defaults.archive) rows.push(row("Article values · archived", defaults.archive.reported_cycle.map((item) => signedBp(item[1]))));
  if (summary.first && defaults.archive) rows.push(row("July workbook · first decision", summary.first.map(signedBp)));
  if (summary.mean) rows.push(row("Average across " + number.format(defaults.history.count) + " decisions", summary.mean.map(signedBp), true));
  $("mirror-table").tBodies[0].replaceChildren(...rows);
  $("cycle-note").textContent = defaults.archive ?
    "The article workbook supplies two chart values. The calculated rows show the audit workbook’s first decision and the average over all eligible starts." :
    "Excess is locked 6M interest minus compounded overnight interest, measured in holding-period basis points.";
  if (!rows.length) $("cycle-note").textContent = "A complete six-month window is needed to calculate excess.";
}

function renderScenarios() {
  const july = defaults.profile === "july";
  $("scenario-method").textContent = july ?
    "Interpolate the supplied six-month rate nodes into 30-day months. Roll each strategy from month 0 through month 36." :
    "Start with the selected curve. Each of five paths has 916 daily starts with a full 180-day holding window.";
  const metrics = [
    [july ? "Calculated July mix" : "Reference mix", mixLabel(defaults.reference.weights)],
    [july ? "Calculated worst regret" : "Reference worst regret", bp(defaults.reference.worst_regret_bp)],
    july ? ["Article worst regret · archived", bp(defaults.archive.ladder_worst_bp)] :
      ["Minimum possible in the grid", bp(defaults.minimax.worst_regret_bp)]
  ];
  snapshots("scenario-metrics", metrics);
  $("archived-scenarios").hidden = !july;
  $("archive-table").tBodies[0].replaceChildren(...(defaults.archive?.reported_regret ?? []).map(
    ([label, ladder, on, term]) => row(label, [bp(on), bp(ladder), bp(term)])
  ));
  $("scenario-table").tBodies[0].replaceChildren(...defaults.scenario_results.map((result) => {
    const cells = [result.overnight, result.ladder, result.term].map((item) => bp(item.mean_regret_bp));
    return row(result.name, cells);
  }));
  const grid = number.format(defaults.candidate_count) + " feasible mixes";
  $("scenario-note").textContent = july ?
    "Annualized regret is the gap to the path’s best pure tenor. The July grid tested " + grid +
      " in 5% increments. The article’s regret bars are archived values supplied with the chart." :
    "The table shows mean annualized regret by path. Worst regret uses every start in each path. " +
      "The 10% grid tested " + grid + ". The minimum-regret mix is " + mixLabel(defaults.minimax.weights) + ".";
}

function drawActiveChart() {
  if (!defaults) return;
  if (activeStep === "rates") {
    const lines = defaults.tenors.map((name, i) =>
      series(name, palette[i], defaults.rates.map((r) => [Date.parse(r[0]), 100 * r[i + 1]]))
    );
    drawPlot($("history-rates-chart"), lines, { formatX: dateAxis, formatY: percentAxis });
    setLegend("rate-legend", lines);
    drawBankFundingChart();
  } else if (activeStep === "history" && defaults.history.count) {
    const timeline = historyView === "timeline";
    const { windows, history } = defaults;
    let lines;
    if (timeline) {
      lines = [
        series("Starting 6M − ON spread", palette[0], windows.map((w) => [Date.parse(w.start), w.spread_bp])),
        series("Realized 6M excess", palette[3], windows.map((w) => [Date.parse(w.start), w.excess_bp]))
      ];
    } else {
      const points = windows.map((w) => [w.spread_bp, w.excess_bp]);
      lines = [series("Each decision", palette[0], points, { dots: true })];
      if (history.trend) {
        const limits = points.reduce(([low, high], [x]) => [Math.min(low, x), Math.max(high, x)], [Infinity, -Infinity]);
        const { slope, intercept } = history.trend;
        lines.push(series("Fitted line", palette[3], limits.map((x) => [x, intercept + slope * x])));
      }
    }
    $("history-chart-title").textContent = timeline ? "Spread and outcome by decision date (bp)" :
      "Starting spread (x) vs. realized holding-period excess (y), both in bp";
    $("history-method").textContent = timeline ?
      "The spread compares annual quotes. The outcome measures interest earned over the actual holding period." :
      (history.trend ? "The starting spread explains " + percent(history.trend.r_squared) +
      " of the variation in realized excess in this sample." : "The fitted line needs variation in both series.");
    drawPlot($("history-check-chart"), lines, { formatX: timeline ? dateAxis : bpAxis, formatY: bpAxis, includeZero: true });
    setLegend("history-legend", lines);
  } else if (activeStep === "cycle") {
    const names = ["ON up", "6M up", "ON down", "6M down"];
    const lines = names.map((name, i) => series(name, palette[i < 2 ? 0 : 3],
      defaults.mirror_rates.map((rates, j) => [Date.parse(defaults.rates[j][0]), 100 * rates[i]]),
      { dashed: i % 2 === 1 }));
    drawPlot($("mirror-chart"), lines, { formatX: dateAxis, formatY: percentAxis });
    setLegend("cycle-legend", lines);
  } else if (activeStep === "scenarios") {
    const lines = defaults.scenario_results.map((item, i) =>
      series(item.name, palette[i], item.path.map(([day, rate]) => [day, rate * 100]))
    );
    drawPlot($("paths-chart"), lines, {
      formatX: (day) => "Month " + Math.round(day * 36 / defaults.horizon_days),
      formatY: percentAxis
    });
    setLegend("scenario-legend", lines);
    const july = defaults.profile === "july";
    const mixPoints = defaults.mix_grid.map(([worst, mean, annualReturn]) => [worst, july ? mean : annualReturn * 100]);
    const picked = (mix) => [mix.worst_regret_bp, july ? mix.mean_regret_bp : mix.average_annual_return * 100];
    const mixes = [
      series("Feasible mixes", palette[0], mixPoints, { dots: true }),
      series(july ? "Selected July mix" : "Minimum regret", palette[3], [picked(defaults.minimax)], { dots: true })
    ];
    if (!july) mixes.push(series("Reference mix", palette[2], [picked(defaults.reference)], { dots: true }));
    $("frontier-label").textContent = july ?
      "Worst-case regret (x) vs. mean regret (y), both in annualized bp." :
      "Worst-case regret in annualized bp (x) vs. average annualized return (y).";
    drawPlot($("frontier-chart"), mixes, { formatX: bpAxis, formatY: july ? bpAxis : percentAxis });
    setLegend("frontier-legend", mixes);
  } else if (activeStep === "allocation") {
    drawRateChart();
  }
}

function selectStep(step) {
  if (!defaults && step !== "dataset") return;
  activeStep = step;
  for (const tab of tabs) {
    const selected = tab.dataset.step === step;
    tab.disabled = !defaults && tab.dataset.step !== "dataset";
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(tab.getAttribute("aria-controls")).hidden = !selected;
  }
  drawActiveChart();
}

function setHistoryView(view) {
  historyView = view;
  $("timeline-view").setAttribute("aria-pressed", String(view === "timeline"));
  $("scatter-view").setAttribute("aria-pressed", String(view === "scatter"));
  drawActiveChart();
}

function invalidateDatasetModel() {
  if (!defaults) return;
  clearTimeout(pending);
  revision++;
  latest = null;
  defaults = null;
  $("asof").textContent = "";
  selectStep("dataset");
}

function applyDatasetModel(data) {
  setupCalculator(data);
  $("history-download").href = "/history.csv?model=" + encodeURIComponent(data.model_id);
  renderRates();
  renderHistory();
  renderCycle();
  renderScenarios();
  selectStep("rates");
  $("tab-rates").focus({ preventScroll: true });
}

for (const tab of tabs) {
  tab.addEventListener("click", () => selectStep(tab.dataset.step));
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const available = tabs.filter((item) => !item.disabled);
    const index = available.indexOf(tab);
    const offset = event.key === "ArrowLeft" ? -1 : 1;
    const next = available[(index + offset + available.length) % available.length];
    selectStep(next.dataset.step);
    next.focus();
  });
}
$("timeline-view").addEventListener("click", () => setHistoryView("timeline"));
$("scatter-view").addEventListener("click", () => setHistoryView("scatter"));
$("decision-date").addEventListener("change", selectDecision);
window.addEventListener("resize", drawActiveChart);
openRateDataset();

const fundingTenors = new Map([["ON", 0], ["1M", 1], ["3M", 3], ["6M", 6], ["12M", 12]]);
let bankFundingCurves = [];

function calculateBankFunding(input) {
  const rows = input.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (rows[0]?.split("\t")[0].trim().toLowerCase() === "bank") rows.shift();
  if (!rows.length) throw new Error("Paste at least one bank and tenor.");
  const banks = new Map();
  let snapshot;
  rows.forEach((line, index) => {
    const cells = line.split("\t").map((value) => value.trim());
    const [bank, date, tenorText, dayText] = cells;
    const tenor = tenorText?.toUpperCase();
    const days = Number(dayText);
    const fail = (message) => { throw new Error("Data row " + (index + 1) + ". " + message); };
    if (cells.length < 4 || cells.length > 9 || !bank) fail("Check the spreadsheet columns and bank name.");
    const parsed = new Date(date + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) ||
        parsed.toISOString().slice(0, 10) !== date) fail("Enter a valid snapshot date.");
    snapshot ??= date;
    if (snapshot !== date) fail("Use one snapshot date for all rows.");
    if (!fundingTenors.has(tenor) || !Number.isInteger(days) || days < 1 || days > 370) {
      fail("Enter a supported tenor and the actual number of days.");
    }
    function readNumber(column, label, isRate = false) {
      const value = cells[column];
      if (!value) return null;
      const numeric = isRate ? value.replace(/%$/, "").trim() : value;
      const number = Number(numeric);
      if (!numeric || !Number.isFinite(number)) fail("Enter a numeric " + label + ".");
      return number;
    }
    const usd = readNumber(4, "USD funding rate", true);
    const eur = readNumber(5, "EUR funding rate", true);
    const spot = readNumber(6, "EUR/USD spot rate");
    const forward = readNumber(7, "EUR/USD outright forward rate");
    const adjustment = readNumber(8, "deposit adjustment");
    const fraction = days / 360;
    let swapped = null;
    if ([eur, spot, forward].some((value) => value !== null)) {
      if (eur === null || !(spot > 0) || !(forward > 0) || 1 + eur / 100 * fraction <= 0) {
        fail("Enter the EUR funding rate, positive spot and positive outright forward together.");
      }
      swapped = ((1 + eur / 100 * fraction) * (forward / spot) - 1) / fraction * 100;
      if (!Number.isFinite(swapped)) fail("The swapped rate is out of range.");
    }
    if (usd === null && swapped === null) fail("Enter at least one complete funding route.");
    if (usd !== null && 1 + usd / 100 * fraction <= 0) fail("The USD funding rate is out of range.");
    const useUsd = usd !== null && (swapped === null || usd <= swapped);
    const cost = useUsd ? usd : swapped;
    const deposit = adjustment === null ? null : cost + adjustment / 100;
    if (!banks.has(bank)) banks.set(bank, new Map());
    if (banks.size > palette.length) fail("Compare up to five banks at a time.");
    const points = banks.get(bank);
    if (points.has(tenor)) fail("Each bank and tenor can appear only once.");
    points.set(tenor, { tenor, days, usd, eur, swapped, cost, deposit, adjustment, useUsd });
  });
  const curves = Array.from(banks, ([bank, points]) => ({
    bank, points: [...points.values()].sort((a, b) => fundingTenors.get(a.tenor) - fundingTenors.get(b.tenor))
  }));
  return { snapshot, curves };
}

function drawBankFundingChart() {
  const metric = $("bank-funding-metric").value;
  const lines = bankFundingCurves.flatMap(({ bank, points }, index) => {
    const available = points.filter((point) => point[metric] !== null);
    if (!available.length) return [];
    return [series(bank, palette[index],
      available.map((point) => [fundingTenors.get(point.tenor), point[metric]]),
      { dots: available.length === 1 })];
  });
  drawPlot($("bank-funding-chart"), lines, {
    formatX: (months) => months === 0 ? "ON" : Number(months.toFixed(2)) + "M",
    formatY: (rate) => rate.toFixed(2) + "%"
  });
  setLegend("bank-funding-legend", lines);
}

const bankFundingInput = $("bank-funding-input");
const bnpFundingSources = $("bnp-funding-sources");
$("load-bnp-funding").addEventListener("click", () => {
  const bnpCdMaturities = [
    { tenor: "1M", days: 30, low: [9, 3.94], high: [52, 3.99], eur: [] },
    { tenor: "3M", days: 92, low: [61, 4.00], high: [159, 4.26], eur: [] },
    { tenor: "6M", days: 181, low: [159, 4.26], high: [193, 4.25], eur: [4.38, 1.119776, 1.1282] }
  ];
  bankFundingInput.value = bnpCdMaturities.map(({ tenor, days, low: [lo, lower], high: [hi, upper], eur }) => {
    const usd = lower + (upper - lower) * (days - lo) / (hi - lo);
    return ["BNP Paribas", "2026-10-31", tenor, days, usd.toFixed(6), ...eur].join("\t");
  }).join("\n");
  bnpFundingSources.hidden = false;
  $("bank-funding-form").requestSubmit();
});
bankFundingInput.addEventListener("input", () => {
  bnpFundingSources.hidden = true;
});

$("bank-funding-metric").addEventListener("change", drawBankFundingChart);

$("bank-funding-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const results = $("bank-funding-results");
  const status = $("bank-funding-status");
  try {
    const { snapshot, curves } = calculateBankFunding($("bank-funding-input").value);
    bankFundingCurves = curves;
    const metric = $("bank-funding-metric");
    const hasDeposits = curves.some(({ points }) => points.some(({ deposit }) => deposit !== null));
    metric.options[1].disabled = !hasDeposits;
    if (!hasDeposits) metric.value = "cost";
    const format = (value) => value === null ? "—" : value.toFixed(4) + "%";
    document.querySelector("#bank-funding-table tbody").replaceChildren(...curves.flatMap(({ bank, points }) =>
      points.map((node) => row(bank, [node.tenor, node.days, format(node.usd), format(node.eur),
        format(node.swapped), format(node.cost), node.useUsd ? "Direct USD" : "EUR via FX swap",
        node.adjustment === null ? "—" : signedBp(node.adjustment), format(node.deposit)]))
    ));
    status.textContent = "Market snapshot · " + prettyDate(snapshot);
    results.hidden = false;
    drawBankFundingChart();
  } catch (error) {
    bankFundingCurves = [];
    results.hidden = true;
    status.textContent = error.message;
  }
});
