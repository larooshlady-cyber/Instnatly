// ===== INSIGHTS =====

function initInsights() {
  insightsCampaigns = campaigns.map(c => ({
    id: c.id, name: c.name || "(unnamed)", status: c.status,
    created: c.timestamp_created || "",
    checked: c.status === 1 || c.status === 0 || c.status === -1
  }));
  sortInsightsPickerCampaigns();
  renderInsightsCampaignPicker();
  renderInsightsPresets();
  insightsLoaded = true;
  loadInsights();
}

function sortInsightsPickerCampaigns() {
  if (insightsPickerSort === "name") {
    insightsCampaigns.sort((a, b) => a.name.localeCompare(b.name));
  } else if (insightsPickerSort === "date") {
    insightsCampaigns.sort((a, b) => new Date(b.created) - new Date(a.created));
  } else {
    insightsCampaigns.sort((a, b) => {
      const order = { 1: 0, 0: 1, "-1": 1, 3: 2, 2: 2, "-2": 3 };
      return (order[a.status] ?? 9) - (order[b.status] ?? 9);
    });
  }
}

function setInsightsPickerSort(sort) {
  insightsPickerSort = sort;
  sortInsightsPickerCampaigns();
  renderInsightsCampaignPicker();
}

function renderInsightsCampaignPicker() {
  renderMsPicker("i", insightsCampaigns);
}

function renderInsightsPresets() {
  const bar = document.getElementById("i-preset-bar");
  bar.innerHTML = `<span style="font-size:11px;color:#667085;margin-right:2px;">Presets:</span>` +
    analyticsPresets.map((p, i) =>
      `<span class="a-preset-chip" onclick="loadInsightsPreset(${i})">${p.name}<span class="remove-preset" onclick="event.stopPropagation();removeAnalyticsPreset(${i});renderInsightsPresets()">&times;</span></span>`
    ).join("") +
    `<span class="a-preset-chip" onclick="saveInsightsPreset()">+ Save current</span>`;
}

function saveInsightsPreset() {
  const name = prompt("Preset name:");
  if (!name) return;
  const selectedIds = insightsCampaigns.filter(c => c.checked).map(c => c.id);
  analyticsPresets.push({ name, ids: selectedIds });
  localStorage.setItem("instantly_a_presets", JSON.stringify(analyticsPresets));
  renderInsightsPresets();
  renderAnalyticsPresets();
  showMsg(`Preset "${name}" saved`);
}

function loadInsightsPreset(idx) {
  const p = analyticsPresets[idx];
  if (!p) return;
  const idSet = new Set(p.ids);
  insightsCampaigns.forEach(c => c.checked = idSet.has(c.id));
  renderInsightsCampaignPicker();
  loadInsights();
}

function toggleInsightsCampaign(idx) {
  insightsCampaigns[idx].checked = !insightsCampaigns[idx].checked;
  renderInsightsCampaignPicker();
  clearTimeout(insightsDebounce);
  insightsDebounce = setTimeout(() => loadInsights(), 400);
}

function toggleAllInsightsCampaigns(val) {
  insightsCampaigns.forEach(c => c.checked = val);
  renderInsightsCampaignPicker();
  clearTimeout(insightsDebounce);
  insightsDebounce = setTimeout(() => loadInsights(), 400);
}

async function loadInsights() {
  const selected = insightsCampaigns.filter(c => c.checked);
  if (!selected.length) {
    document.getElementById("i-health").style.display = "none";
    document.getElementById("i-insights").innerHTML = `<div class="loading">Select at least one campaign</div>`;
    return;
  }

  document.getElementById("i-loading").style.display = "block";

  try {
    const perCampaign = await Promise.all(selected.map(async c => {
      const [analytics, detail] = await Promise.all([
        fetch(`/api/analytics/overview?id=${c.id}`).then(r => r.json()),
        fetch(`/api/campaigns/${c.id}`).then(r => r.json()).catch(() => null)
      ]);
      return { ...analytics, _id: c.id, _name: c.name, _sequences: detail?.sequences || [] };
    }));

    renderInsightsResults(perCampaign);
  } catch (err) {
    showMsg(`Insights error: ${err.message}`, "error");
  } finally {
    document.getElementById("i-loading").style.display = "none";
  }
}

