// ===== TOKEN HUB MODULE =====

// --- Activity Log ---
function logTokenActivity(type, message) {
  tokenActivityLog.unshift({ type, message, timestamp: new Date().toISOString() });
  if (tokenActivityLog.length > 200) tokenActivityLog = tokenActivityLog.slice(0, 200);
  persistTokenActivity();
}

// --- Initialization ---
async function initTokenHub() {
  tokenHubLoaded = true;
  updateTokenMetrics();
  renderTokenAssignments();
  renderTokenActivityLog();
  populateThSyncCampaigns();
  loadCrmUsers();
  // Sync link template fields
  const tpl = document.getElementById("th-link-template");
  const tplFull = document.getElementById("th-link-template-full");
  if (tpl && tplFull) {
    tplFull.value = tpl.value;
    tpl.addEventListener("input", () => { tplFull.value = tpl.value; });
    tplFull.addEventListener("input", () => { tpl.value = tplFull.value; });
  }
}

// --- CRM Users ---
async function loadCrmUsers() {
  const dot = document.getElementById("th-crm-dot");
  const status = document.getElementById("th-crm-status");
  const loading = document.getElementById("th-crm-loading");
  dot.style.background = "var(--warn-500)";
  status.textContent = "Connecting...";
  if (loading) loading.style.display = "block";

  try {
    // Step 1: Load groups first (fast) to confirm CRM is reachable
    const groupResp = await fetch("/api/crm/groups");
    const groups = await groupResp.json();
    if (groups.error) throw new Error(groups.error);

    dot.style.background = "var(--success-500)";
    status.textContent = "Connected — loading users...";

    // Populate group filter immediately
    const sel = document.getElementById("th-crm-group-filter");
    if (sel) {
      sel.innerHTML = `<option value="all">All Users</option>` +
        (Array.isArray(groups) ? groups.filter(g => g.userCount > 0) : []).map(g =>
          `<option value="${g.id}">${g.name} (${g.userCount})</option>`
        ).join("");
    }
    const grpPicker = document.getElementById("th-crm-group");
    if (grpPicker) {
      grpPicker.innerHTML = `<option value="">-- Select Group --</option>` +
        (Array.isArray(groups) ? groups : []).map(g => `<option value="${g.id}">${g.name} (${g.userCount})</option>`).join("");
    }

    // Step 2: Load all users (may take a few seconds)
    const resp = await fetch("/api/crm/users");
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    crmUsersData = Array.isArray(data) ? data : [];
    crmUsersFiltered = crmUsersData;
    status.textContent = `Connected — ${crmUsersData.length} users`;
    const totalEl = document.getElementById("th-total-users");
    if (totalEl) totalEl.textContent = crmUsersData.length;

    // Enrich tokenAssignments with CRM data
    const crmMap = new Map(crmUsersData.map(u => [(u.email||"").toLowerCase(), u]));
    tokenAssignments.forEach(a => {
      const crm = crmMap.get((a.email||"").toLowerCase());
      if (crm) {
        a.username = crm.username || a.username;
        a.nickname = crm.nickname || a.nickname;
        a.country = crm.country || "";
        a.balanceInUsd = crm.balanceInUsd;
        a.totalDeposit = crm.totalDeposit;
        a.totalWithdrawal = crm.totalWithdrawal;
      }
    });
    if (tokenAssignments.length) persistTokenAssignments();

    // Update group filter count
    if (sel) {
      const allOpt = sel.querySelector('option[value="all"]');
      if (allOpt) allOpt.textContent = `All Users (${crmUsersData.length})`;
    }

    renderCrmUsersTable();
    logTokenActivity("match", `CRM connected: ${crmUsersData.length} users loaded`);
  } catch (err) {
    dot.style.background = "var(--error-500)";
    status.textContent = "Error: " + err.message;
    console.error("CRM load error:", err);
  } finally {
    if (loading) loading.style.display = "none";
  }
}

function onThCampaignChange() {
  const sel = document.getElementById("th-sync-campaign");
  if (sel.value) logTokenActivity("match", `Target campaign set: ${sel.options[sel.selectedIndex].text}`);
}

async function filterCrmUsersByGroup() {
  const groupId = document.getElementById("th-crm-group-filter").value;
  if (groupId === "all") {
    crmUsersFiltered = crmUsersData;
  } else {
    try {
      const resp = await fetch(`/api/crm/groups/${groupId}/users`);
      const users = await resp.json();
      if (users.error) throw new Error(users.error);
      const groupEmails = new Set(users.map(u => u.email.toLowerCase()));
      crmUsersFiltered = crmUsersData.filter(u => groupEmails.has(u.email.toLowerCase()));
    } catch (err) {
      showMsg("Group filter failed: " + err.message, "error");
      crmUsersFiltered = crmUsersData;
    }
  }
  renderCrmUsersTable();
}

