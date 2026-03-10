// ===== CAMPAIGN LEADS MANAGEMENT =====

function showLeadUploadPanel() { document.getElementById("cl-upload-panel").style.display = "block"; document.getElementById("crm-sync-panel").style.display = "none"; }
function hideLeadUploadPanel() { document.getElementById("cl-upload-panel").style.display = "none"; resetLeadUpload(); }

function handleLeadCsvFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    leadCsvData = parseCsv(e.target.result);
    if (!leadCsvData.headers.length) { showMsg("Could not parse CSV", "error"); return; }
    showLeadCsvMapping();
  };
  reader.readAsText(file);
}

function showLeadCsvMapping() {
  document.getElementById("lead-upload-step1").style.display = "none";
  document.getElementById("lead-upload-step2").style.display = "block";
  // Update step indicators
  document.getElementById("lead-step-ind-1").style.borderBottomColor = "var(--success-500)";
  document.getElementById("lead-step-ind-1").style.color = "var(--success-500)";
  document.getElementById("lead-step-ind-1").innerHTML = "&#10003; File Loaded";
  document.getElementById("lead-step-ind-2").style.borderBottomColor = "var(--primary-600)";
  document.getElementById("lead-step-ind-2").style.color = "var(--primary-700)";

  const headers = leadCsvData.headers;
  const emailSelect = document.getElementById("lead-map-email");
  emailSelect.innerHTML = headers.map((h, i) => `<option value="${i}" ${h.toLowerCase().includes("email") ? "selected" : ""}>${h}</option>`).join("");
  const fnameSelect = document.getElementById("lead-map-fname");
  fnameSelect.innerHTML = `<option value="__skip__">-- Skip (don't use) --</option>` + headers.map((h, i) => `<option value="${i}" ${/first.?name/i.test(h) ? "selected" : ""}>${h}</option>`).join("");
  const lnameSelect = document.getElementById("lead-map-lname");
  lnameSelect.innerHTML = `<option value="__skip__">-- Skip (don't use) --</option>` + headers.map((h, i) => `<option value="${i}" ${/last.?name/i.test(h) ? "selected" : ""}>${h}</option>`).join("");
  renderLeadCsvPreview();
}

function renderLeadCsvPreview() {
  const emailCol = parseInt(document.getElementById("lead-map-email").value);
  const fnameVal = document.getElementById("lead-map-fname").value;
  const lnameVal = document.getElementById("lead-map-lname").value;
  const fnameCol = fnameVal === "__skip__" ? null : parseInt(fnameVal);
  const lnameCol = lnameVal === "__skip__" ? null : parseInt(lnameVal);
  const mappedCols = new Set([emailCol]);
  if (fnameCol !== null) mappedCols.add(fnameCol);
  if (lnameCol !== null) mappedCols.add(lnameCol);
  const payloadCols = leadCsvData.headers.map((h, i) => ({ name: h, idx: i })).filter(c => !mappedCols.has(c.idx));

  // Show custom variables info
  const infoEl = document.getElementById("lead-payload-info");
  const listEl = document.getElementById("lead-payload-list");
  if (payloadCols.length > 0) {
    infoEl.style.display = "block";
    listEl.innerHTML = `These columns will be saved as custom variables on each lead: <strong>${payloadCols.map(c => c.name).join(", ")}</strong>. Use them in your email templates like <code>{{${payloadCols[0].name}}}</code>.`;
  } else {
    infoEl.style.display = "none";
  }

  // Header row — friendly names
  const ph = [{name: "Email", cls: "font-weight:600;color:var(--primary-700);"}];
  if (fnameCol !== null) ph.push({name: "First Name", cls: ""});
  if (lnameCol !== null) ph.push({name: "Last Name", cls: ""});
  payloadCols.forEach(c => ph.push({name: c.name, cls: "color:var(--primary-600);font-style:italic;"}));

  document.getElementById("lead-csv-preview-thead").innerHTML = `<tr>${ph.map(h => `<th style="font-size:11px;${h.cls}">${h.name}</th>`).join("")}</tr>`;
  document.getElementById("lead-csv-preview-tbody").innerHTML = leadCsvData.rows.slice(0, 5).map(row => {
    let cells = `<td style="font-weight:600;color:var(--primary-700);">${row[emailCol] || ""}</td>`;
    if (fnameCol !== null) cells += `<td>${row[fnameCol] || ""}</td>`;
    if (lnameCol !== null) cells += `<td>${row[lnameCol] || ""}</td>`;
    payloadCols.forEach(c => { cells += `<td style="font-size:11px;color:var(--primary-600);">${row[c.idx] || ""}</td>`; });
    return `<tr>${cells}</tr>`;
  }).join("");

  const validEmails = leadCsvData.rows.filter(r => r[emailCol]?.includes("@")).length;
  const invalidCount = leadCsvData.rows.length - validEmails;
  let summary = `<strong>${validEmails}</strong> valid leads found`;
  if (invalidCount > 0) summary += ` <span style="color:var(--warning-500);">(${invalidCount} rows skipped — no valid email)</span>`;
  if (payloadCols.length > 0) summary += ` with <strong>${payloadCols.length}</strong> custom variable${payloadCols.length > 1 ? "s" : ""}`;
  document.getElementById("lead-csv-summary").innerHTML = summary;
}

