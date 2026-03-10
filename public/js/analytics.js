// ===== ANALYTICS =====

async function initAnalytics() {
  analyticsCampaigns = campaigns.map(c => ({
    id: c.id, name: c.name || "(unnamed)", status: c.status,
    created: c.timestamp_created || "",
    checked: c.status === 1 || c.status === 0 || c.status === -1
  }));
  sortPickerCampaigns();
  renderCampaignPicker();
  renderAnalyticsPresets();
  const now = new Date();
  const ago = new Date(now);
  ago.setDate(ago.getDate() - 30);
  document.getElementById("a-end").value = now.toISOString().split("T")[0];
  document.getElementById("a-start").value = ago.toISOString().split("T")[0];
  analyticsLoaded = true;
  loadAnalytics();
}

function sortPickerCampaigns() {
  if (pickerSort === "name") {
    analyticsCampaigns.sort((a, b) => a.name.localeCompare(b.name));
  } else if (pickerSort === "date") {
    analyticsCampaigns.sort((a, b) => new Date(b.created) - new Date(a.created));
  } else {
    analyticsCampaigns.sort((a, b) => {
      const order = { 1: 0, 0: 1, "-1": 1, 3: 2, 2: 2, "-2": 3 };
      return (order[a.status] ?? 9) - (order[b.status] ?? 9);
    });
  }
}

function setPickerSort(sort) {
  pickerSort = sort;
  sortPickerCampaigns();
  renderCampaignPicker();
}

function renderCampaignPicker() {
  renderMsPicker("a", analyticsCampaigns);
}

// Analytics presets
function renderAnalyticsPresets() {
  const bar = document.getElementById("a-preset-bar");
  bar.innerHTML = `<span style="font-size:11px;color:#667085;margin-right:2px;">Presets:</span>` +
    analyticsPresets.map((p, i) =>
      `<span class="a-preset-chip" onclick="loadAnalyticsPreset(${i})">${p.name}<span class="remove-preset" onclick="event.stopPropagation();removeAnalyticsPreset(${i})">&times;</span></span>`
    ).join("") +
    `<span class="a-preset-chip" onclick="saveAnalyticsPreset()">+ Save current</span>`;
}

function saveAnalyticsPreset() {
  const name = prompt("Preset name:");
  if (!name) return;
  const selectedIds = analyticsCampaigns.filter(c => c.checked).map(c => c.id);
  analyticsPresets.push({ name, ids: selectedIds });
  localStorage.setItem("instantly_a_presets", JSON.stringify(analyticsPresets));
  renderAnalyticsPresets();
  showMsg(`Preset "${name}" saved`);
}

function loadAnalyticsPreset(idx) {
  const p = analyticsPresets[idx];
  if (!p) return;
  const idSet = new Set(p.ids);
  analyticsCampaigns.forEach(c => c.checked = idSet.has(c.id));
  renderCampaignPicker();
  // Highlight active preset
  document.querySelectorAll(".a-preset-chip").forEach((el, i) => el.classList.toggle("active", i === idx));
  loadAnalytics();
}

function removeAnalyticsPreset(idx) {
  analyticsPresets.splice(idx, 1);
  localStorage.setItem("instantly_a_presets", JSON.stringify(analyticsPresets));
  renderAnalyticsPresets();
}

function toggleAnalyticsCampaign(idx) {
  analyticsCampaigns[idx].checked = !analyticsCampaigns[idx].checked;
  renderCampaignPicker();
  scheduleAnalyticsReload();
}

function toggleAllAnalyticsCampaigns(val) {
  analyticsCampaigns.forEach(c => c.checked = val);
  renderCampaignPicker();
  scheduleAnalyticsReload();
}

function scheduleAnalyticsReload() {
  clearTimeout(analyticsDebounce);
  analyticsDebounce = setTimeout(() => loadAnalytics(), 400);
}