function renderCrmUsersTable() {
  const search = (document.getElementById("th-crm-search")?.value || "").toLowerCase();
  let users = crmUsersFiltered;
  if (search) {
    users = users.filter(u =>
      (u.email || "").toLowerCase().includes(search) ||
      (u.nickname || "").toLowerCase().includes(search) ||
      (u.country || "").toLowerCase().includes(search) ||
      (u.username || "").toLowerCase().includes(search)
    );
  }

  const totalEl = document.getElementById("th-crm-total");
  if (totalEl) totalEl.textContent = `(${users.length})`;

  const tbody = document.getElementById("th-crm-tbody");
  if (!tbody) return;
  if (!users.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--gray-400);padding:24px;">No users found</td></tr>`;
    return;
  }

  const assignMap = new Map(tokenAssignments.map(a => [a.email.toLowerCase(), a]));
  const batch = users.slice(0, 200);
  tbody.innerHTML = batch.map((u, i) => {
    const a = assignMap.get((u.email || "").toLowerCase());
    const st = a?.sync_status || "";
    const cls = st === "synced" ? "th-status-synced" : st === "failed" ? "th-status-failed" : st === "pending" ? "th-status-pending" : "";
    const label = st === "synced" ? "Synced" : st === "failed" ? "Failed" : st === "pending" ? "Pending" : "—";
    const bal = typeof u.balanceInUsd === "number" ? "$" + u.balanceInUsd.toFixed(2) : "—";
    const dep = typeof u.totalDeposit === "number" ? "$" + u.totalDeposit.toFixed(2) : "—";
    return `<tr>
      <td><input type="checkbox" data-email="${u.email}" onchange="toggleCrmUserSelect('${u.email}', this.checked)" ${crmUserSelectedIds.has(u.email) ? "checked" : ""}></td>
      <td style="font-weight:600;color:var(--primary-700);font-size:12px;">${u.email || ""}</td>
      <td style="font-size:12px;">${u.nickname || "—"}</td>
      <td style="font-size:12px;">${u.country || "—"}</td>
      <td style="font-size:12px;font-family:monospace;">${bal}</td>
      <td style="font-size:12px;font-family:monospace;">${dep}</td>
      <td style="font-family:monospace;font-size:11px;">${a?.token || '<span style="color:var(--gray-300);">—</span>'}</td>
      <td class="th-link-cell" title="${a?.generated_link || ""}">${a?.generated_link ? a.generated_link.slice(0, 30) + "..." : "—"}</td>
      <td>${cls ? `<span class="th-status ${cls}">${label}</span>` : "—"}</td>
    </tr>`;
  }).join("");

  if (users.length > 200) {
    tbody.innerHTML += `<tr><td colspan="9" style="text-align:center;padding:12px;color:var(--gray-400);font-size:12px;">Showing first 200 of ${users.length}. Use search to narrow.</td></tr>`;
  }

  const btn = document.getElementById("th-sync-visible-btn");
  if (btn) btn.textContent = `Sync ${Math.min(users.length, 200)} to Instantly`;
}

function toggleCrmUserSelect(email, checked) {
  if (checked) crmUserSelectedIds.add(email); else crmUserSelectedIds.delete(email);
}
function toggleAllCrmUsers(checked) {
  crmUserSelectedIds.clear();
  if (checked) {
    const search = (document.getElementById("th-crm-search")?.value || "").toLowerCase();
    let users = crmUsersFiltered;
    if (search) users = users.filter(u => (u.email||"").toLowerCase().includes(search) || (u.nickname||"").toLowerCase().includes(search) || (u.country||"").toLowerCase().includes(search));
    users.slice(0, 200).forEach(u => crmUserSelectedIds.add(u.email));
  }
  renderCrmUsersTable();
}

