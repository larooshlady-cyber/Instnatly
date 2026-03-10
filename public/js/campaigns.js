// ===== CAMPAIGNS =====
async function loadCampaigns() {
  const container = document.getElementById("campaign-list");
  container.innerHTML = `<div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div>`;
  try {
    const resp = await fetch("/api/campaigns");
    campaigns = await resp.json();
    if (campaigns.error) throw new Error(campaigns.error);
    renderCampaigns();
  } catch (err) {
    container.innerHTML = `<div class="error">${err.message}</div>`;
  }
}

function getCampaignStatusDot(status) {
  if (status === 1) return "active";
  if (status === 0) return "paused";
  if (status === 2 || status === 3) return "completed";
  if (status === -1) return "draft";
  if (status === -2) return "archived";
  return "draft";
}

function renderCampaigns() {
  const search = document.getElementById("campaign-search").value.toLowerCase();
  const filter = document.getElementById("campaign-filter").value;
  const sort = document.getElementById("campaign-sort").value;
  let filtered = campaigns.filter(c => {
    return (c.name || "").toLowerCase().includes(search) && (filter === "all" || statusFilter(c.status) === filter);
  });
  if (sort === "date") {
    filtered.sort((a, b) => new Date(b.timestamp_created) - new Date(a.timestamp_created));
  } else if (sort === "name") {
    filtered.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  } else if (sort === "emails") {
    filtered.sort((a, b) => (b.email_list || []).length - (a.email_list || []).length);
  } else {
    filtered.sort((a, b) => {
      const d = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99);
      return d !== 0 ? d : new Date(b.timestamp_created) - new Date(a.timestamp_created);
    });
  }
  document.getElementById("campaign-count").textContent = `(${filtered.length}/${campaigns.length})`;
  const container = document.getElementById("campaign-list");
  if (!filtered.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-state-icon">&#128232;</div><div class="empty-state-title">No campaigns found</div><div class="empty-state-desc">Try changing your filter or search terms</div></div>`;
    return;
  }
  container.className = "campaign-cards stagger-children";
  container.innerHTML = filtered.map(c => {
    const n = (c.email_list || []).length;
    const sel = selectedCampaign?.id === c.id ? " selected" : "";
    const dotCls = getCampaignStatusDot(c.status);
    const gap = c.email_gap != null ? c.email_gap + "m" : "-";
    const limit = c.daily_limit ?? "-";
    const dateStr = fmtDate(c.timestamp_created);
    // Find which groups are assigned to this campaign
    const assignedEmails = c.email_list || [];
    const allGrps = getAllGroups();
    const assignedGroupNames = [];
    for (const [gName, gData] of Object.entries(allGrps)) {
      const gEmails = gData.type === "CSV" ? (gData.emails || []).map(e => typeof e === 'string' ? e : e.email) : (gData.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
      if (gEmails.length && gEmails.some(e => assignedEmails.includes(e))) {
        assignedGroupNames.push(gName);
      }
    }
    const groupDots = assignedGroupNames.length > 0
      ? `<div class="cc-groups-preview">${assignedGroupNames.slice(0, 3).map((g, i) => {
          const colors = ["#7F56D9", "#12B76A", "#F79009", "#F04438", "#0E7090"];
          return `<div class="cc-group-dot" style="background:${colors[i % colors.length]};" title="${g}">${g.charAt(0)}</div>`;
        }).join("")}${assignedGroupNames.length > 3 ? `<div class="cc-group-dot" style="background:var(--gray-400);">+${assignedGroupNames.length - 3}</div>` : ""}</div>`
      : "";
    return `<div class="campaign-card${sel}" onclick="selectCampaign('${c.id}')">
      <div class="cc-status-dot ${dotCls}" title="${statusLabel(c.status)}"></div>
      <div class="cc-body">
        <div class="cc-name">${c.name || "(unnamed)"}</div>
        <div class="cc-meta">
          <span class="cc-meta-item" title="Emails assigned"><span style="opacity:0.6;">&#9993;</span> ${n} emails</span>
          <span style="color:var(--gray-300);">&middot;</span>
          <span class="cc-meta-item" title="Email gap"><span style="opacity:0.6;">&#8595;</span> ${gap} gap</span>
          <span style="color:var(--gray-300);">&middot;</span>
          <span class="cc-meta-item" title="Daily limit"><span style="opacity:0.6;">&#9889;</span> ${limit}/day</span>
          <span style="color:var(--gray-300);">&middot;</span>
          <span class="cc-meta-item" style="color:var(--gray-400);">${dateStr}</span>
        </div>
      </div>
      ${groupDots}
      <div class="cc-badges">
        <span class="cc-badge status-${c.status}">${statusLabel(c.status)}</span>
      </div>
    </div>`;
  }).join("");
}