async function startLeadUpload() {
  if (!selectedCampaign) { showMsg("No campaign selected", "error"); return; }
  // Update step indicators
  document.getElementById("lead-step-ind-2").style.borderBottomColor = "var(--success-500)";
  document.getElementById("lead-step-ind-2").style.color = "var(--success-500)";
  document.getElementById("lead-step-ind-2").innerHTML = "&#10003; Mapped";
  document.getElementById("lead-step-ind-3").style.borderBottomColor = "var(--primary-600)";
  document.getElementById("lead-step-ind-3").style.color = "var(--primary-700)";

  const emailCol = parseInt(document.getElementById("lead-map-email").value);
  const fnameVal = document.getElementById("lead-map-fname").value;
  const lnameVal = document.getElementById("lead-map-lname").value;
  const fnameCol = fnameVal === "__skip__" ? null : parseInt(fnameVal);
  const lnameCol = lnameVal === "__skip__" ? null : parseInt(lnameVal);
  const mappedCols = new Set([emailCol]);
  if (fnameCol !== null) mappedCols.add(fnameCol);
  if (lnameCol !== null) mappedCols.add(lnameCol);
  const payloadCols = leadCsvData.headers.map((h, i) => ({ name: h, idx: i })).filter(c => !mappedCols.has(c.idx));

  const leads = leadCsvData.rows.filter(r => r[emailCol]?.includes("@")).map(row => {
    const lead = { email: row[emailCol].trim().toLowerCase(), campaign: selectedCampaign.id };
    if (fnameCol !== null && row[fnameCol]) lead.first_name = row[fnameCol].trim();
    if (lnameCol !== null && row[lnameCol]) lead.last_name = row[lnameCol].trim();
    const payload = {};
    for (const pc of payloadCols) {
      const val = row[pc.idx]?.trim();
      if (val !== undefined && val !== "") {
        if (val.toLowerCase() === "true") payload[pc.name] = true;
        else if (val.toLowerCase() === "false") payload[pc.name] = false;
        else if (val.toLowerCase() === "null") payload[pc.name] = null;
        else if (!isNaN(val) && val !== "") payload[pc.name] = Number(val);
        else payload[pc.name] = val;
      }
    }
    if (Object.keys(payload).length > 0) lead.payload = payload;
    return lead;
  });
  if (!leads.length) { showMsg("No valid leads to upload", "error"); return; }

  document.getElementById("lead-upload-btn").disabled = true;
  const progressEl = document.getElementById("lead-upload-progress");
  const progressBar = document.getElementById("lead-upload-progress-bar");
  const progressText = document.getElementById("lead-upload-progress-text");
  const resultEl = document.getElementById("lead-upload-result");
  progressEl.style.display = "block";
  progressBar.style.width = "0%";
  resultEl.innerHTML = "";
  let success = 0, failed = 0, errors = [];

  for (let i = 0; i < leads.length; i++) {
    try {
      const resp = await fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(leads[i]) });
      const data = await resp.json();
      if (data.error) throw new Error(data.error);
      success++;
    } catch (err) {
      failed++;
      if (errors.length < 5) errors.push(`${leads[i].email}: ${err.message}`);
    }
    const pct = ((i + 1) / leads.length * 100).toFixed(0);
    progressBar.style.width = pct + "%";
    progressText.textContent = `Uploading... ${i + 1}/${leads.length} (${pct}%)`;
    if (i < leads.length - 1) await new Promise(r => setTimeout(r, 100));
  }

  progressText.textContent = `Done: ${success} succeeded, ${failed} failed`;
  progressText.style.color = failed === 0 ? "#027A48" : "#B42318";
  document.getElementById("lead-step-ind-3").style.borderBottomColor = failed === 0 ? "var(--success-500)" : "var(--warning-500)";
  document.getElementById("lead-step-ind-3").style.color = failed === 0 ? "var(--success-500)" : "var(--warning-500)";
  document.getElementById("lead-step-ind-3").innerHTML = failed === 0 ? "&#10003; Done" : "&#9888; Done";
  resultEl.innerHTML = errors.length > 0 ? `<div style="color:#B42318;">${errors.map(e => `<div>${e}</div>`).join("")}${failed > 5 ? `<div>...and ${failed - 5} more</div>` : ""}</div>` : "";
  document.getElementById("lead-upload-btn").disabled = false;
  if (success > 0) loadCampaignLeads();
}