// Sync visible/selected CRM users directly to Instantly with auto-generated link + token
async function syncVisibleToInstantly() {
  const campaignId = document.getElementById("th-sync-campaign").value;
  if (!campaignId) { showMsg("Select a target campaign in the top bar first", "error"); return; }

  let usersToSync;
  if (crmUserSelectedIds.size > 0) {
    usersToSync = crmUsersFiltered.filter(u => crmUserSelectedIds.has(u.email));
  } else {
    const search = (document.getElementById("th-crm-search")?.value || "").toLowerCase();
    usersToSync = crmUsersFiltered;
    if (search) usersToSync = usersToSync.filter(u => (u.email||"").toLowerCase().includes(search) || (u.nickname||"").toLowerCase().includes(search));
    usersToSync = usersToSync.slice(0, 200);
  }

  if (!usersToSync.length) { showMsg("No users to sync", "error"); return; }
  if (!confirm(`Sync ${usersToSync.length} users to campaign as leads?`)) return;

  const linkTemplate = document.getElementById("th-link-template").value;
  const assignMap = new Map(tokenAssignments.map(a => [a.email.toLowerCase(), a]));

  // Ensure all users have assignments with tokens
  usersToSync.forEach(u => {
    const email = u.email.toLowerCase();
    if (!assignMap.has(email)) {
      const assignment = {
        email, username: u.username || "", nickname: u.nickname || "",
        country: u.country || "", token: generateRandomToken(),
        promo_link: "", campaign_tag: "", generated_link: "",
        sync_status: "pending", last_synced: null, lead_id: null
      };
      tokenAssignments.push(assignment);
      assignMap.set(email, assignment);
    }
  });

  // Generate links
  usersToSync.forEach(u => {
    const a = assignMap.get(u.email.toLowerCase());
    if (a) a.generated_link = buildLink(linkTemplate, a);
  });

  // Now sync to Instantly
  const items = usersToSync.map(u => assignMap.get(u.email.toLowerCase())).filter(Boolean);
  await runTokenSync(items, campaignId);
  crmUserSelectedIds.clear();
  renderCrmUsersTable();
}

// --- Token Metrics ---
function updateTokenMetrics() {
  const total = tokenAssignments.length;
  const synced = tokenAssignments.filter(a => a.sync_status === "synced").length;
  const pending = tokenAssignments.filter(a => a.sync_status === "pending" || !a.sync_status).length;
  const failed = tokenAssignments.filter(a => a.sync_status === "failed").length;
  const el = id => document.getElementById(id);
  if (el("th-total-users")) el("th-total-users").textContent = total;
  if (el("th-assigned-count")) el("th-assigned-count").textContent = tokenAssignments.filter(a => a.token).length;
  if (el("th-synced-count")) el("th-synced-count").textContent = synced;
  if (el("th-pending-count")) el("th-pending-count").textContent = pending;
  if (el("th-failed-count")) el("th-failed-count").textContent = failed;
}

// --- Token CSV Upload ---
function handleTokenCsvFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    tokenCsvData = parseCsv(e.target.result);
    if (!tokenCsvData.headers.length) { showMsg("Could not parse CSV", "error"); return; }
    showTokenCsvMapping();
  };
  reader.readAsText(file);
}

function showTokenCsvMapping() {
  document.getElementById("th-upload-step1").style.display = "none";
  document.getElementById("th-upload-step2").style.display = "block";
  document.getElementById("th-step-1").style.borderBottomColor = "var(--success-500)";
  document.getElementById("th-step-1").style.color = "var(--success-500)";
  document.getElementById("th-step-1").innerHTML = "&#10003; File Loaded";
  document.getElementById("th-step-2").style.borderBottomColor = "var(--primary-600)";
  document.getElementById("th-step-2").style.color = "var(--primary-700)";

  const headers = tokenCsvData.headers;
  const emailEl = document.getElementById("th-map-email");
  emailEl.innerHTML = headers.map((h, i) =>
    `<option value="${i}" ${h.toLowerCase().includes("email") ? "selected" : ""}>${h}</option>`
  ).join("");

  const makeSkipSelect = (id, regex) => {
    const el = document.getElementById(id);
    el.innerHTML = `<option value="__skip__">-- Skip --</option>` +
      headers.map((h, i) => `<option value="${i}" ${regex.test(h.toLowerCase()) ? "selected" : ""}>${h}</option>`).join("");
  };
  makeSkipSelect("th-map-token", /token|code|key/);
  makeSkipSelect("th-map-promo", /promo|link|url/);
  makeSkipSelect("th-map-tag", /tag|campaign|camp/);

  detectReupload();
  renderTokenCsvPreview();
  loadCrmGroupsForTokenHub();

  // Wire match mode radio
  document.querySelectorAll('input[name="th-match-mode"]').forEach(r => {
    r.onchange = () => {
      document.getElementById("th-crm-group-picker").style.display =
        document.querySelector('input[name="th-match-mode"]:checked').value === "sequential" ? "block" : "none";
    };
  });
}