async function loadAnalytics() {
  const selected = analyticsCampaigns.filter(c => c.checked);
  if (!selected.length) {
    // Clear everything
    document.getElementById("a-metrics").innerHTML = `<div class="loading">Select at least one campaign</div>`;
    document.getElementById("a-chart-panel").style.display = "none";
    document.getElementById("a-perf-panel").style.display = "none";
    document.getElementById("a-perf-drilldown").style.display = "none";
    document.getElementById("a-comparison-panel").style.display = "none";
    document.getElementById("a-steps-panel").style.display = "none";
    return;
  }

  const loading = document.getElementById("a-loading");
  loading.style.display = "block";

  const startDate = document.getElementById("a-start").value;
  const endDate = document.getElementById("a-end").value;

  try {
    const dateParams = (startDate ? `&start_date=${startDate}` : "") + (endDate ? `&end_date=${endDate}` : "");
    const isAll = selected.length === analyticsCampaigns.length;

    // Always fetch per-campaign overviews (used for both aggregate + comparison)
    const perCampaign = await Promise.all(selected.map(c =>
      fetch(`/api/analytics/overview?id=${c.id}`).then(r => r.json()).then(d => ({ ...d, _id: c.id, _name: c.name }))
    ));

    // Aggregate overview from per-campaign data
    const aggregateOverview = aggregateOverviews(perCampaign);

    // Daily: fetch per-campaign and merge by date
    let dailyData;
    if (isAll) {
      dailyData = await fetch(`/api/analytics/daily?${dateParams}`).then(r => r.json());
    } else {
      const allDailies = await Promise.all(selected.map(c =>
        fetch(`/api/analytics/daily?id=${c.id}${dateParams}`).then(r => r.json())
      ));
      dailyData = mergeDailyData(allDailies);
    }

    // Steps: fetch per-campaign and merge
    let stepsData;
    if (selected.length === 1) {
      stepsData = await fetch(`/api/analytics/steps?id=${selected[0].id}`).then(r => r.json());
    } else if (isAll) {
      stepsData = await fetch(`/api/analytics/steps`).then(r => r.json());
    } else {
      const allSteps = await Promise.all(selected.map(c =>
        fetch(`/api/analytics/steps?id=${c.id}`).then(r => r.json())
      ));
      stepsData = mergeStepsData(allSteps);
    }

    analyticsData = { overview: aggregateOverview, daily: dailyData, steps: stepsData, perCampaign };

    renderMetrics();
    renderDailyChart();
    renderPerfChart();
    renderComparison();
    renderSteps();
  } catch (err) {
    showMsg(`Analytics error: ${err.message}`, "error");
  } finally {
    loading.style.display = "none";
  }
}

function mergeDailyData(allDailies) {
  const byDate = {};
  const keys = ["sent", "contacted", "new_leads_contacted", "opened", "unique_opened",
    "replies", "unique_replies", "replies_automatic", "unique_replies_automatic",
    "clicks", "unique_clicks", "opportunities", "unique_opportunities"];
  for (const daily of allDailies) {
    if (!Array.isArray(daily)) continue;
    for (const d of daily) {
      if (!byDate[d.date]) {
        byDate[d.date] = { date: d.date };
        keys.forEach(k => byDate[d.date][k] = 0);
      }
      keys.forEach(k => byDate[d.date][k] += (d[k] || 0));
    }
  }
  return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
}

function mergeStepsData(allSteps) {
  const byKey = {};
  const keys = ["sent", "opened", "unique_opened", "replies", "unique_replies",
    "replies_automatic", "unique_replies_automatic", "clicks", "unique_clicks"];
  for (const steps of allSteps) {
    if (!Array.isArray(steps)) continue;
    for (const s of steps) {
      const k = `${s.step}_${s.variant}`;
      if (!byKey[k]) {
        byKey[k] = { step: s.step, variant: s.variant };
        keys.forEach(key => byKey[k][key] = 0);
      }
      keys.forEach(key => byKey[k][key] += (s[key] || 0));
    }
  }
  return Object.values(byKey);
}