function resetLeadUpload() {
  leadCsvData = { headers: [], rows: [] };
  document.getElementById("lead-csv-file").value = "";
  document.getElementById("lead-upload-step1").style.display = "block";
  document.getElementById("lead-upload-step2").style.display = "none";
  document.getElementById("lead-upload-progress").style.display = "none";
  // Reset step indicators
  document.getElementById("lead-step-ind-1").style.borderBottomColor = "var(--primary-600)";
  document.getElementById("lead-step-ind-1").style.color = "var(--primary-700)";
  document.getElementById("lead-step-ind-1").innerHTML = "1. Choose File";
  document.getElementById("lead-step-ind-2").style.borderBottomColor = "var(--gray-200)";
  document.getElementById("lead-step-ind-2").style.color = "var(--gray-400)";
  document.getElementById("lead-step-ind-2").innerHTML = "2. Map Columns";
  document.getElementById("lead-step-ind-3").style.borderBottomColor = "var(--gray-200)";
  document.getElementById("lead-step-ind-3").style.color = "var(--gray-400)";
  document.getElementById("lead-step-ind-3").innerHTML = "3. Upload";
}

// --- Load leads for the selected campaign ---
async function loadCampaignLeads() {
  if (!selectedCampaign) return;
  document.getElementById("cl-loading").style.display = "block";
  document.getElementById("cl-empty").style.display = "none";
  document.getElementById("cl-tbody").innerHTML = "";

  try {
    let allLeads = [];
    let cursor = undefined;
    // Paginate through all leads
    for (let page = 0; page < 20; page++) {
      const body = { campaign_id: selectedCampaign.id, limit: 100 };
      if (cursor) body.starting_after = cursor;
      const resp = await fetch("/api/leads/list", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await resp.json();
      if (data.error) throw new Error(data.error);
      const items = data.items || [];
      allLeads = allLeads.concat(items);
      if (!data.next_starting_after || items.length < 100) break;
      cursor = data.next_starting_after;
    }
    campaignLeads = allLeads;
    campaignLeadsFiltered = allLeads;
    renderCampaignLeadsTable();
  } catch (err) {
    showMsg("Failed to load leads: " + err.message, "error");
  } finally {
    document.getElementById("cl-loading").style.display = "none";
  }
}

function filterCampaignLeads() {
  const q = document.getElementById("cl-search").value.toLowerCase();
  campaignLeadsFiltered = q ? campaignLeads.filter(l => (l.email || "").toLowerCase().includes(q) || (l.first_name || "").toLowerCase().includes(q) || (l.last_name || "").toLowerCase().includes(q)) : campaignLeads;
  renderCampaignLeadsTable();
}

function renderCampaignLeadsTable() {
  const leads = campaignLeadsFiltered;
  document.getElementById("cl-count").textContent = leads.length ? `${leads.length} lead${leads.length !== 1 ? "s" : ""}` : "";

  if (!leads.length) {
    document.getElementById("cl-empty").style.display = "block";
    document.getElementById("cl-table-wrap").style.display = "none";
    document.getElementById("cl-thead").innerHTML = "";
    document.getElementById("cl-tbody").innerHTML = "";
    return;
  }
  document.getElementById("cl-empty").style.display = "none";
  document.getElementById("cl-table-wrap").style.display = "block";

  // Collect all custom variable keys across leads
  const varKeys = new Set();
  leads.forEach(l => {
    if (l.custom_variables) Object.keys(l.custom_variables).forEach(k => varKeys.add(k));
    if (l.payload) Object.keys(l.payload).forEach(k => varKeys.add(k));
  });
  const varKeysArr = [...varKeys].slice(0, 5);

  document.getElementById("cl-thead").innerHTML = `<tr>
    <th>Email</th>
    <th>Name</th>
    <th>Status</th>
    ${varKeysArr.map(k => `<th style="font-size:10px;color:var(--primary-600);font-style:italic;" title="Custom variable: ${k}">${k}</th>`).join("")}
    <th style="width:80px;text-align:right;">Actions</th>
  </tr>`;

  document.getElementById("cl-tbody").innerHTML = leads.map((l, i) => {
    const vars = l.custom_variables || l.payload || {};
    const sColor = leadStatusColor(l.lead_status ?? l.status ?? 0);
    const sLabel = leadStatusLabel(l.lead_status ?? l.status ?? 0);
    const fullName = [l.first_name, l.last_name].filter(Boolean).join(" ");
    return `<tr>
      <td>
        <div style="font-weight:600;color:var(--primary-700);font-size:12px;">${l.email || ""}</div>
      </td>
      <td style="color:var(--gray-600);">${fullName || '<span style="color:var(--gray-300);">—</span>'}</td>
      <td>
        <span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:${sColor};">
          <span style="width:6px;height:6px;border-radius:50%;background:${sColor};display:inline-block;"></span>
          ${sLabel}
        </span>
      </td>
      ${varKeysArr.map(k => {
        const val = vars[k];
        const isLink = typeof val === "string" && (val.startsWith("http://") || val.startsWith("https://"));
        return `<td style="font-size:11px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${String(val ?? "")}">
          ${isLink ? `<a href="${val}" target="_blank" style="color:var(--primary-600);">${val}</a>` : (val ?? '<span style="color:var(--gray-300);">—</span>')}
        </td>`;
      }).join("")}
      <td style="white-space:nowrap;text-align:right;">
        <button class="btn" style="font-size:10px;padding:3px 8px;" onclick="editLead(${i})" title="Edit lead variables">Edit</button>
        <button class="btn" style="font-size:10px;padding:3px 8px;color:var(--error-600);" onclick="deleteLead(${i})" title="Delete this lead">Del</button>
      </td>
    </tr>`;
  }).join("");
}

// --- Edit a lead ---
function editLead(idx) {
  editingLead = campaignLeadsFiltered[idx];
  if (!editingLead) return;
  const panel = document.getElementById("cl-edit-panel");
  panel.style.display = "block";
  const vars = editingLead.custom_variables || editingLead.payload || {};
  const varKeys = Object.keys(vars);
  let html = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">
    <div><label style="display:block;margin-bottom:2px;">Email</label><input class="search-input" style="width:100%;" value="${editingLead.email || ""}" disabled></div>
    <div><label style="display:block;margin-bottom:2px;">Status</label><span style="font-size:12px;color:${leadStatusColor(editingLead.lead_status ?? editingLead.status ?? 0)};font-weight:600;">${leadStatusLabel(editingLead.lead_status ?? editingLead.status ?? 0)}</span></div>
  </div>`;
  if (varKeys.length > 0) {
    html += `<h3 style="margin-top:10px;margin-bottom:6px;font-size:12px;">Custom Variables</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
      ${varKeys.map(k => `<div>
        <label style="display:block;margin-bottom:2px;font-size:11px;color:#667085;">${k}</label>
        <input class="search-input cl-edit-var" data-key="${k}" style="width:100%;font-size:12px;" value="${vars[k] ?? ""}">
      </div>`).join("")}
    </div>`;
  }
  html += `<div style="margin-top:8px;">
    <label style="display:block;margin-bottom:2px;font-size:11px;color:#667085;">Add new variable</label>
    <div style="display:flex;gap:6px;">
      <input class="search-input" id="cl-new-var-key" placeholder="Key" style="width:120px;font-size:12px;">
      <input class="search-input" id="cl-new-var-val" placeholder="Value" style="flex:1;font-size:12px;">
    </div>
  </div>`;
  document.getElementById("cl-edit-fields").innerHTML = html;
}

function hideEditLead() {
  document.getElementById("cl-edit-panel").style.display = "none";
  editingLead = null;
}

async function saveEditLead() {
  if (!editingLead || !editingLead.id) { showMsg("No lead selected", "error"); return; }
  const vars = {};
  document.querySelectorAll(".cl-edit-var").forEach(inp => { vars[inp.dataset.key] = inp.value; });
  const newKey = document.getElementById("cl-new-var-key").value.trim();
  const newVal = document.getElementById("cl-new-var-val").value.trim();
  if (newKey) vars[newKey] = newVal;

  try {
    const resp = await fetch(`/api/leads/${editingLead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ custom_variables: vars }),
    });
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    showMsg("Lead updated", "success");
    hideEditLead();
    loadCampaignLeads();
  } catch (err) {
    showMsg("Failed to update: " + err.message, "error");
  }
}