async function selectCampaign(id) {
  try {
    const resp = await fetch(`/api/campaigns/${id}`);
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    selectedCampaign = data;
  } catch { selectedCampaign = campaigns.find(c => c.id === id); }

  const detailEl = document.getElementById("detail-section");
  const wasHidden = detailEl.style.display === "none";
  detailEl.style.display = "block";
  if (wasHidden) { detailEl.className = "assign-box animate-fadeInUp"; }
  document.getElementById("detail-name").textContent = selectedCampaign.name || "(unnamed)";
  document.getElementById("detail-status").innerHTML = `<span class="status status-${selectedCampaign.status}">${statusLabel(selectedCampaign.status)}</span>`;

  renderAssigned();
  populateSettings();
  populateSchedule();
  populateSequences();
  renderPresets();
  renderCampaigns();
  updateAssignBtn();
  // Reset leads tab for new campaign
  campaignLeads = [];
  campaignLeadsFiltered = [];
  document.getElementById("cl-tbody").innerHTML = "";
  document.getElementById("cl-count").textContent = "";
  hideLeadUploadPanel();
  // Auto-load if leads tab is active
  if (document.getElementById("tab-upload-leads").classList.contains("active")) loadCampaignLeads();
}

// ===== ASSIGN TAB =====
function renderAssigned() {
  const emails = selectedCampaign?.email_list || [];
  document.getElementById("assign-count").textContent = emails.length;
  document.getElementById("clear-btn").disabled = emails.length === 0;

  // Render assigned groups dynamically
  const allGrps = getAllGroups();
  const assignedGroupNames = [];
  for (const [gName, gData] of Object.entries(allGrps)) {
    const gEmails = gData.type === "CSV" ? (gData.emails || []).map(e => typeof e === 'string' ? e : e.email) : (gData.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
    if (gEmails.length && gEmails.some(e => emails.includes(e))) {
      assignedGroupNames.push({ name: gName, count: gEmails.filter(e => emails.includes(e)).length, total: gEmails.length });
    }
  }
  const gInline = document.getElementById("assigned-groups-inline");
  if (assignedGroupNames.length) {
    gInline.innerHTML = assignedGroupNames.map(g =>
      `<div class="assigned-group-chip" onclick="unassignGroupEmails('${g.name}')" title="Click to remove this group's emails"><span class="agc-text">${g.name}</span> <span style="opacity:0.6;">(${g.count})</span></div>`
    ).join("");
  } else {
    gInline.innerHTML = `<span style="color:var(--gray-400);font-size:11px;">No groups assigned yet</span>`;
  }

  // Render quick-assign dropdown
  renderQuickAssignDropdown();

  // Render email chips
  const el = document.getElementById("assigned-chips");
  if (!emails.length) { el.innerHTML = `<span style="color:#667085;font-size:11px;">No emails assigned</span>`; return; }
  el.innerHTML = emails.map(e => `<span class="email-chip">${e} <span class="remove" onclick="unassignOne('${e}')">&times;</span></span>`).join("");
}

function renderQuickAssignDropdown() {
  const allGrps = getAllGroups();
  const emails = selectedCampaign?.email_list || [];
  const dd = document.getElementById("quick-assign-dropdown");
  const entries = Object.entries(allGrps);
  if (!entries.length) { dd.innerHTML = `<div style="padding:10px;font-size:12px;color:var(--gray-400);text-align:center;">No groups available</div>`; return; }
  dd.innerHTML = entries.map(([name, data]) => {
    const gEmails = data.type === "CSV" ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email) : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
    const alreadyAssigned = gEmails.filter(e => emails.includes(e)).length;
    const remaining = gEmails.length - alreadyAssigned;
    const label = remaining === 0 ? `<span style="color:var(--success-500);">&#10003; All assigned</span>` : `${remaining} new`;
    return `<div class="quick-assign-item" onclick="quickAssignGroup('${name}')"><span>${name}</span><span class="qa-count">${label}</span></div>`;
  }).join("");
}

function toggleQuickAssign() {
  quickAssignOpen = !quickAssignOpen;
  document.getElementById("quick-assign-dropdown").classList.toggle("open", quickAssignOpen);
  if (quickAssignOpen) {
    renderQuickAssignDropdown();
    setTimeout(() => document.addEventListener("click", closeQuickAssign, { once: true }), 10);
  }
}
function closeQuickAssign(e) {
  if (!document.getElementById("quick-assign-container")?.contains(e?.target)) {
    quickAssignOpen = false;
    document.getElementById("quick-assign-dropdown").classList.remove("open");
  }
}

async function quickAssignGroup(groupName) {
  if (!selectedCampaign) return;
  quickAssignOpen = false;
  document.getElementById("quick-assign-dropdown").classList.remove("open");
  const allGrps = getAllGroups();
  const data = allGrps[groupName];
  if (!data) return;
  let toAssign = data.type === "CSV" ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email) : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
  // Filter out already assigned
  const existing = selectedCampaign.email_list || [];
  toAssign = toAssign.filter(e => !existing.includes(e));
  if (!toAssign.length) { showMsg(`All emails from "${groupName}" already assigned`); return; }
  showMsg(`Assigning ${toAssign.length} emails from "${groupName}"...`);
  try {
    await fetch(`/api/campaigns/${selectedCampaign.id}/assign`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emails: toAssign }),
    });
    showMsg(`Assigned ${toAssign.length} emails from "${groupName}"`);
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
}