function renderMetrics() {
  const o = analyticsData.overview;
  if (!o) return;

  const sent = o.emails_sent_count || 0;
  const openRate = sent ? (o.open_count_unique / sent) * 100 : 0;
  const clickRate = sent ? (o.link_click_count_unique / sent) * 100 : 0;
  const replyRate = sent ? (o.reply_count_unique / sent) * 100 : 0;
  const bounceRate = sent ? (o.bounced_count / sent) * 100 : 0;
  const unsubRate = sent ? (o.unsubscribed_count / sent) * 100 : 0;

  const metrics = [
    { label: "Emails Sent", value: sent.toLocaleString(), sub: `${(o.contacted_count || 0).toLocaleString()} contacted`, color: "#7F56D9" },
    { label: "Open Rate", value: `${openRate.toFixed(1)}%`, sub: `${(o.open_count_unique || 0).toLocaleString()} unique opens`, color: openRate >= 40 ? "#12B76A" : openRate >= 20 ? "#F79009" : "#F04438", rateClass: rateClass(openRate, 40, 20) },
    { label: "Click Rate", value: `${clickRate.toFixed(1)}%`, sub: `${(o.link_click_count_unique || 0).toLocaleString()} unique clicks`, color: clickRate >= 3 ? "#12B76A" : clickRate >= 1 ? "#F79009" : "#F04438", rateClass: rateClass(clickRate, 3, 1) },
    { label: "Reply Rate", value: `${replyRate.toFixed(2)}%`, sub: `${(o.reply_count_unique || 0).toLocaleString()} unique replies`, color: replyRate >= 2 ? "#12B76A" : replyRate >= 0.5 ? "#F79009" : "#F04438", rateClass: rateClass(replyRate, 2, 0.5) },
    { label: "Bounce Rate", value: `${bounceRate.toFixed(1)}%`, sub: `${(o.bounced_count || 0).toLocaleString()} bounced`, color: bounceRate <= 2 ? "#12B76A" : bounceRate <= 5 ? "#F79009" : "#F04438", rateClass: bounceRate <= 2 ? "rate-good" : bounceRate <= 5 ? "rate-warn" : "rate-bad" },
    { label: "Unsubscribe Rate", value: `${unsubRate.toFixed(2)}%`, sub: `${(o.unsubscribed_count || 0).toLocaleString()} unsubscribed`, color: "#667085" },
  ];

  document.getElementById("a-metrics").innerHTML = metrics.map(m => `
    <div class="metric-card">
      <div class="metric-value" style="color:${m.color};">${m.value}</div>
      <div class="metric-label">${m.label}</div>
      <div class="metric-sub">${m.sub}</div>
    </div>
  `).join("");
}

function setChartMetric(m) {
  chartMetric = m;
  renderDailyChart();
}

function renderDailyChart() {
  const daily = analyticsData.daily;
  if (!daily || !daily.length) {
    document.getElementById("a-chart-panel").style.display = "none";
    return;
  }
  document.getElementById("a-chart-panel").style.display = "block";

  // Map metric names to daily data keys
  const keyMap = {
    sent: "sent", opened: "unique_opened", clicks: "unique_clicks",
    replies: "unique_replies", bounced: "bounced"
  };
  // Daily data may not have "bounced" — derive from context
  const dataKey = keyMap[chartMetric] || "sent";

  // Sort by date
  const sorted = [...daily].sort((a, b) => a.date.localeCompare(b.date));
  const values = sorted.map(d => d[dataKey] || 0);
  const maxVal = Math.max(...values, 1);
  const dates = sorted.map(d => d.date);

  const svg = document.getElementById("a-chart");
  const W = Math.max(sorted.length * 40, 500);
  const H = 180;
  const padL = 50, padR = 10, padT = 10, padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.style.minWidth = W + "px";

  const colorMap = { sent: "#7F56D9", opened: "#12B76A", clicks: "#9E77ED", replies: "#0E7090", bounced: "#F04438" };
  const color = colorMap[chartMetric] || "#7F56D9";

  let path = "";
  let bars = "";
  let labels = "";
  let gridLines = "";

  // Y axis grid
  const ySteps = 4;
  for (let i = 0; i <= ySteps; i++) {
    const y = padT + (chartH / ySteps) * i;
    const val = Math.round(maxVal * (1 - i / ySteps));
    gridLines += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EAECF0" stroke-width="1"/>`;
    gridLines += `<text x="${padL - 5}" y="${y + 3}" text-anchor="end" fill="#98A2B3" font-size="9">${val.toLocaleString()}</text>`;
  }

  const barW = Math.max(chartW / sorted.length - 2, 4);
  sorted.forEach((d, i) => {
    const x = padL + (i / sorted.length) * chartW + barW / 2;
    const h = (values[i] / maxVal) * chartH;
    const y = padT + chartH - h;

    bars += `<rect x="${x - barW / 2}" y="${y}" width="${barW}" height="${h}" fill="${color}" opacity="0.3" rx="2"/>`;

    if (i === 0) path += `M${x},${y}`;
    else path += ` L${x},${y}`;

    // X labels (every Nth)
    const step = Math.max(1, Math.floor(sorted.length / 15));
    if (i % step === 0) {
      const label = d.date.slice(5); // MM-DD
      labels += `<text x="${x}" y="${H - 5}" text-anchor="middle" fill="#98A2B3" font-size="9">${label}</text>`;
    }
  });

  svg.innerHTML = `
    ${gridLines}
    ${bars}
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    ${labels}
  `;
}