// --- Delete lead(s) ---
async function deleteLead(idx) {
  const lead = campaignLeadsFiltered[idx];
  if (!lead?.id) { showMsg("No lead ID", "error"); return; }
  if (!confirm(`Delete ${lead.email}?`)) return;
  try {
    const resp = await fetch("/api/leads", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delete_list: [lead.id] }),
    });
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    showMsg("Lead deleted", "success");
    loadCampaignLeads();
  } catch (err) {
    showMsg("Failed to delete: " + err.message, "error");
  }
}

async function clearAllLeads() {
  if (!selectedCampaign || !campaignLeads.length) { showMsg("No leads to clear", "error"); return; }
  if (!confirm(`Delete all ${campaignLeads.length} leads from "${selectedCampaign.name}"? This cannot be undone.`)) return;

  const ids = campaignLeads.map(l => l.id).filter(Boolean);
  if (!ids.length) { showMsg("No lead IDs found", "error"); return; }

  // Delete in batches of 100
  let deleted = 0, failed = 0;
  showMsg(`Deleting ${ids.length} leads...`, "info");
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    try {
      const resp = await fetch("/api/leads", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delete_list: batch }),
      });
      if (resp.ok) deleted += batch.length;
      else failed += batch.length;
    } catch { failed += batch.length; }
  }
  showMsg(`Cleared ${deleted} leads` + (failed ? `, ${failed} failed` : ""), failed ? "error" : "success");
  loadCampaignLeads();
}