async function unassignGroupEmails(groupName) {
  if (!selectedCampaign) return;
  const allGrps = getAllGroups();
  const data = allGrps[groupName];
  if (!data) return;
  const gEmails = data.type === "CSV" ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email) : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
  const toRemove = gEmails.filter(e => (selectedCampaign.email_list || []).includes(e));
  if (!toRemove.length) return;
  if (!confirm(`Remove ${toRemove.length} emails from group "${groupName}"?`)) return;
  try {
    await fetch(`/api/campaigns/${selectedCampaign.id}/unassign`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emails: toRemove }),
    });
    showMsg(`Removed ${toRemove.length} emails from "${groupName}"`);
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
}

function updateAssignBtn() {
  document.getElementById("assign-btn").disabled = !(selectedCampaign && selectedGroup);
}

async function unassignOne(email) {
  if (!selectedCampaign) return;
  try {
    await fetch(`/api/campaigns/${selectedCampaign.id}/unassign`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emails: [email] }),
    });
    showMsg(`Removed ${email}`);
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
}

async function unassignAll() {
  if (!selectedCampaign) return;
  const emails = selectedCampaign.email_list || [];
  if (!emails.length || !confirm(`Remove all ${emails.length} emails?`)) return;
  try {
    await fetch(`/api/campaigns/${selectedCampaign.id}/unassign`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emails }),
    });
    showMsg(`Removed all ${emails.length} emails`);
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
}

// Update assignGroup to handle CSV groups
async function assignGroup() {
  if (!selectedCampaign || !selectedGroup) return;
  const all = getAllGroups();
  const data = all[selectedGroup];
  if (!data) return;

  let toAssign;
  if (data.type === "CSV") {
    toAssign = (data.emails || []).map(e => typeof e === 'string' ? e : e.email);
  } else {
    toAssign = (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
  }
  if (!toAssign.length) { showMsg("No emails in this group", "error"); return; }

  const btn = document.getElementById("assign-btn");
  btn.disabled = true; btn.textContent = "Assigning...";
  try {
    const resp = await fetch(`/api/campaigns/${selectedCampaign.id}/assign`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emails: toAssign }),
    });
    const result = await resp.json();
    if (result.error) throw new Error(result.error);
    showMsg(`Assigned ${toAssign.length} emails from "${selectedGroup}"`);
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
  finally { btn.textContent = "Assign Selected Group"; updateAssignBtn(); }
}

// ===== SETTINGS TAB =====
function populateSettings() {
  const c = selectedCampaign;
  document.getElementById("s-link-tracking").checked = c.link_tracking ?? false;
  document.getElementById("s-open-tracking").checked = c.open_tracking ?? false;
  document.getElementById("s-stop-reply").checked = c.stop_on_reply ?? true;
  document.getElementById("s-stop-auto-reply").checked = c.stop_on_auto_reply ?? false;
  document.getElementById("s-text-only").checked = c.text_only ?? false;
  document.getElementById("s-match-esp").checked = c.match_lead_esp ?? false;
  document.getElementById("s-prioritize-new").checked = c.prioritize_new_leads ?? false;
  document.getElementById("s-stop-company").checked = c.stop_for_company ?? false;
  document.getElementById("s-unsub-header").checked = c.insert_unsubscribe_header ?? false;
  document.getElementById("s-risky").checked = c.allow_risky_contacts ?? false;
  // bounce protect: the API field is "disable_bounce_protect", we show as "enabled"
  document.getElementById("s-bounce-protect").checked = !(c.disable_bounce_protect ?? false);
  document.getElementById("s-email-gap").value = c.email_gap ?? 0;
  document.getElementById("s-daily-limit").value = c.daily_limit ?? 0;
  document.getElementById("calc-box").style.display = "none";
}