function getInsight(label, value, benchmarks, invertBad) {
  // benchmarks: { good, warn } thresholds
  let status, remark, solutions;
  const isRate = label.includes("%") || label.includes("Rate");

  if (invertBad) {
    // Lower is better (bounce, unsub)
    if (value <= benchmarks.good) {
      status = "good";
      remark = `${value.toFixed(1)}% is healthy and within best practices.`;
      solutions = [];
    } else if (value <= benchmarks.warn) {
      status = "warn";
      remark = `${value.toFixed(1)}% is above average. Monitor closely.`;
    } else {
      status = "bad";
      remark = `${value.toFixed(1)}% is concerning and needs attention.`;
    }
  } else {
    if (value >= benchmarks.good) {
      status = "good";
      remark = `${value.toFixed(1)}% is performing well above industry benchmarks.`;
      solutions = [];
    } else if (value >= benchmarks.warn) {
      status = "warn";
      remark = `${value.toFixed(1)}% is average. There's room for improvement.`;
    } else {
      status = "bad";
      remark = `${value.toFixed(1)}% is below target. Action recommended.`;
    }
  }
  return { status, remark };
}

function renderInsightsResults(perCampaign) {
  // Overall health
  const agg = aggregateOverviews(perCampaign);
  const totalSent = agg.emails_sent_count || 0;
  const overallOpen = totalSent ? (agg.open_count_unique / totalSent) * 100 : 0;
  const overallClick = totalSent ? (agg.link_click_count_unique / totalSent) * 100 : 0;
  const overallReply = totalSent ? (agg.reply_count_unique / totalSent) * 100 : 0;
  const overallBounce = totalSent ? (agg.bounced_count / totalSent) * 100 : 0;
  const overallUnsub = totalSent ? (agg.unsubscribed_count / totalSent) * 100 : 0;

  // Health score (0-100)
  let score = 50;
  score += overallOpen >= 40 ? 15 : overallOpen >= 20 ? 5 : -10;
  score += overallClick >= 3 ? 10 : overallClick >= 1 ? 3 : -5;
  score += overallReply >= 2 ? 10 : overallReply >= 0.5 ? 3 : -5;
  score += overallBounce <= 2 ? 10 : overallBounce <= 5 ? 0 : -15;
  score += overallUnsub <= 0.5 ? 5 : overallUnsub <= 1 ? 0 : -10;
  score = Math.max(0, Math.min(100, score));

  const scoreColor = score >= 75 ? "#12B76A" : score >= 50 ? "#F79009" : "#F04438";
  const scoreLabel = score >= 75 ? "Good" : score >= 50 ? "Fair" : "Needs Work";

  document.getElementById("i-health").style.display = "block";
  document.getElementById("i-health").innerHTML = `
    <div class="panel" style="margin-bottom:14px;">
      <div style="display:flex;align-items:center;gap:16px;">
        <div style="text-align:center;min-width:80px;">
          <div style="font-size:36px;font-weight:800;color:${scoreColor};">${score}</div>
          <div style="font-size:11px;color:#667085;">Health Score</div>
        </div>
        <div style="flex:1;">
          <div style="font-size:14px;font-weight:600;color:${scoreColor};margin-bottom:4px;">${scoreLabel}</div>
          <div style="font-size:12px;color:#475467;">
            Based on ${perCampaign.length} campaign(s) &middot; ${totalSent.toLocaleString()} emails sent
          </div>
          <div style="display:flex;gap:12px;margin-top:6px;font-size:11px;color:#667085;">
            <span>Open ${overallOpen.toFixed(1)}%</span>
            <span>Click ${overallClick.toFixed(1)}%</span>
            <span>Reply ${overallReply.toFixed(2)}%</span>
            <span>Bounce ${overallBounce.toFixed(1)}%</span>
            <span>Unsub ${overallUnsub.toFixed(2)}%</span>
          </div>
        </div>
      </div>
    </div>
  `;

  // Per-campaign insights (checklist format)
  let html = "";
  for (const camp of perCampaign) {
    const sent = camp.emails_sent_count || 0;
    if (sent === 0) {
      html += `<div class="insight-card">
        <div class="insight-header"><div class="insight-icon" style="background:#98A2B3;">-</div><div class="insight-title">${camp._name}</div></div>
        <div class="insight-remark">No emails sent yet. Start the campaign to see insights.</div>
      </div>`;
      continue;
    }

    const openRate = (camp.open_count_unique / sent) * 100;
    const clickRate = (camp.link_click_count_unique / sent) * 100;
    const replyRate = (camp.reply_count_unique / sent) * 100;
    const bounceRate = (camp.bounced_count / sent) * 100;
    const unsubRate = (camp.unsubscribed_count / sent) * 100;

    const checks = [
      { label: "Open Rate", fmt: openRate.toFixed(1) + "%", good: openRate >= 40, warn: openRate >= 20,
        goodMsg: "Performing well", warnMsg: "Average — A/B test subject lines with spintax", badMsg: "Low — improve subject lines, personalize, test send times" },
      { label: "Click Rate", fmt: clickRate.toFixed(1) + "%", good: clickRate >= 3, warn: clickRate >= 1,
        goodMsg: "Performing well", warnMsg: "Average — try different CTA text and positioning", badMsg: "Low — make CTA more compelling, place links higher in email" },
      { label: "Reply Rate", fmt: replyRate.toFixed(2) + "%", good: replyRate >= 2, warn: replyRate >= 0.5,
        goodMsg: "Performing well", warnMsg: "Average — try different closing questions", badMsg: "Low — end with a specific question, keep emails to 3-5 sentences" },
      { label: "Bounce Rate", fmt: bounceRate.toFixed(1) + "%", good: bounceRate <= 2, warn: bounceRate <= 5,
        goodMsg: "Healthy", warnMsg: "Elevated — run email verification on your list", badMsg: "Too high — clean your list, verify addresses, enable bounce protection" },
      { label: "Unsub Rate", fmt: unsubRate.toFixed(2) + "%", good: unsubRate <= 0.5, warn: unsubRate <= 1,
        goodMsg: "Healthy", warnMsg: "Slightly high — review content relevance", badMsg: "High — improve targeting, reduce frequency, add more value" },
    ];

    html += `<div class="insight-card">
      <div class="insight-header">
        <div class="insight-title" style="font-size:14px;">${camp._name}</div>
        <span style="font-size:11px;color:#667085;margin-left:auto;">${sent.toLocaleString()} sent</span>
      </div>
      <div class="insight-checklist">`;

    for (const c of checks) {
      let iconCls, iconChar, msg;
      if (c.good) { iconCls = "good"; iconChar = "&#10003;"; msg = c.goodMsg; }
      else if (c.warn) { iconCls = "warn"; iconChar = "!"; msg = c.warnMsg; }
      else { iconCls = "bad"; iconChar = "&#10007;"; msg = c.badMsg; }
      const valColor = c.good ? "var(--success-700)" : c.warn ? "var(--warn-700)" : "var(--error-700)";

      html += `<div class="insight-check-row">
        <div class="insight-check-icon ${iconCls}">${iconChar}</div>
        <div class="insight-check-label">${c.label}</div>
        <div class="insight-check-value" style="color:${valColor};">${c.fmt}</div>
        <div class="insight-check-detail">${msg}</div>
      </div>`;
    }

    html += `</div>`;

    // Sequence / template preview
    const steps = (camp._sequences[0] && camp._sequences[0].steps) ? camp._sequences[0].steps : [];
    if (steps.length) {
      html += `<div class="insight-seq">
        <div class="insight-seq-title">Email Sequence (${steps.length} step${steps.length > 1 ? "s" : ""})</div>`;
      for (let si = 0; si < steps.length; si++) {
        const s = steps[si];
        const v = (s.variants && s.variants[0]) || {};
        const subject = v.subject || "(no subject)";
        const body = v.body || "";
        const isHtml = /<[a-z][\s\S]*>/i.test(body);
        const waitLabel = si > 0 && s.wait ? `wait ${s.wait}d` : "";

        html += `<div class="insight-seq-step">
          <div class="insight-seq-step-head">
            <span class="insight-seq-step-num">Step ${si + 1}</span>
            ${waitLabel ? `<span class="insight-seq-step-wait">${waitLabel}</span>` : ""}
          </div>
          <div class="insight-seq-subject">${subject.replace(/</g, "&lt;")}</div>`;

        if (isHtml) {
          const iframeId = `seq-preview-${camp._id}-${si}`;
          html += `<div style="margin-top:4px;"><iframe id="${iframeId}" style="width:100%;height:120px;border:1px solid var(--gray-100);border-radius:4px;background:#fff;" sandbox="allow-same-origin" data-html="${encodeURIComponent(body)}"></iframe></div>`;
        } else {
          const preview = body.length > 200 ? body.slice(0, 200) + "..." : body;
          html += `<div class="insight-seq-body${body.length > 200 ? " insight-seq-body-fade" : ""}">${preview.replace(/</g, "&lt;").replace(/\n/g, "<br>")}</div>`;
        }
        html += `</div>`;
      }
      html += `</div>`;
    }

    html += `</div>`;
  }

  document.getElementById("i-insights").innerHTML = `<div class="insight-grid">${html}</div>`;

  // Hydrate HTML iframes after DOM insert
  document.querySelectorAll("#i-insights iframe[data-html]").forEach(iframe => {
    const bodyHtml = decodeURIComponent(iframe.dataset.html);
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write('<style>body{font-family:system-ui,sans-serif;font-size:12px;margin:8px;color:#344054;}</style>' + bodyHtml);
    doc.close();
  });
}