function renderComparison() {
  const data = analyticsData.perCampaign;
  if (!data || data.length < 1) {
    document.getElementById("a-comparison-panel").style.display = "none";
    return;
  }
  document.getElementById("a-comparison-panel").style.display = "block";

  const cols = [
    { key: "name", label: "Campaign" },
    { key: "sent", label: "Sent" },
    { key: "contacted", label: "Contacted" },
    { key: "openRate", label: "Open %" },
    { key: "clickRate", label: "Click %" },
    { key: "replyRate", label: "Reply %" },
    { key: "bounceRate", label: "Bounce %" },
  ];

  // Prepare rows
  let rows = data.map(d => {
    const sent = d.emails_sent_count || 0;
    return {
      name: d._name,
      sent,
      contacted: d.contacted_count || 0,
      openRate: sent ? (d.open_count_unique / sent) * 100 : 0,
      clickRate: sent ? (d.link_click_count_unique / sent) * 100 : 0,
      replyRate: sent ? (d.reply_count_unique / sent) * 100 : 0,
      bounceRate: sent ? (d.bounced_count / sent) * 100 : 0,
    };
  });

  // Sort
  rows.sort((a, b) => {
    const av = a[compSortCol], bv = b[compSortCol];
    if (typeof av === "string") return compSortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    return compSortDir === "asc" ? av - bv : bv - av;
  });

  // Find max for bar rendering
  const maxSent = Math.max(...rows.map(r => r.sent), 1);

  document.getElementById("a-comp-thead").innerHTML = `<tr>${cols.map(c => {
    let cls = "";
    if (c.key === compSortCol) cls = compSortDir === "asc" ? "sorted-asc" : "sorted-desc";
    return `<th class="${cls}" onclick="sortComparison('${c.key}')">${c.label}</th>`;
  }).join("")}</tr>`;

  document.getElementById("a-comp-tbody").innerHTML = rows.map(r => {
    const barW = (r.sent / maxSent) * 100;
    return `<tr>
      <td style="font-weight:600;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${r.name}</td>
      <td class="bar-cell"><div class="bar" style="width:${barW}%;background:#7F56D9;"></div>${r.sent.toLocaleString()}</td>
      <td>${r.contacted.toLocaleString()}</td>
      <td class="${rateClass(r.openRate, 40, 20)}">${r.openRate.toFixed(1)}%</td>
      <td class="${rateClass(r.clickRate, 3, 1)}">${r.clickRate.toFixed(1)}%</td>
      <td class="${rateClass(r.replyRate, 2, 0.5)}">${r.replyRate.toFixed(2)}%</td>
      <td class="${r.bounceRate <= 2 ? "rate-good" : r.bounceRate <= 5 ? "rate-warn" : "rate-bad"}">${r.bounceRate.toFixed(1)}%</td>
    </tr>`;
  }).join("");
}

function sortComparison(col) {
  if (compSortCol === col) compSortDir = compSortDir === "asc" ? "desc" : "asc";
  else { compSortCol = col; compSortDir = "desc"; }
  renderComparison();
}