function detectReupload() {
  const emailCol = parseInt(document.getElementById("th-map-email").value);
  const existingEmails = new Set(tokenAssignments.map(a => a.email.toLowerCase()));
  const overlap = tokenCsvData.rows.filter(r => existingEmails.has((r[emailCol] || "").trim().toLowerCase())).length;
  const notice = document.getElementById("th-reupload-notice");
  if (overlap > 0) {
    notice.style.display = "block";
    document.getElementById("th-reupload-count").textContent = overlap;
  } else {
    notice.style.display = "none";
  }
}

function renderTokenCsvPreview() {
  const emailCol = parseInt(document.getElementById("th-map-email").value);
  const tokenVal = document.getElementById("th-map-token").value;
  const promoVal = document.getElementById("th-map-promo").value;
  const tagVal = document.getElementById("th-map-tag").value;
  const cols = [{ name: "Email", idx: emailCol }];
  if (tokenVal !== "__skip__") cols.push({ name: "Token", idx: parseInt(tokenVal) });
  if (promoVal !== "__skip__") cols.push({ name: "Promo Link", idx: parseInt(promoVal) });
  if (tagVal !== "__skip__") cols.push({ name: "Campaign Tag", idx: parseInt(tagVal) });

  document.getElementById("th-csv-preview-thead").innerHTML = `<tr>${cols.map(c => `<th style="font-size:11px;">${c.name}</th>`).join("")}</tr>`;
  document.getElementById("th-csv-preview-tbody").innerHTML = tokenCsvData.rows.slice(0, 5).map(row =>
    `<tr>${cols.map(c => `<td style="font-size:12px;">${row[c.idx] || ""}</td>`).join("")}</tr>`
  ).join("");

  const validEmails = tokenCsvData.rows.filter(r => (r[emailCol] || "").includes("@")).length;
  document.getElementById("th-csv-summary").innerHTML = `<strong>${validEmails}</strong> valid emails &middot; ${tokenCsvData.rows.length} total rows`;
  detectReupload();
}

function resetTokenUpload() {
  tokenCsvData = { headers: [], rows: [] };
  document.getElementById("th-csv-file").value = "";
  document.getElementById("th-upload-step1").style.display = "block";
  document.getElementById("th-upload-step2").style.display = "none";
  document.getElementById("th-reupload-notice").style.display = "none";
  document.getElementById("th-process-progress").style.display = "none";
  ["th-step-1", "th-step-2", "th-step-3"].forEach((id, i) => {
    const el = document.getElementById(id);
    el.style.borderBottomColor = i === 0 ? "var(--primary-600)" : "var(--gray-200)";
    el.style.color = i === 0 ? "var(--primary-700)" : "var(--gray-400)";
    el.innerHTML = ["1. Choose File", "2. Map Columns", "3. Process"][i];
  });
}

function downloadTokenTemplate() {
  const csv = "email,token,promo_link,campaign_tag\nuser@example.com,ABC123,https://promo.link/abc,spring_2026\n";
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "token_template.csv"; a.click();
}

async function loadCrmGroupsForTokenHub() {
  try {
    const resp = await fetch("/api/crm/groups");
    const groups = await resp.json();
    if (groups.error) throw new Error(groups.error);
    const sel = document.getElementById("th-crm-group");
    sel.innerHTML = `<option value="">-- Select Group --</option>` +
      groups.map(g => `<option value="${g.id}">${g.name} (${g.userCount} users)</option>`).join("");
  } catch (err) { console.error("CRM groups for Token Hub:", err); }
}