// ===== CRM SYNC PANEL =====

function showCrmSyncPanel() {
  document.getElementById("crm-sync-panel").style.display = "block";
  document.getElementById("cl-upload-panel").style.display = "none";
  selectedCrmGroupIds.clear();
  document.getElementById("crm-sync-status").style.display = "none";
  loadCrmGroups();
}
function hideCrmSyncPanel() {
  document.getElementById("crm-sync-panel").style.display = "none";
  document.getElementById("crm-sync-status").style.display = "none";
}

async function loadCrmGroups() {
  const listEl = document.getElementById("crm-group-list");
  const loadEl = document.getElementById("crm-group-loading");
  listEl.innerHTML = "";
  loadEl.style.display = "block";
  try {
    const resp = await fetch("/api/crm/groups");
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    crmGroups = data;
    loadEl.style.display = "none";
    renderCrmGroupList();
  } catch (err) {
    loadEl.style.display = "none";
    listEl.innerHTML = `<div style="padding:12px;color:var(--error-500);font-size:12px;">Error: ${err.message}</div>`;
  }
}

function filterCrmGroups() { renderCrmGroupList(); }

function renderCrmGroupList() {
  const search = (document.getElementById("crm-group-search")?.value || "").toLowerCase();
  const filtered = crmGroups.filter(g => g.name.toLowerCase().includes(search));
  const listEl = document.getElementById("crm-group-list");
  if (!filtered.length) {
    listEl.innerHTML = `<div style="padding:16px;color:var(--gray-500);font-size:12px;text-align:center;">No groups found</div>`;
    return;
  }
  listEl.innerHTML = `
    <label style="display:flex;align-items:center;gap:8px;padding:8px 14px;border-bottom:2px solid var(--gray-200);cursor:pointer;font-size:12px;font-weight:600;color:var(--gray-500);">
      <input type="checkbox" onchange="toggleAllCrmGroups(this.checked)" ${selectedCrmGroupIds.size === crmGroups.length ? 'checked' : ''}>
      Select All (${crmGroups.length} groups)
    </label>
  ` + filtered.map(g => `
    <label style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--gray-100);cursor:pointer;font-size:13px;transition:background 0.15s ease;"
         onmouseenter="this.style.background='var(--gray-25)'" onmouseleave="this.style.background=''">
      <input type="checkbox" value="${g.id}" onchange="toggleCrmGroupSelect(${g.id}, this.checked)" ${selectedCrmGroupIds.has(g.id) ? 'checked' : ''}>
      <div style="width:10px;height:10px;border-radius:50%;background:${g.color || 'var(--gray-400)'};flex-shrink:0;"></div>
      <div style="flex:1;min-width:0;">
        <div style="font-weight:600;color:var(--gray-900);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${g.name}</div>
        <div style="font-size:11px;color:var(--gray-500);margin-top:1px;">${g.userCount} users${g.dynamic ? ' &middot; Dynamic' : ''}</div>
      </div>
    </label>
  `).join("");
  updateCrmSyncBtn();
}

function toggleCrmGroupSelect(id, checked) {
  if (checked) selectedCrmGroupIds.add(id);
  else selectedCrmGroupIds.delete(id);
  updateCrmSyncBtn();
}

function toggleAllCrmGroups(checked) {
  if (checked) crmGroups.forEach(g => selectedCrmGroupIds.add(g.id));
  else selectedCrmGroupIds.clear();
  renderCrmGroupList();
}

function updateCrmSyncBtn() {
  const btn = document.getElementById("crm-sync-selected-btn");
  const count = selectedCrmGroupIds.size;
  btn.disabled = count === 0 || crmSyncing;
  btn.textContent = count > 0 ? `Sync ${count} Group${count > 1 ? 's' : ''}` : 'Sync Selected';
}