function renderSteps() {
  const steps = analyticsData.steps;
  if (!steps || !steps.length) {
    document.getElementById("a-steps-panel").style.display = "none";
    return;
  }
  document.getElementById("a-steps-panel").style.display = "block";

  // Filter out null/empty steps, sort by step then variant
  const valid = steps.filter(s => s.step !== null && s.sent > 0)
    .sort((a, b) => {
      const sd = parseInt(a.step) - parseInt(b.step);
      return sd !== 0 ? sd : parseInt(a.variant || 0) - parseInt(b.variant || 0);
    });

  document.getElementById("a-steps-tbody").innerHTML = valid.map(s => {
    const sent = s.sent || 0;
    const openPct = sent ? ((s.unique_opened / sent) * 100).toFixed(1) : "0.0";
    const clickPct = sent ? ((s.unique_clicks / sent) * 100).toFixed(1) : "0.0";
    const replyPct = sent ? ((s.unique_replies / sent) * 100).toFixed(2) : "0.00";
    return `<tr>
      <td style="font-weight:600;">Step ${parseInt(s.step) + 1}</td>
      <td>Var ${String.fromCharCode(65 + parseInt(s.variant || 0))}</td>
      <td>${sent.toLocaleString()}</td>
      <td>${(s.unique_opened || 0).toLocaleString()}</td>
      <td class="${rateClass(parseFloat(openPct), 40, 20)}">${openPct}%</td>
      <td>${(s.unique_clicks || 0).toLocaleString()}</td>
      <td class="${rateClass(parseFloat(clickPct), 3, 1)}">${clickPct}%</td>
      <td>${(s.unique_replies || 0).toLocaleString()}</td>
      <td class="${rateClass(parseFloat(replyPct), 2, 0.5)}">${replyPct}%</td>
    </tr>`;
  }).join("");
}

// ===== PERFORMANCE CHART =====

function buildPerfRows(data) {
  return data.map(d => {
    const sent = d.emails_sent_count || 0;
    return {
      name: d._name,
      shortName: d._name.length > 25 ? d._name.slice(0, 23) + "..." : d._name,
      sent,
      openRate: sent ? (d.open_count_unique / sent) * 100 : 0,
      clickRate: sent ? (d.link_click_count_unique / sent) * 100 : 0,
      replyRate: sent ? (d.reply_count_unique / sent) * 100 : 0,
      bounceRate: sent ? (d.bounced_count / sent) * 100 : 0,
      unsubRate: sent ? (d.unsubscribed_count / sent) * 100 : 0,
      openCountUnique: d.open_count_unique || 0,
      clickCountUnique: d.link_click_count_unique || 0,
      replyCountUnique: d.reply_count_unique || 0,
      bouncedCount: d.bounced_count || 0,
      opportunities: d.total_opportunities || 0,
      interested: d.total_interested || 0,
    };
  });
}

function renderPerfChart() {
  const data = analyticsData.perCampaign;
  if (!data || data.length < 2) {
    document.getElementById("a-perf-panel").style.display = "none";
    document.getElementById("a-perf-drilldown").style.display = "none";
    return;
  }
  document.getElementById("a-perf-panel").style.display = "block";
  document.getElementById("a-perf-drilldown").style.display = "block";

  const rows = buildPerfRows(data);

  // Grouped bar chart: each campaign gets a cluster of bars (one per metric)
  const campCount = rows.length;
  const metricCount = PERF_METRICS.length;
  const groupW = 80;
  const barW = Math.max(Math.floor((groupW - 8) / metricCount), 6);
  const groupGap = 20;
  const padL = 50, padR = 20, padT = 20, padB = 60;
  const W = Math.max(padL + campCount * (groupW + groupGap) + padR, 500);
  const chartH = 180;
  const H = chartH + padT + padB;

  // Normalize: find max across all rate metrics
  const maxRate = Math.max(
    ...rows.map(r => Math.max(r.openRate, r.clickRate, r.replyRate, r.bounceRate)),
    1
  );

  const svg = document.getElementById("a-perf-chart");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.style.minWidth = W + "px";
  svg.setAttribute("height", H);

  let content = "";

  // Y axis grid
  const ySteps = 4;
  for (let i = 0; i <= ySteps; i++) {
    const y = padT + (chartH / ySteps) * i;
    const val = (maxRate * (1 - i / ySteps)).toFixed(0);
    content += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EAECF0" stroke-width="1"/>`;
    content += `<text x="${padL - 5}" y="${y + 3}" text-anchor="end" fill="#98A2B3" font-size="9">${val}%</text>`;
  }

  rows.forEach((r, ci) => {
    const groupX = padL + ci * (groupW + groupGap) + groupGap / 2;

    PERF_METRICS.forEach((m, mi) => {
      const val = r[m.key];
      const barH = (val / maxRate) * chartH;
      const x = groupX + mi * (barW + 1);
      const y = padT + chartH - barH;
      content += `<rect x="${x}" y="${y}" width="${barW}" height="${barH}" fill="${m.color}" opacity="0.8" rx="2">
        <title>${r.shortName}: ${m.label} ${m.fmt(val)}</title>
      </rect>`;
    });

    // Campaign name label (rotated)
    const labelX = groupX + (metricCount * (barW + 1)) / 2;
    content += `<text x="${labelX}" y="${padT + chartH + 12}" text-anchor="middle" fill="#667085" font-size="9" font-weight="500">
      ${r.shortName.length > 15 ? r.shortName.slice(0, 13) + ".." : r.shortName}
    </text>`;
  });

  svg.innerHTML = content;

  // Legend
  document.getElementById("a-perf-legend").innerHTML = PERF_METRICS.map(m =>
    `<span style="display:flex;align-items:center;gap:4px;"><span style="width:10px;height:10px;border-radius:2px;background:${m.color};display:inline-block;"></span>${m.label}</span>`
  ).join("");

  // Render drilldown
  renderPerfDrilldown(rows);
}