async function saveSettings() {
  if (!selectedCampaign) return;
  const body = {
    link_tracking: document.getElementById("s-link-tracking").checked,
    open_tracking: document.getElementById("s-open-tracking").checked,
    stop_on_reply: document.getElementById("s-stop-reply").checked,
    stop_on_auto_reply: document.getElementById("s-stop-auto-reply").checked,
    text_only: document.getElementById("s-text-only").checked,
    match_lead_esp: document.getElementById("s-match-esp").checked,
    prioritize_new_leads: document.getElementById("s-prioritize-new").checked,
    stop_for_company: document.getElementById("s-stop-company").checked,
    insert_unsubscribe_header: document.getElementById("s-unsub-header").checked,
    allow_risky_contacts: document.getElementById("s-risky").checked,
    disable_bounce_protect: !document.getElementById("s-bounce-protect").checked,
    email_gap: parseInt(document.getElementById("s-email-gap").value) || 0,
    daily_limit: parseInt(document.getElementById("s-daily-limit").value) || 0,
  };
  try {
    const resp = await fetch(`/api/campaigns/${selectedCampaign.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const result = await resp.json();
    if (result.error) throw new Error(result.error);
    showMsg("Settings saved");
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
}

// ===== AUTO-CALC DAILY LIMIT =====
function autoCalcLimit() {
  const emailCount = (selectedCampaign?.email_list || []).length;
  const gap = parseInt(document.getElementById("s-email-gap").value) || 0;
  if (emailCount === 0) { showMsg("No emails assigned yet", "error"); return; }

  // Calculate: each account can send (sending_window_minutes / gap) emails
  // With schedule from/to times
  const from = document.getElementById("sch-from").value || "09:00";
  const to = document.getElementById("sch-to").value || "17:00";
  const [fh, fm] = from.split(":").map(Number);
  const [th, tm] = to.split(":").map(Number);
  let windowMin = (th * 60 + tm) - (fh * 60 + fm);
  if (windowMin <= 0) windowMin = 24 * 60; // all day

  const perAccount = gap > 0 ? Math.floor(windowMin / gap) : 30; // default 30/day if no gap
  const totalDaily = emailCount * perAccount;

  document.getElementById("s-daily-limit").value = totalDaily;
  const box = document.getElementById("calc-box");
  box.style.display = "block";
  box.innerHTML = `<strong>${emailCount}</strong> accounts &times; <strong>${perAccount}</strong> emails/account (${windowMin} min window &divide; ${gap || "~"} min gap) = <strong>${totalDaily}</strong> daily limit`;
}

// ===== TIME GAP PRESETS =====

function renderPresets() {
  const emailCount = (selectedCampaign?.email_list || []).length;
  const container = document.getElementById("presets");
  container.innerHTML = PRESETS.map(p => {
    let daily, desc;
    if (p.custom) {
      // Max 24h: calculate based on sending window
      const from = document.getElementById("sch-from").value || "09:00";
      const to = document.getElementById("sch-to").value || "17:00";
      const [fh, fm] = from.split(":").map(Number);
      const [th, tm] = to.split(":").map(Number);
      let windowMin = (th * 60 + tm) - (fh * 60 + fm);
      if (windowMin <= 0) windowMin = 24 * 60;
      // 1 email per 8 minutes per account (safe max)
      const perAcct = Math.floor(windowMin / 8);
      daily = emailCount * perAcct;
      desc = `${p.desc} Gap: 8min, ${perAcct}/account, ~${daily} daily`;
    } else {
      daily = emailCount * p.perAccount;
      desc = `${p.desc} Gap: ${p.gap}min, ${p.perAccount}/account, ~${daily} daily`;
    }
    const cls = activePreset === p.id ? "active" : "";
    return `<div class="preset-card ${cls}" onclick="applyPreset('${p.id}')">
      <div class="preset-name">${p.name}</div>
      <div class="preset-desc">${desc}</div>
    </div>`;
  }).join("");
}

function applyPreset(id) {
  activePreset = id;
  const emailCount = (selectedCampaign?.email_list || []).length;
  const p = PRESETS.find(x => x.id === id);
  if (!p) return;

  if (p.custom) {
    const from = document.getElementById("sch-from").value || "09:00";
    const to = document.getElementById("sch-to").value || "17:00";
    const [fh, fm] = from.split(":").map(Number);
    const [th, tm] = to.split(":").map(Number);
    let windowMin = (th * 60 + tm) - (fh * 60 + fm);
    if (windowMin <= 0) windowMin = 24 * 60;
    const perAcct = Math.floor(windowMin / 8);
    document.getElementById("s-email-gap").value = 8;
    document.getElementById("s-daily-limit").value = emailCount * perAcct;
  } else {
    document.getElementById("s-email-gap").value = p.gap;
    document.getElementById("s-daily-limit").value = emailCount * p.perAccount;
  }

  const box = document.getElementById("calc-box");
  const gap = parseInt(document.getElementById("s-email-gap").value);
  const limit = parseInt(document.getElementById("s-daily-limit").value);
  const perAcct = emailCount > 0 ? Math.round(limit / emailCount) : 0;
  box.style.display = "block";
  box.innerHTML = `Preset "<strong>${p.name}</strong>": ${emailCount} accounts &times; ${perAcct}/each = <strong>${limit}</strong> daily, gap <strong>${gap}</strong> min`;

  renderPresets();
}

// ===== SCHEDULE TAB =====
function populateSchedule() {
  const c = selectedCampaign;
  const sch = c.campaign_schedule?.schedules?.[0];
  if (sch) {
    document.getElementById("sch-from").value = sch.timing?.from || "09:00";
    document.getElementById("sch-to").value = sch.timing?.to || "17:00";
    document.getElementById("sch-tz").value = sch.timezone || "Asia/Tbilisi";
    for (let i = 0; i < 7; i++) {
      document.getElementById(`sch-d${i}`).checked = sch.days?.[i] ?? (i >= 1 && i <= 5);
    }
  } else {
    document.getElementById("sch-from").value = "09:00";
    document.getElementById("sch-to").value = "17:00";
    document.getElementById("sch-tz").value = "Asia/Tbilisi";
    for (let i = 0; i < 7; i++) {
      document.getElementById(`sch-d${i}`).checked = (i >= 1 && i <= 5);
    }
  }
  const sd = c.campaign_schedule?.start_date;
  const ed = c.campaign_schedule?.end_date;
  document.getElementById("sch-start").value = sd ? sd.split("T")[0] : "";
  document.getElementById("sch-end").value = ed ? ed.split("T")[0] : "";
}

function applySchPreset(name) {
  const presets = {
    business: { from: "09:00", to: "17:00", days: [false, true, true, true, true, true, false] },
    extended: { from: "07:00", to: "21:00", days: [false, true, true, true, true, true, false] },
    allday: { from: "00:00", to: "23:59", days: [false, true, true, true, true, true, false] },
    "247": { from: "00:00", to: "23:59", days: [true, true, true, true, true, true, true] },
  };
  const p = presets[name];
  if (!p) return;
  document.getElementById("sch-from").value = p.from;
  document.getElementById("sch-to").value = p.to;
  for (let i = 0; i < 7; i++) document.getElementById(`sch-d${i}`).checked = p.days[i];
  showMsg(`Applied "${name}" schedule preset`);
}

async function saveSchedule() {
  if (!selectedCampaign) return;
  const days = {};
  for (let i = 0; i < 7; i++) days[i] = document.getElementById(`sch-d${i}`).checked;

  const body = {
    campaign_schedule: {
      schedules: [{
        name: "Schedule",
        timing: {
          from: document.getElementById("sch-from").value,
          to: document.getElementById("sch-to").value,
        },
        days,
        timezone: document.getElementById("sch-tz").value,
      }],
      start_date: document.getElementById("sch-start").value || null,
      end_date: document.getElementById("sch-end").value || null,
    },
  };
  try {
    const resp = await fetch(`/api/campaigns/${selectedCampaign.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const result = await resp.json();
    if (result.error) throw new Error(result.error);
    showMsg("Schedule saved");
    await loadCampaigns(); await selectCampaign(selectedCampaign.id);
  } catch (err) { showMsg(`Error: ${err.message}`, "error"); }
}

// ===== NEW CAMPAIGN =====

function showNewCampaignModal() {
  newCampStep = 1;
  const acctOptions = allAccounts.map(a =>
    `<label style="display:flex;align-items:center;gap:6px;padding:4px 0;font-size:12px;cursor:pointer;">
      <input type="checkbox" class="nc-acct-cb" value="${a.email}"> ${a.email}
    </label>`
  ).join("");

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "modal-overlay";
  overlay.onclick = function(e) { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `<div class="modal-box" style="max-width:600px;width:95%;">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
      <h2 style="margin:0;">Create Campaign</h2>
      <div style="flex:1;"></div>
      <span id="nc-step-label" style="font-size:11px;color:var(--gray-400);font-weight:600;">Step 1 of 3</span>
    </div>

    <!-- Step 1: Name + Accounts -->
    <div id="nc-step-1">
      <div style="margin-bottom:12px;">
        <label style="display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--gray-600);">Campaign Name</label>
        <input type="text" class="search-input" id="nc-name" placeholder="e.g. Wheel Bonus March" style="width:100%;" autofocus>
      </div>
      <div style="margin-bottom:12px;">
        <label style="display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--gray-600);">Sending Accounts</label>
        <div style="display:flex;gap:6px;margin-bottom:6px;">
          <button class="btn" style="font-size:10px;padding:2px 8px;" onclick="document.querySelectorAll('.nc-acct-cb').forEach(c=>c.checked=true)">Select All</button>
          <button class="btn" style="font-size:10px;padding:2px 8px;" onclick="document.querySelectorAll('.nc-acct-cb').forEach(c=>c.checked=false)">Deselect All</button>
          <span id="nc-acct-count" style="font-size:11px;color:var(--gray-400);line-height:24px;margin-left:auto;">0 selected</span>
        </div>
        <div style="max-height:150px;overflow-y:auto;border:1px solid var(--gray-200);border-radius:var(--radius);padding:6px 10px;" onclick="setTimeout(()=>{document.getElementById('nc-acct-count').textContent=[...document.querySelectorAll('.nc-acct-cb:checked')].length+' selected';},0)">
          ${acctOptions || '<span style="color:var(--gray-400);font-size:12px;">No accounts loaded. Load accounts first.</span>'}
        </div>
      </div>
      <div style="margin-bottom:8px;">
        <label style="display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--gray-600);">Schedule</label>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="time" class="search-input" id="nc-time-from" value="09:00" style="width:100px;">
          <span style="font-size:12px;color:var(--gray-400);">to</span>
          <input type="time" class="search-input" id="nc-time-to" value="17:00" style="width:100px;">
          <select class="search-input" id="nc-timezone" style="font-size:11px;flex:1;">
            <option value="Asia/Tbilisi">Asia/Tbilisi</option>
            <option value="Europe/London">Europe/London</option>
            <option value="America/New_York">America/New_York</option>
            <option value="America/Los_Angeles">America/Los_Angeles</option>
            <option value="Europe/Berlin">Europe/Berlin</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Step 2: Email Content -->
    <div id="nc-step-2" style="display:none;">
      <div style="margin-bottom:8px;">
        <label style="display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--gray-600);">Subject Line</label>
        <input type="text" class="search-input" id="nc-subject" placeholder="e.g. Spin the Wheel — Win Free Spins" style="width:100%;">
      </div>
      <div style="margin-bottom:8px;">
        <label style="display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--gray-600);">Email Body (HTML or plain text)</label>
        <textarea id="nc-body" class="tmpl-editor" style="min-height:180px;font-size:13px;" placeholder="Write your email body...&#10;&#10;Use {{firstName}} for recipient's name&#10;Use {{token}}, {{link}} for Token Hub variables"></textarea>
      </div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;">
        <span style="font-size:11px;color:var(--gray-400);line-height:24px;">Variables:</span>
        <span class="var-chip" onclick="document.getElementById('nc-body').value+='{{firstName}}'">firstName</span>
        <span class="var-chip" onclick="document.getElementById('nc-body').value+='{{email}}'">email</span>
        <span class="var-chip" onclick="document.getElementById('nc-body').value+='{{token}}'">token</span>
        <span class="var-chip" onclick="document.getElementById('nc-body').value+='{{link}}'">link</span>
        <span class="var-chip" onclick="document.getElementById('nc-body').value+='{{username}}'">username</span>
      </div>
    </div>

    <!-- Step 3: Review + Launch -->
    <div id="nc-step-3" style="display:none;">
      <div id="nc-review" style="font-size:13px;color:var(--gray-700);line-height:1.8;"></div>
      <div style="margin-top:12px;padding:10px 14px;background:var(--warn-50);border:1px solid var(--warn-200);border-radius:var(--radius);font-size:12px;color:var(--warn-700);">
        Campaign will be created as <strong>Draft</strong>. You can launch it from the campaign detail panel.
      </div>
    </div>

    <div id="nc-error" style="display:none;margin-top:8px;padding:8px 12px;background:var(--error-50);border-radius:var(--radius);font-size:12px;color:var(--error-600);"></div>

    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;">
      <button class="btn" onclick="document.getElementById('modal-overlay').remove()">Cancel</button>
      <button class="btn" id="nc-back-btn" onclick="ncStep(-1)" style="display:none;">Back</button>
      <button class="btn btn-primary" id="nc-next-btn" onclick="ncStep(1)">Next</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  setTimeout(() => document.getElementById("nc-name")?.focus(), 100);
}

function ncStep(dir) {
  const errEl = document.getElementById("nc-error");
  errEl.style.display = "none";

  if (dir === 1 && newCampStep === 1) {
    const name = (document.getElementById("nc-name")?.value || "").trim();
    if (!name) { document.getElementById("nc-name")?.focus(); errEl.textContent = "Campaign name is required"; errEl.style.display = "block"; return; }
    const accts = [...document.querySelectorAll(".nc-acct-cb:checked")].map(c => c.value);
    if (!accts.length) { errEl.textContent = "Select at least one sending account"; errEl.style.display = "block"; return; }
  }

  if (dir === 1 && newCampStep === 2) {
    const subject = (document.getElementById("nc-subject")?.value || "").trim();
    if (!subject) { document.getElementById("nc-subject")?.focus(); errEl.textContent = "Subject line is required"; errEl.style.display = "block"; return; }
  }

  newCampStep += dir;
  newCampStep = Math.max(1, Math.min(3, newCampStep));

  document.getElementById("nc-step-1").style.display = newCampStep === 1 ? "" : "none";
  document.getElementById("nc-step-2").style.display = newCampStep === 2 ? "" : "none";
  document.getElementById("nc-step-3").style.display = newCampStep === 3 ? "" : "none";
  document.getElementById("nc-back-btn").style.display = newCampStep > 1 ? "" : "none";
  document.getElementById("nc-step-label").textContent = `Step ${newCampStep} of 3`;

  if (newCampStep === 3) {
    document.getElementById("nc-next-btn").textContent = "Create Campaign";
    document.getElementById("nc-next-btn").onclick = createNewCampaign;
    // Build review
    const name = document.getElementById("nc-name").value.trim();
    const accts = [...document.querySelectorAll(".nc-acct-cb:checked")].map(c => c.value);
    const subject = document.getElementById("nc-subject").value.trim();
    const body = document.getElementById("nc-body").value.trim();
    document.getElementById("nc-review").innerHTML = `
      <div style="margin-bottom:10px;"><strong>Name:</strong> ${name}</div>
      <div style="margin-bottom:10px;"><strong>Sending Accounts:</strong> ${accts.length} account${accts.length !== 1 ? "s" : ""}<br>
        <span style="font-size:11px;color:var(--gray-400);">${accts.slice(0, 5).join(", ")}${accts.length > 5 ? " +" + (accts.length - 5) + " more" : ""}</span></div>
      <div style="margin-bottom:10px;"><strong>Subject:</strong> ${subject}</div>
      <div><strong>Body preview:</strong><div style="max-height:100px;overflow-y:auto;padding:8px;background:var(--gray-50);border:1px solid var(--gray-200);border-radius:var(--radius);margin-top:4px;font-size:12px;white-space:pre-wrap;">${body.slice(0, 300)}${body.length > 300 ? "..." : ""}</div></div>`;
  } else {
    document.getElementById("nc-next-btn").textContent = "Next";
    document.getElementById("nc-next-btn").onclick = function() { ncStep(1); };
  }
}

async function createNewCampaign() {
  const name = document.getElementById("nc-name").value.trim();
  const emailList = [...document.querySelectorAll(".nc-acct-cb:checked")].map(c => c.value);
  const subject = document.getElementById("nc-subject").value.trim();
  const body = document.getElementById("nc-body").value.trim();
  const timeFrom = document.getElementById("nc-time-from").value || "09:00";
  const timeTo = document.getElementById("nc-time-to").value || "17:00";
  const tz = document.getElementById("nc-timezone").value || "Asia/Tbilisi";

  const btn = document.getElementById("nc-next-btn");
  const errEl = document.getElementById("nc-error");
  btn.textContent = "Creating..."; btn.disabled = true;
  errEl.style.display = "none";

  try {
    // Step 1: Create campaign with accounts + schedule + sequence
    const payload = {
      name,
      email_list: emailList,
      campaign_schedule: {
        schedules: [{
          name: "Default",
          timing: { from: timeFrom, to: timeTo },
          days: { 1: true, 2: true, 3: true, 4: true, 5: true },
          timezone: tz
        }]
      },
      sequences: [{
        steps: [{
          type: "email",
          delay: 0,
          variants: [{ subject, body }]
        }]
      }]
    };

    const resp = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await resp.json();
    if (data.error) throw new Error(data.error);

    document.getElementById("modal-overlay")?.remove();
    showMsg(`Campaign "${name}" created on Instantly with ${emailList.length} accounts`);
    await loadCampaigns();
    if (data.id) {
      await selectCampaign(data.id);
      switchTab("template");
    }
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = "block";
    btn.textContent = "Create Campaign"; btn.disabled = false;
  }
}

// ===== SEQUENCE / TEMPLATE EDITOR =====

function populateSequences() {
  if (!selectedCampaign) return;
  const seqs = selectedCampaign.sequences || [];
  const steps = (seqs[0] && seqs[0].steps) ? seqs[0].steps : [];
  campaignSequenceSteps = steps.map(s => ({
    type: s.type || "email",
    wait: s.wait || 0,
    subject: (s.variants && s.variants[0] && s.variants[0].subject) || "",
    body: (s.variants && s.variants[0] && s.variants[0].body) || "",
  }));
  renderSequenceSteps();
}

function renderSequenceSteps() {
  const container = document.getElementById("seq-steps-container");
  const emptyEl = document.getElementById("seq-empty");
  if (!campaignSequenceSteps.length) {
    container.innerHTML = "";
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  // Build template options for dropdown
  const tmplOpts = templates.length
    ? templates.map((t, i) => `<option value="${i}">${t.name || "Untitled"}</option>`).join("")
    : "";

  container.innerHTML = campaignSequenceSteps.map((step, idx) => `
    <div class="seq-step animate-fadeIn">
      <div class="seq-step-header">
        <div>
          <span class="step-num">Step ${idx + 1}</span>
          <span class="step-type" style="margin-left:8px;">${idx === 0 ? "Initial Email" : "Follow-up"}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          ${idx > 0 ? `<label style="font-size:11px;color:var(--gray-500);display:flex;align-items:center;gap:4px;">Wait <input type="number" class="search-input" min="0" max="90" value="${step.wait}" style="width:50px;padding:2px 6px;font-size:11px;" onchange="campaignSequenceSteps[${idx}].wait=+this.value" /> days</label>` : ""}
          <button class="btn" style="font-size:10px;padding:2px 8px;color:var(--error-600);" onclick="removeSequenceStep(${idx})">Remove</button>
        </div>
      </div>
      <div class="seq-step-body">
        <div>
          <label>Subject</label>
          <input type="text" class="search-input" id="seq-subject-${idx}" value="${(step.subject || "").replace(/"/g, '&quot;')}" placeholder="Email subject..." oninput="campaignSequenceSteps[${idx}].subject=this.value">
        </div>
        <div>
          <label>Body</label>
          <textarea class="search-input" id="seq-body-${idx}" rows="6" placeholder="Email body..." oninput="campaignSequenceSteps[${idx}].body=this.value">${step.body || ""}</textarea>
        </div>
        <div class="seq-toolbar">
          <span style="font-size:10px;color:var(--gray-400);font-weight:600;">INSERT:</span>
          <button class="seq-var-btn" onclick="insertSeqVar(${idx},'{{firstName}}')">firstName</button>
          <button class="seq-var-btn" onclick="insertSeqVar(${idx},'{{lastName}}')">lastName</button>
          <button class="seq-var-btn" onclick="insertSeqVar(${idx},'{{email}}')">email</button>
          <button class="seq-var-btn" onclick="insertSeqVar(${idx},'{{company}}')">company</button>
          <button class="seq-var-btn" style="background:var(--primary-50);color:var(--primary-700);" onclick="insertSeqVar(${idx},'{{token}}')">token</button>
          <button class="seq-var-btn" style="background:var(--primary-50);color:var(--primary-700);" onclick="insertSeqVar(${idx},'{{link}}')">link</button>
          <button class="seq-var-btn" style="background:var(--primary-50);color:var(--primary-700);" onclick="insertSeqVar(${idx},'{{promo_link}}')">promo_link</button>
          <button class="seq-var-btn" style="background:var(--primary-50);color:var(--primary-700);" onclick="insertSeqVar(${idx},'{{campaign_tag}}')">campaign_tag</button>
          ${tmplOpts ? `<span style="margin-left:auto;"><select class="search-input" style="font-size:10px;padding:2px 6px;" onchange="loadTemplateIntoStep(${idx}, this.value); this.selectedIndex=0;"><option value="">Load Template...</option>${tmplOpts}</select></span>` : ""}
        </div>
      </div>
    </div>
  `).join("");
}

function addSequenceStep() {
  campaignSequenceSteps.push({ type: "email", wait: campaignSequenceSteps.length ? 3 : 0, subject: "", body: "" });
  renderSequenceSteps();
}

function removeSequenceStep(idx) {
  if (campaignSequenceSteps.length <= 1) {
    if (!confirm("Remove the last step?")) return;
  }
  campaignSequenceSteps.splice(idx, 1);
  renderSequenceSteps();
}

function loadTemplateIntoStep(idx, tmplIdx) {
  if (tmplIdx === "" || tmplIdx === undefined) return;
  const t = templates[+tmplIdx];
  if (!t) return;
  campaignSequenceSteps[idx].subject = t.subject || "";
  campaignSequenceSteps[idx].body = t.body || "";
  renderSequenceSteps();
  showMsg(`Loaded template "${t.name}"`);
}

function insertSeqVar(idx, variable) {
  const bodyEl = document.getElementById(`seq-body-${idx}`);
  if (!bodyEl) return;
  const start = bodyEl.selectionStart;
  const end = bodyEl.selectionEnd;
  const val = bodyEl.value;
  bodyEl.value = val.slice(0, start) + variable + val.slice(end);
  campaignSequenceSteps[idx].body = bodyEl.value;
  bodyEl.focus();
  bodyEl.setSelectionRange(start + variable.length, start + variable.length);
}

async function saveSequences() {
  if (!selectedCampaign) return;
  const btn = document.getElementById("seq-save-btn");
  const status = document.getElementById("seq-save-status");
  btn.disabled = true; btn.textContent = "Saving...";
  status.textContent = "";

  // Collect latest values from DOM
  campaignSequenceSteps.forEach((step, idx) => {
    const subEl = document.getElementById(`seq-subject-${idx}`);
    const bodyEl = document.getElementById(`seq-body-${idx}`);
    if (subEl) step.subject = subEl.value;
    if (bodyEl) step.body = bodyEl.value;
  });

  const sequences = [{
    steps: campaignSequenceSteps.map(s => ({
      type: "email",
      delay: s.wait || 0,
      variants: [{ subject: s.subject, body: s.body }]
    }))
  }];

  try {
    const resp = await fetch(`/api/campaigns/${selectedCampaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sequences })
    });
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    selectedCampaign.sequences = sequences;
    status.textContent = "Saved!";
    status.style.color = "var(--success-600)";
    showMsg("Sequences saved");
  } catch (err) {
    status.textContent = "Error: " + err.message;
    status.style.color = "var(--error-500)";
    showMsg(`Error: ${err.message}`, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Save Sequences";
    setTimeout(() => { status.textContent = ""; }, 3000);
  }
}