// --- Process Token Assignment ---
async function processTokenAssignment() {
  const mode = document.querySelector('input[name="th-match-mode"]:checked').value;
  const emailCol = parseInt(document.getElementById("th-map-email").value);
  const tokenVal = document.getElementById("th-map-token").value;
  const promoVal = document.getElementById("th-map-promo").value;
  const tagVal = document.getElementById("th-map-tag").value;
  const tokenCol = tokenVal !== "__skip__" ? parseInt(tokenVal) : null;
  const promoCol = promoVal !== "__skip__" ? parseInt(promoVal) : null;
  const tagCol = tagVal !== "__skip__" ? parseInt(tagVal) : null;

  const progressEl = document.getElementById("th-process-progress");
  const bar = document.getElementById("th-process-bar");
  const text = document.getElementById("th-process-text");
  const result = document.getElementById("th-process-result");
  progressEl.style.display = "block";
  bar.style.width = "0%";
  result.innerHTML = "";

  const existingMap = new Map(tokenAssignments.map(a => [a.email.toLowerCase(), a]));
  let newCount = 0, updatedCount = 0;

  if (mode === "email") {
    text.textContent = "Matching tokens by email...";
    const rows = tokenCsvData.rows.filter(r => (r[emailCol] || "").includes("@"));
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const email = row[emailCol].trim().toLowerCase();
      const token = tokenCol !== null ? (row[tokenCol] || "").trim() : generateRandomToken();
      const promo = promoCol !== null ? (row[promoCol] || "").trim() : "";
      const tag = tagCol !== null ? (row[tagCol] || "").trim() : "";

      if (existingMap.has(email)) {
        const ex = existingMap.get(email);
        if (token) ex.token = token;
        if (promo) ex.promo_link = promo;
        if (tag) ex.campaign_tag = tag;
        ex.sync_status = "pending";
        updatedCount++;
      } else {
        tokenAssignments.push({
          email, username: "", nickname: "", token, promo_link: promo,
          campaign_tag: tag, generated_link: "", sync_status: "pending",
          last_synced: null, lead_id: null
        });
        newCount++;
      }
      bar.style.width = Math.round(((i + 1) / rows.length) * 100) + "%";
    }
    text.textContent = `Done: ${newCount} new, ${updatedCount} updated`;

  } else if (mode === "sequential") {
    const groupId = document.getElementById("th-crm-group").value;
    if (!groupId) { showMsg("Select a CRM group", "error"); progressEl.style.display = "none"; return; }

    text.textContent = "Fetching CRM group users...";
    try {
      const resp = await fetch(`/api/crm/groups/${groupId}/users`);
      const users = await resp.json();
      if (users.error) throw new Error(users.error);
      bar.style.width = "30%";

      const csvRows = tokenCsvData.rows.filter(r => r.some(v => v && v.trim()));
      const limit = Math.min(csvRows.length, users.length);
      text.textContent = `Assigning ${limit} tokens sequentially...`;

      for (let i = 0; i < limit; i++) {
        const user = users[i];
        const row = csvRows[i];
        const email = (user.email || "").toLowerCase();
        const token = tokenCol !== null ? (row[tokenCol] || "").trim() : generateRandomToken();
        const promo = promoCol !== null ? (row[promoCol] || "").trim() : "";
        const tag = tagCol !== null ? (row[tagCol] || "").trim() : "";

        if (existingMap.has(email)) {
          const ex = existingMap.get(email);
          if (token) ex.token = token;
          if (promo) ex.promo_link = promo;
          if (tag) ex.campaign_tag = tag;
          ex.username = user.username || ex.username;
          ex.nickname = user.nickname || ex.nickname;
          ex.sync_status = "pending";
          updatedCount++;
        } else {
          tokenAssignments.push({
            email, username: user.username || "", nickname: user.nickname || "",
            token, promo_link: promo, campaign_tag: tag, generated_link: "",
            sync_status: "pending", last_synced: null, lead_id: null
          });
          newCount++;
        }
        bar.style.width = (30 + Math.round(((i + 1) / limit) * 70)) + "%";
      }
      text.textContent = `Done: ${newCount} new, ${updatedCount} updated (${limit} of ${users.length} users)`;
    } catch (err) {
      text.textContent = "Error: " + err.message;
      showMsg("CRM fetch failed: " + err.message, "error");
      return;
    }
  }

  // Update step indicators
  document.getElementById("th-step-2").style.borderBottomColor = "var(--success-500)";
  document.getElementById("th-step-2").style.color = "var(--success-500)";
  document.getElementById("th-step-2").innerHTML = "&#10003; Mapped";
  document.getElementById("th-step-3").style.borderBottomColor = "var(--success-500)";
  document.getElementById("th-step-3").style.color = "var(--success-500)";
  document.getElementById("th-step-3").innerHTML = "&#10003; Processed";

  // Generate links for all new/updated assignments
  const linkTemplate = document.getElementById("th-link-template").value;
  tokenAssignments.filter(a => a.sync_status === "pending").forEach(a => {
    a.generated_link = buildLink(linkTemplate, a);
  });

  persistTokenAssignments();
  logTokenActivity("upload", `Processed CSV: ${newCount} new, ${updatedCount} updates`);
  result.innerHTML = `<span style="color:var(--success-600);font-weight:600;">${newCount} new</span> &middot; <span style="color:var(--primary-600);">${updatedCount} updated</span>`;

  // Auto-sync to Instantly if campaign is selected
  const campaignId = document.getElementById("th-sync-campaign").value;
  if (campaignId) {
    text.textContent = "Auto-syncing to Instantly...";
    const pending = tokenAssignments.filter(a => a.sync_status === "pending");
    if (pending.length > 0) {
      await runTokenSync(pending, campaignId);
      document.getElementById("th-step-3").innerHTML = "&#10003; Synced";
      result.innerHTML += ` &middot; <span style="color:var(--success-600);">Auto-synced to campaign</span>`;
    }
  } else {
    result.innerHTML += ` &middot; <span style="color:var(--warn-500);">Select a campaign to auto-sync</span>`;
  }
  renderCrmUsersTable();
}