async function syncSelectedCrmGroups() {
  if (crmSyncing || !selectedCampaign || !selectedCrmGroupIds.size) return;
  crmSyncing = true;
  updateCrmSyncBtn();

  const groups = crmGroups.filter(g => selectedCrmGroupIds.has(g.id));
  const statusEl = document.getElementById("crm-sync-status");
  const statusText = document.getElementById("crm-sync-status-text");
  const bar = document.getElementById("crm-sync-bar");
  const resultEl = document.getElementById("crm-sync-result");
  statusEl.style.display = "block";
  resultEl.innerHTML = "";
  bar.style.width = "0%";

  let totalOk = 0, totalFail = 0, totalUsers = 0;

  try {
    // Phase 1: Fetch all users from selected groups
    statusText.textContent = `Fetching users from ${groups.length} group${groups.length > 1 ? 's' : ''}...`;
    let allUsers = [];
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      statusText.textContent = `Fetching "${g.name}" (${gi + 1}/${groups.length})...`;
      bar.style.width = Math.round(((gi + 1) / groups.length) * 30) + "%";
      try {
        const resp = await fetch(`/api/crm/groups/${g.id}/users`);
        const data = await resp.json();
        if (data.error) throw new Error(data.error);
        const users = (data || []).filter(u => u.email);
        allUsers = allUsers.concat(users.map(u => ({ email: u.email, first_name: u.nickname || "", username: u.username || "", group: g.name })));
      } catch (err) {
        resultEl.innerHTML += `<div style="color:var(--error-500);font-size:11px;">Failed to fetch "${g.name}": ${err.message}</div>`;
      }
    }

    // Deduplicate by email
    const seen = new Set();
    const uniqueUsers = [];
    for (const u of allUsers) {
      const key = u.email.toLowerCase();
      if (!seen.has(key)) { seen.add(key); uniqueUsers.push(u); }
    }
    totalUsers = uniqueUsers.length;

    if (!totalUsers) {
      statusText.textContent = "No users with emails found in selected groups";
      bar.style.width = "100%";
      crmSyncing = false;
      updateCrmSyncBtn();
      return;
    }

    // Phase 2: Sync leads
    statusText.textContent = `Syncing ${totalUsers} leads to campaign...`;
    for (let i = 0; i < totalUsers; i++) {
      const u = uniqueUsers[i];
      const pct = 30 + Math.round(((i + 1) / totalUsers) * 70);
      statusText.textContent = `Syncing ${i + 1}/${totalUsers} leads...`;
      bar.style.width = pct + "%";
      try {
        const r = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: u.email, first_name: u.first_name, campaign: selectedCampaign.id,
            ...(u.username ? { payload: { username: u.username, link: `https://mybc.game/?ref=${u.username}` } } : {})
          }),
        });
        if (r.ok) totalOk++; else totalFail++;
      } catch { totalFail++; }
      if (i < totalUsers - 1 && i % 5 === 4) await new Promise(r => setTimeout(r, 50));
    }

    statusText.textContent = "Sync complete!";
    bar.style.width = "100%";
    resultEl.innerHTML = `<span style="color:#12B76A;font-weight:600;">${totalOk} leads synced</span>` +
      (totalFail ? ` &middot; <span style="color:#F04438;">${totalFail} failed</span>` : "") +
      ` &middot; from ${groups.length} group${groups.length > 1 ? 's' : ''}`;
    selectedCrmGroupIds.clear();
    renderCrmGroupList();
    loadCampaignLeads();
  } catch (err) {
    console.error("CRM sync error:", err);
    statusText.textContent = "Sync failed: " + err.message;
  } finally {
    crmSyncing = false;
    updateCrmSyncBtn();
  }
}

// ===== LEAD LOOKUP PAGE =====

function buildCampaignNameMap() {
  campaignNameMap = {};
  for (const c of campaigns) {
    campaignNameMap[c.id] = c.name || "(unnamed)";
  }
}

function saveLeadToLog(email, campaignEntries) {
  leadSearchLog = leadSearchLog.filter(e => e.email !== email);
  leadSearchLog.unshift({
    email,
    timestamp: new Date().toISOString(),
    firstName: campaignEntries[0]?.first_name || campaignEntries[0]?.payload?.firstName || "",
    status: campaignEntries[0]?.status,
    campaignCount: campaignEntries.length,
    totalOpens: campaignEntries.reduce((s, l) => s + (l.email_open_count || 0), 0),
    totalClicks: campaignEntries.reduce((s, l) => s + (l.email_click_count || 0), 0),
    totalReplies: campaignEntries.reduce((s, l) => s + (l.email_reply_count || 0), 0),
    campaigns: campaignEntries.map(l => ({
      id: l.campaign,
      name: campaignNameMap[l.campaign] || l.campaign,
      status: l.status,
      payload: l.payload,
      opens: l.email_open_count || 0,
      clicks: l.email_click_count || 0,
      replies: l.email_reply_count || 0,
    })),
    entries: campaignEntries,
  });
  if (leadSearchLog.length > 50) leadSearchLog.pop();
  localStorage.setItem("instantly_lead_log", JSON.stringify(leadSearchLog));
  renderLeadRecent();
}