function renderPerfDrilldown(rows) {
  // Rank each campaign per metric
  const metricKeys = ["openRate", "clickRate", "replyRate", "bounceRate"];
  const metricLabels = { openRate: "Open Rate", clickRate: "Click Rate", replyRate: "Reply Rate", bounceRate: "Bounce Rate" };
  const metricColors = { openRate: "#12B76A", clickRate: "#7F56D9", replyRate: "#0E7090", bounceRate: "#F04438" };
  const benchmarks = {
    openRate: { good: 40, warn: 20, unit: "%", higher: true },
    clickRate: { good: 3, warn: 1, unit: "%", higher: true },
    replyRate: { good: 2, warn: 0.5, unit: "%", higher: true },
    bounceRate: { good: 2, warn: 5, unit: "%", higher: false },
  };

  // Compute ranks per metric
  const ranks = {};
  for (const mk of metricKeys) {
    const sorted = [...rows].sort((a, b) => {
      return benchmarks[mk].higher ? b[mk] - a[mk] : a[mk] - b[mk];
    });
    ranks[mk] = {};
    sorted.forEach((r, i) => ranks[mk][r.name] = i + 1);
  }

  // Average rank to find overall best/worst
  rows.forEach(r => {
    r.avgRank = metricKeys.reduce((s, mk) => s + ranks[mk][r.name], 0) / metricKeys.length;
  });
  const sortedByRank = [...rows].sort((a, b) => a.avgRank - b.avgRank);
  const bestName = sortedByRank[0]?.name;
  const worstName = sortedByRank[sortedByRank.length - 1]?.name;

  // Max values for bar scaling
  const maxVals = {};
  for (const mk of metricKeys) {
    maxVals[mk] = Math.max(...rows.map(r => r[mk]), 0.01);
  }

  let html = `<div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;font-size:12px;">
    <span style="padding:4px 10px;background:#ECFDF3;color:#027A48;border-radius:4px;font-weight:600;">Best overall: ${bestName}</span>
    ${rows.length > 2 ? `<span style="padding:4px 10px;background:#FEF3F2;color:#B42318;border-radius:4px;font-weight:600;">Needs most work: ${worstName}</span>` : ""}
  </div>`;

  for (const r of sortedByRank) {
    const isBest = r.name === bestName;
    const isWorst = r.name === worstName && rows.length > 2;
    const borderColor = isBest ? "#12B76A" : isWorst ? "#F04438" : "#EAECF0";

    html += `<div class="perf-drilldown-card" style="border-color:${borderColor};">
      <div class="camp-name" style="display:flex;align-items:center;gap:8px;">
        ${r.name}
        <span style="font-size:11px;color:#667085;font-weight:400;">${r.sent.toLocaleString()} sent</span>
        ${isBest ? `<span style="font-size:10px;padding:2px 8px;background:#ECFDF3;color:#027A48;border-radius:10px;font-weight:600;">Top performer</span>` : ""}
        ${isWorst ? `<span style="font-size:10px;padding:2px 8px;background:#FEF3F2;color:#B42318;border-radius:10px;font-weight:600;">Needs improvement</span>` : ""}
      </div>`;

    // Each metric row with bar + rank + remark
    for (const mk of metricKeys) {
      const val = r[mk];
      const b = benchmarks[mk];
      const rank = ranks[mk][r.name];
      const rankCls = rank === 1 ? "rank-1" : rank === 2 ? "rank-2" : rank === 3 ? "rank-3" : "rank-low";
      const color = metricColors[mk];
      const barPct = Math.min((val / maxVals[mk]) * 100, 100);
      const fmtVal = mk === "replyRate" ? val.toFixed(2) + "%" : val.toFixed(1) + "%";

      // Status color for value
      let valColor;
      if (b.higher) {
        valColor = val >= b.good ? "#12B76A" : val >= b.warn ? "#F79009" : "#F04438";
      } else {
        valColor = val <= b.good ? "#12B76A" : val <= b.warn ? "#F79009" : "#F04438";
      }

      // Generate remark
      let remark = "";
      if (b.higher) {
        if (val >= b.good) remark = "Performing well above benchmark";
        else if (val >= b.warn) remark = "Average — room for improvement";
        else remark = "Below target — needs attention";
      } else {
        if (val <= b.good) remark = "Healthy and within best practices";
        else if (val <= b.warn) remark = "Slightly elevated — monitor closely";
        else remark = "Too high — action recommended";
      }

      // Compare to best performer
      if (rank > 1) {
        const bestRow = sortedByRank.find(x => ranks[mk][x.name] === 1);
        if (bestRow) {
          const diff = Math.abs(val - bestRow[mk]);
          if (b.higher) {
            remark += `. ${diff.toFixed(1)}pp behind ${bestRow.shortName}`;
          } else {
            remark += `. ${diff.toFixed(1)}pp higher than ${bestRow.shortName}`;
          }
        }
      }

      html += `<div class="perf-metric-row">
        <div class="perf-metric-label">${metricLabels[mk]}</div>
        <div class="perf-metric-bar-bg">
          <div class="perf-metric-bar" style="width:${barPct}%;background:${color};opacity:0.75;">
            ${barPct > 15 ? `<span>${fmtVal}</span>` : ""}
          </div>
        </div>
        <div class="perf-metric-val" style="color:${valColor};">${fmtVal}</div>
        <div class="perf-metric-rank ${rankCls}">#${rank}</div>
      </div>`;
    }

    // Summary remark
    const strengths = metricKeys.filter(mk => ranks[mk][r.name] === 1);
    const weaknesses = metricKeys.filter(mk => ranks[mk][r.name] === rows.length);

    let remarkHtml = "";
    if (strengths.length > 0) {
      remarkHtml += `<span style="color:#027A48;font-weight:600;">Leads in:</span> ${strengths.map(mk => metricLabels[mk]).join(", ")}. `;
    }
    if (weaknesses.length > 0) {
      remarkHtml += `<span style="color:#F04438;font-weight:600;">Trails in:</span> ${weaknesses.map(mk => metricLabels[mk]).join(", ")}. `;
    }

    // Actionable takeaway
    const worstMetric = metricKeys.reduce((worst, mk) => {
      const isWorse = benchmarks[mk].higher
        ? (r[mk] < r[worst] || (benchmarks[worst].higher === false))
        : (r[mk] > r[worst]);
      // Pick by rank
      return ranks[mk][r.name] > ranks[worst][r.name] ? mk : worst;
    });
    const suggestions = {
      openRate: "Try improving subject lines, personalizing with recipient names, and testing different send times.",
      clickRate: "Make your CTA more compelling, place links higher in the email, and add social proof.",
      replyRate: "End with a specific question, keep emails short, and make the ask easy to answer.",
      bounceRate: "Clean your email list, verify addresses, and enable bounce protection.",
    };

    if (weaknesses.length > 0) {
      remarkHtml += `<br><span style="color:#475467;">Focus area: ${suggestions[weaknesses[0]]}</span>`;
    }

    if (remarkHtml) {
      html += `<div class="perf-remark">${remarkHtml}</div>`;
    }

    html += `</div>`;
  }

  document.getElementById("a-perf-drilldown").innerHTML = html;
}