// --- Assignments Table ---
function filterTokenAssignments() { renderTokenAssignments(); }

function renderTokenAssignments() {
  const search = (document.getElementById("th-assign-search")?.value || "").toLowerCase();
  const statusFilter = document.getElementById("th-assign-filter")?.value || "all";

  let filtered = tokenAssignments.filter(a => {
    const matchSearch = !search || a.email.toLowerCase().includes(search) ||
      (a.token || "").toLowerCase().includes(search) || (a.username || "").toLowerCase().includes(search);
    const matchStatus = statusFilter === "all" || a.sync_status === statusFilter ||
      (statusFilter === "pending" && !a.sync_status);
    return matchSearch && matchStatus;
  });

  const totalEl = document.getElementById("th-assign-total");
  if (totalEl) totalEl.textContent = `(${filtered.length} of ${tokenAssignments.length})`;

  const tbody = document.getElementById("th-assign-tbody");
  if (!tbody) return;
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--gray-400);padding:24px;">No assignments found. Upload a CSV to get started.</td></tr>`;
    updateTokenSelectionBar();
    return;
  }

  const batch = filtered.slice(0, 200);
  tbody.innerHTML = batch.map(a => {
    const idx = tokenAssignments.indexOf(a);
    const st = a.sync_status || "pending";
    const cls = st === "synced" ? "th-status-synced" : st === "failed" ? "th-status-failed" : "th-status-pending";
    const label = st === "synced" ? "Synced" : st === "failed" ? "Failed" : "Pending";
    return `<tr>
      <td><input type="checkbox" data-idx="${idx}" onchange="toggleTokenSelect(${idx}, this.checked)" ${tokenSelectedIds.has(idx) ? "checked" : ""}></td>
      <td style="font-weight:600;color:var(--primary-700);font-size:12px;">${a.email}</td>
      <td style="font-size:12px;color:var(--gray-500);">${a.username || "—"}</td>
      <td style="font-family:monospace;font-size:11px;">${a.token || "—"}</td>
      <td class="th-link-cell">${a.promo_link || "—"}</td>
      <td style="font-size:12px;">${a.campaign_tag || "—"}</td>
      <td class="th-link-cell" title="${a.generated_link || ""}">${a.generated_link ? a.generated_link.slice(0, 45) + "..." : "—"}</td>
      <td><span class="th-status ${cls}">${label}</span></td>
      <td style="font-size:11px;color:var(--gray-400);">${a.last_synced ? new Date(a.last_synced).toLocaleString() : "—"}</td>
    </tr>`;
  }).join("");

  if (filtered.length > 200) {
    tbody.innerHTML += `<tr><td colspan="9" style="text-align:center;padding:12px;color:var(--gray-400);font-size:12px;">Showing first 200 of ${filtered.length}. Use search to narrow.</td></tr>`;
  }
  updateTokenSelectionBar();
}

function toggleTokenSelect(idx, checked) {
  if (checked) tokenSelectedIds.add(idx); else tokenSelectedIds.delete(idx);
  updateTokenSelectionBar();
}
function toggleAllTokens(checked) {
  tokenSelectedIds.clear();
  if (checked) tokenAssignments.forEach((_, i) => tokenSelectedIds.add(i));
  renderTokenAssignments();
}
function selectAllVisibleTokens() {
  document.querySelectorAll("#th-assign-tbody input[type='checkbox']").forEach(cb => {
    tokenSelectedIds.add(parseInt(cb.dataset.idx));
    cb.checked = true;
  });
  updateTokenSelectionBar();
}
function clearTokenSelection() {
  tokenSelectedIds.clear();
  renderTokenAssignments();
}
function updateTokenSelectionBar() {
  const bar = document.getElementById("th-selection-bar");
  if (!bar) return;
  if (tokenSelectedIds.size > 0) {
    bar.style.display = "flex";
    document.getElementById("th-sel-count").textContent = `${tokenSelectedIds.size} selected`;
  } else {
    bar.style.display = "none";
  }
}