function renderLeadRecent() {
  const el = document.getElementById("lead-recent");
  const countEl = document.getElementById("lead-recent-count");
  if (!leadSearchLog.length) {
    el.innerHTML = `<div style="color:#667085;font-size:12px;text-align:center;padding:24px 12px;">No lookups yet</div>`;
    countEl.textContent = "";
    return;
  }
  countEl.textContent = `${leadSearchLog.length} lead(s)`;

  el.innerHTML = leadSearchLog.map((log, i) => {
    const timeAgo = formatTimeAgo(log.timestamp);
    const name = log.firstName || "";
    const campCount = log.campaignCount || 0;
    const meta = [name, `${campCount} camp${campCount !== 1 ? "s" : ""}`, timeAgo].filter(Boolean).join(" \u00b7 ");

    let dotColor = "#D0D5DD";
    if (log.totalReplies > 0) dotColor = "#12B76A";
    else if (log.totalOpens > 0) dotColor = "#7F56D9";

    return `<div class="lead-recent-item${i === activeLeadIdx ? " active" : ""}" onclick="loadRecentLead(${i})">
      <div style="flex:1;min-width:0;">
        <div class="lead-recent-email">${log.email}</div>
        <div class="lead-recent-meta">${meta}</div>
      </div>
      <div class="lead-recent-dot" style="background:${dotColor};" title="${log.totalReplies > 0 ? "Replied" : log.totalOpens > 0 ? "Opened" : "No activity"}"></div>
    </div>`;
  }).join("");
}

function loadRecentLead(idx) {
  const log = leadSearchLog[idx];
  if (!log) return;
  activeLeadIdx = idx;
  renderLeadRecent();
  document.getElementById("lead-search").value = log.email;

  if (log.entries?.length) {
    buildCampaignNameMap();
    renderLeadResults(log.email, log.entries);
    document.getElementById("lead-search-status").textContent =
      `Found in ${log.entries.length} campaign(s)`;
  } else {
    searchLead();
  }
}

async function searchLead() {
  const email = document.getElementById("lead-search").value.trim().toLowerCase();
  if (!email) { showMsg("Enter an email address", "error"); return; }

  document.getElementById("lead-search-status").textContent = "Searching...";
  document.getElementById("lead-results").style.display = "none";
  document.getElementById("lead-empty").style.display = "none";

  // Ensure campaigns are loaded for name mapping
  if (!campaigns.length) {
    try {
      campaigns = await fetch("/api/campaigns").then(r => r.json());
    } catch {}
  }
  buildCampaignNameMap();

  try {
    // Fetch all lead records for this email across all campaigns
    const resp = await fetch("/api/leads/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ search: email, limit: 100 }),
    });
    const data = await resp.json();
    if (data.error) throw new Error(data.error);

    const items = data.items || [];

    if (!items.length) {
      document.getElementById("lead-search-status").textContent = "No results found";
      document.getElementById("lead-empty").style.display = "block";
      document.getElementById("lead-empty").innerHTML = `
        <div style="font-size:32px;margin-bottom:8px;">X</div>
        <div style="font-size:14px;font-weight:600;">No lead found for "${email}"</div>
        <div style="font-size:12px;margin-top:4px;color:#667085;">This email hasn't been added to any campaign yet.</div>
      `;
      return;
    }

    // Group by campaign — one entry per campaign (pick the most recent/most data)
    const byCampaign = {};
    for (const lead of items) {
      const cid = lead.campaign;
      if (!byCampaign[cid] || (lead.email_open_count > (byCampaign[cid].email_open_count || 0))) {
        byCampaign[cid] = lead;
      }
    }

    const campaignEntries = Object.values(byCampaign);

    // Save to log and render
    saveLeadToLog(email, campaignEntries);
    activeLeadIdx = 0;
    renderLeadRecent();
    renderLeadResults(email, campaignEntries);
    document.getElementById("lead-search-status").textContent =
      `Found in ${campaignEntries.length} campaign(s)`;

  } catch (err) {
    document.getElementById("lead-search-status").textContent = `Error: ${err.message}`;
    showMsg(`Search error: ${err.message}`, "error");
  }
}