function regenerateSelectedTokens() {
  if (!tokenSelectedIds.size) { showMsg("No tokens selected", "error"); return; }
  if (!confirm(`Regenerate tokens for ${tokenSelectedIds.size} users?`)) return;
  let count = 0;
  tokenSelectedIds.forEach(idx => {
    tokenAssignments[idx].token = generateRandomToken();
    tokenAssignments[idx].sync_status = "pending";
    count++;
  });
  persistTokenAssignments();
  logTokenActivity("regen", `Regenerated ${count} tokens`);
  renderTokenAssignments();
  showMsg(`Regenerated ${count} tokens`, "success");
}

function removeSelectedAssignments() {
  if (!tokenSelectedIds.size) return;
  if (!confirm(`Remove ${tokenSelectedIds.size} assignments?`)) return;
  const indices = [...tokenSelectedIds].sort((a, b) => b - a);
  indices.forEach(idx => tokenAssignments.splice(idx, 1));
  tokenSelectedIds.clear();
  persistTokenAssignments();
  logTokenActivity("upload", `Removed ${indices.length} assignments`);
  renderTokenAssignments();
  showMsg(`Removed ${indices.length} assignments`, "success");
}

// --- Link Builder ---
function insertLinkVar(variable) {
  const input = document.getElementById("th-link-template");
  const start = input.selectionStart;
  const end = input.selectionEnd;
  const val = input.value;
  input.value = val.slice(0, start) + variable + val.slice(end);
  input.focus();
  input.setSelectionRange(start + variable.length, start + variable.length);
}

function generateAllLinks() {
  if (!tokenAssignments.length) { showMsg("No assignments to generate links for", "error"); return; }
  const template = document.getElementById("th-link-template").value;

  let count = 0;
  tokenAssignments.forEach(a => {
    a.generated_link = buildLink(template, a);
    a.sync_status = "pending";
    count++;
  });

  persistTokenAssignments();
  logTokenActivity("match", `Generated ${count} personalized links`);
  showMsg(`Generated links for ${count} users`, "success");
  renderTokenAssignments();

  // Auto-sync if campaign selected
  const campaignId = document.getElementById("th-sync-campaign")?.value;
  if (campaignId) {
    const pending = tokenAssignments.filter(a => a.sync_status === "pending");
    if (pending.length) runTokenSync(pending, campaignId);
  }
}

function previewLinks() {
  const preview = document.getElementById("th-link-preview");
  const sample = tokenAssignments.slice(0, 5);
  if (!sample.length) { preview.style.display = "none"; showMsg("No assignments to preview", "error"); return; }

  const template = document.getElementById("th-link-template").value;
  preview.style.display = "block";
  preview.innerHTML = `<h3 style="font-size:12px;margin-bottom:8px;">Preview (first 5)</h3>` +
    sample.map(a => {
      const link = buildLink(template, a);
      return `<div style="padding:6px 0;border-bottom:1px solid var(--gray-100);font-size:12px;">
        <div style="color:var(--gray-500);font-size:11px;">${a.email}</div>
        <div style="font-family:monospace;font-size:11px;color:var(--primary-700);word-break:break-all;">${link}</div>
      </div>`;
    }).join("");
}

// --- Sync to Instantly ---
async function populateThSyncCampaigns() {
  const sel = document.getElementById("th-sync-campaign");
  if (!sel) return;
  try {
    const resp = await fetch("/api/campaigns");
    const data = await resp.json();
    const camps = data.items || data || [];
    sel.innerHTML = `<option value="">-- Select Campaign --</option>` +
      camps.map(c => `<option value="${c.id}">${c.name}</option>`).join("");
  } catch (err) { console.error("Failed to load campaigns for sync:", err); }
}

async function syncAllPendingToInstantly() {
  const campaignId = document.getElementById("th-sync-campaign").value;
  if (!campaignId) { showMsg("Select a target campaign", "error"); return; }

  const pending = tokenAssignments.filter(a => a.sync_status === "pending" || !a.sync_status);
  if (!pending.length) { showMsg("No pending assignments to sync", "error"); return; }

  await runTokenSync(pending, campaignId);
}