function renderLeadResults(email, campaignEntries) {
  document.getElementById("lead-results").style.display = "block";
  document.getElementById("lead-empty").style.display = "none";

  // Lead info from first entry
  const first = campaignEntries[0];
  const firstName = first.first_name || first.payload?.firstName || "";
  const lastName = first.payload?.lastName || "";

  document.getElementById("lead-email").textContent = email;
  document.getElementById("lead-name").textContent =
    (firstName || lastName) ? `${firstName} ${lastName}`.trim() : "";

  // Badges
  const totalOpens = campaignEntries.reduce((s, l) => s + (l.email_open_count || 0), 0);
  const totalClicks = campaignEntries.reduce((s, l) => s + (l.email_click_count || 0), 0);
  const totalReplies = campaignEntries.reduce((s, l) => s + (l.email_reply_count || 0), 0);
  const hasMulti = campaignEntries.length > 1;

  let badges = "";
  if (hasMulti) {
    badges += `<span style="padding:3px 10px;border-radius:10px;font-size:11px;font-weight:600;background:#FFFAEB;color:#B54708;">In ${campaignEntries.length} campaigns</span>`;
  }
  if (totalReplies > 0) {
    badges += `<span style="padding:3px 10px;border-radius:10px;font-size:11px;font-weight:600;background:#ECFDF3;color:#027A48;">Replied</span>`;
  }
  if (totalOpens > 0 && totalReplies === 0) {
    badges += `<span style="padding:3px 10px;border-radius:10px;font-size:11px;font-weight:600;background:#F9F5FF;color:#6941C6;">Opened</span>`;
  }
  document.getElementById("lead-badges").innerHTML = badges;

  // Stats
  document.getElementById("lead-stats").innerHTML = [
    { label: "Campaigns", value: campaignEntries.length, color: "#7F56D9" },
    { label: "Total Opens", value: totalOpens, color: "#12B76A" },
    { label: "Total Clicks", value: totalClicks, color: "#7F56D9" },
    { label: "Total Replies", value: totalReplies, color: "#0E7090" },
  ].map(m => `
    <div class="acct-summary-card">
      <div class="acct-summary-value" style="color:${m.color};">${m.value}</div>
      <div class="acct-summary-label">${m.label}</div>
    </div>
  `).join("");

  // Campaign cards
  let html = "";
  for (const lead of campaignEntries) {
    const campName = campaignNameMap[lead.campaign] || lead.campaign;
    const campObj = campaigns.find(c => c.id === lead.campaign);
    const campStatus = campObj ? campObj.status : "?";
    const payload = lead.payload || {};
    const payloadKeys = Object.keys(payload).filter(k => k !== "email");

    const lastContact = lead.timestamp_last_contact
      ? new Date(lead.timestamp_last_contact).toLocaleString()
      : "Never";
    const lastOpen = lead.timestamp_last_open
      ? new Date(lead.timestamp_last_open).toLocaleString()
      : "Never";

    // Step info
    const lastStep = lead.status_summary?.lastStep;
    const stepInfo = lastStep
      ? `Step ${parseInt(lastStep.stepID?.split("_")[0] || 0) + 1} — sent from ${lastStep.from || "?"}`
      : "No steps executed";

    html += `<div class="panel" style="margin-bottom:10px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
        <span class="status status-${campStatus}" style="font-size:10px;">${statusLabel(campStatus)}</span>
        <span style="font-size:14px;font-weight:700;">${campName}</span>
        <div style="flex:1;"></div>
        <span style="font-size:11px;color:${leadStatusColor(lead.status)};font-weight:600;">${leadStatusLabel(lead.status)}</span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
        <div style="background:#F9FAFB;padding:8px;border-radius:6px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#027A48;">${lead.email_open_count || 0}</div>
          <div style="font-size:10px;color:#667085;">Opens</div>
        </div>
        <div style="background:#F9FAFB;padding:8px;border-radius:6px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#7F56D9;">${lead.email_click_count || 0}</div>
          <div style="font-size:10px;color:#667085;">Clicks</div>
        </div>
        <div style="background:#F9FAFB;padding:8px;border-radius:6px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#0E7090;">${lead.email_reply_count || 0}</div>
          <div style="font-size:10px;color:#667085;">Replies</div>
        </div>
      </div>

      <div style="font-size:12px;color:#475467;margin-bottom:6px;">
        <div style="margin-bottom:2px;"><strong>Last Contact:</strong> ${lastContact}</div>
        <div style="margin-bottom:2px;"><strong>Last Open:</strong> ${lastOpen}</div>
        <div style="margin-bottom:2px;"><strong>Progress:</strong> ${stepInfo}</div>
      </div>`;

    // Show payload (offer data) if any
    if (payloadKeys.length > 0) {
      html += `<div style="margin-top:8px;padding:8px 10px;background:#F9F5FF;border:1px solid #E9D7FE;border-radius:6px;">
        <div style="font-size:11px;font-weight:600;color:#6941C6;margin-bottom:4px;">Offer / Variables Sent</div>
        <div style="display:grid;grid-template-columns:auto 1fr;gap:2px 12px;font-size:12px;">
          ${payloadKeys.map(k => {
            const val = payload[k];
            const isLink = typeof val === "string" && (val.startsWith("http://") || val.startsWith("https://"));
            return `<span style="color:#667085;font-weight:500;">${k}</span>
              <span style="font-weight:600;word-break:break-all;">${isLink ? `<a href="${val}" target="_blank" style="color:#6941C6;">${val}</a>` : val}</span>`;
          }).join("")}
        </div>
      </div>`;
    }

    html += `</div>`;
  }

  document.getElementById("lead-campaigns").innerHTML = html;
}