async function syncSelectedToInstantly() {
  const campaignId = document.getElementById("th-sync-campaign")?.value;
  if (!campaignId) { showMsg("Select a target campaign in the connection bar", "error"); return; }
  const selected = [...tokenSelectedIds].map(i => tokenAssignments[i]).filter(Boolean);
  if (!selected.length) { showMsg("No tokens selected", "error"); return; }
  await runTokenSync(selected, campaignId);
  clearTokenSelection();
}

async function retrySyncFailed() {
  const campaignId = document.getElementById("th-sync-campaign").value;
  if (!campaignId) { showMsg("Select a target campaign", "error"); return; }
  const failed = tokenAssignments.filter(a => a.sync_status === "failed");
  if (!failed.length) { showMsg("No failed assignments to retry", "error"); return; }
  await runTokenSync(failed, campaignId);
}

async function runTokenSync(items, campaignId) {
  const progressEl = document.getElementById("th-sync-progress");
  const bar = document.getElementById("th-sync-bar");
  const text = document.getElementById("th-sync-text");
  const result = document.getElementById("th-sync-result");
  progressEl.style.display = "block";
  bar.style.width = "0%";
  result.innerHTML = "";
  text.textContent = `Syncing ${items.length} leads...`;

  let ok = 0, fail = 0;
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    const pct = Math.round(((i + 1) / items.length) * 100);
    text.textContent = `Syncing ${i + 1}/${items.length}...`;
    bar.style.width = pct + "%";
    try {
      const payload = {};
      if (a.token) payload.token = a.token;
      if (a.generated_link) payload.link = a.generated_link;
      if (a.promo_link) payload.promo_link = a.promo_link;
      if (a.campaign_tag) payload.campaign_tag = a.campaign_tag;
      // CRM enrichment data
      if (a.country) payload.country = a.country;
      if (a.balanceInUsd != null) payload.balance = a.balanceInUsd;
      if (a.totalDeposit != null) payload.total_deposit = a.totalDeposit;
      if (a.totalWithdrawal != null) payload.total_withdrawal = a.totalWithdrawal;
      if (a.username) payload.username = a.username;

      const resp = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: a.email,
          first_name: a.nickname || a.username || "",
          campaign: campaignId,
          payload
        })
      });
      if (resp.ok) {
        a.sync_status = "synced";
        a.last_synced = new Date().toISOString();
        ok++;
      } else {
        a.sync_status = "failed";
        fail++;
      }
    } catch {
      a.sync_status = "failed";
      fail++;
    }
    if (i < items.length - 1 && i % 5 === 4) await new Promise(r => setTimeout(r, 50));
  }

  text.textContent = "Sync complete!";
  bar.style.width = "100%";
  result.innerHTML = `<span style="color:var(--success-600);font-weight:600;">${ok} synced</span>` +
    (fail ? ` &middot; <span style="color:var(--error-500);">${fail} failed</span>` : "");

  persistTokenAssignments();
  logTokenActivity("sync", `Synced to campaign: ${ok} succeeded, ${fail} failed`);
  updateTokenMetrics();
  renderTokenAssignments();
  renderCrmUsersTable();
}

// --- Activity Log ---
function renderTokenActivityLog() {
  const container = document.getElementById("th-activity-log");
  if (!container) return;
  if (!tokenActivityLog.length) {
    container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--gray-400);font-size:13px;">No activity yet</div>`;
    return;
  }
  const iconMap = {
    upload: { bg: "var(--primary-50)", color: "var(--primary-600)", icon: "&#8682;" },
    match: { bg: "var(--success-50)", color: "var(--success-600)", icon: "&#10003;" },
    sync: { bg: "#E0F2FE", color: "#0369A1", icon: "&#8644;" },
    regen: { bg: "var(--warn-50)", color: "var(--warn-700)", icon: "&#8635;" },
    error: { bg: "var(--error-50)", color: "var(--error-600)", icon: "!" }
  };
  container.innerHTML = tokenActivityLog.map(entry => {
    const ic = iconMap[entry.type] || iconMap.match;
    const time = new Date(entry.timestamp).toLocaleString();
    return `<div class="th-activity-item">
      <div class="th-activity-icon" style="background:${ic.bg};color:${ic.color};font-weight:700;">${ic.icon}</div>
      <div class="th-activity-msg">${entry.message}</div>
      <div class="th-activity-time">${time}</div>
    </div>`;
  }).join("");
}

function clearTokenActivityLog() {
  if (!confirm("Clear all activity log entries?")) return;
  tokenActivityLog = [];
  persistTokenActivity();
  renderTokenActivityLog();
}
