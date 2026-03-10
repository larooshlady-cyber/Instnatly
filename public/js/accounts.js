// ===== ACCOUNTS PAGE =====
// Extracted from index.html — all accounts page functions

// --- Account Cards ---

async function initAccounts() {
  accountsLoaded = true;
  await loadAccounts();
}

async function loadAccounts() {
  const container = document.getElementById("acct-cards");
  container.innerHTML = Array(6).fill('<div class="skeleton skeleton-card" style="height:160px;"></div>').join("");
  document.getElementById("acct-metrics").innerHTML = Array(4).fill('<div class="skeleton skeleton-card" style="height:80px;"></div>').join("");
  try {
    const resp = await fetch("/api/accounts");
    allAccounts = await resp.json();
    if (allAccounts.error) throw new Error(allAccounts.error);
    buildAccountCampaignMap();
    populateDomainFilter();
    renderAccountMetrics();
    renderAccountCards();
  } catch (err) {
    container.innerHTML = `<div class="error">${err.message}</div>`;
  }
}

function buildAccountCampaignMap() {
  accountCampaignMap = {};
  for (const c of campaigns) {
    for (const e of (c.email_list || [])) {
      if (!accountCampaignMap[e]) accountCampaignMap[e] = [];
      accountCampaignMap[e].push({ id: c.id, name: c.name, status: c.status });
    }
  }
}

function populateDomainFilter() {
  const domains = [...new Set(allAccounts.map(a => (a.email || "").split("@")[1]).filter(Boolean))].sort();
  const sel = document.getElementById("acct-domain-filter");
  sel.innerHTML = `<option value="all">All Domains (${domains.length})</option>` + domains.map(d => `<option value="${d}">${d}</option>`).join("");
}

function renderAccountMetrics() {
  const total = allAccounts.length;
  const active = allAccounts.filter(a => a.status === 1).length;
  const avgWarmup = total ? Math.round(allAccounts.reduce((s, a) => s + (a.stat_warmup_score || 0), 0) / total) : 0;
  const domains = new Set(allAccounts.map(a => (a.email || "").split("@")[1])).size;
  const warmupColor = avgWarmup >= 80 ? "var(--success-600)" : avgWarmup >= 40 ? "var(--warn-700)" : "var(--error-600)";
  document.getElementById("acct-metrics").innerHTML = `
    <div class="metric-card animate-fadeInUp"><div class="metric-value">${total}</div><div class="metric-label">Total Accounts</div></div>
    <div class="metric-card animate-fadeInUp" style="animation-delay:60ms"><div class="metric-value" style="color:var(--success-600);">${active}</div><div class="metric-label">Active</div><div class="metric-sub">${total - active} inactive</div></div>
    <div class="metric-card animate-fadeInUp" style="animation-delay:120ms"><div class="metric-value" style="color:${warmupColor};">${avgWarmup}</div><div class="metric-label">Avg Warmup Score</div></div>
    <div class="metric-card animate-fadeInUp" style="animation-delay:180ms"><div class="metric-value">${domains}</div><div class="metric-label">Unique Domains</div></div>
  `;
}

function renderWarmupGauge(score) {
  const r = 24, cx = 32, cy = 30;
  const startAngle = Math.PI;
  const scoreAngle = Math.PI - (Math.min(score, 100) / 100) * Math.PI;
  const bgX1 = cx + r * Math.cos(startAngle), bgY1 = cy - r * Math.sin(startAngle);
  const bgX2 = cx + r * Math.cos(0), bgY2 = cy - r * Math.sin(0);
  const fgX = cx + r * Math.cos(scoreAngle), fgY = cy - r * Math.sin(scoreAngle);
  const largeArc = score > 50 ? 1 : 0;
  const color = score >= 80 ? "var(--success-500)" : score >= 40 ? "var(--warn-500)" : "var(--error-500)";
  return `<svg width="64" height="42" viewBox="0 0 64 42">
    <path d="M ${bgX1} ${bgY1} A ${r} ${r} 0 1 1 ${bgX2} ${bgY2}" fill="none" stroke="var(--gray-100)" stroke-width="5" stroke-linecap="round"/>
    ${score > 0 ? `<path d="M ${bgX1} ${bgY1} A ${r} ${r} 0 ${largeArc} 1 ${fgX} ${fgY}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>` : ""}
    <text x="32" y="38" text-anchor="middle" font-size="13" font-weight="700" fill="${color}" font-family="Inter, sans-serif">${score}</text>
  </svg>`;
}

function renderAccountCards() {
  const search = (document.getElementById("acct-search")?.value || "").toLowerCase();
  const domainFilter = document.getElementById("acct-domain-filter")?.value || "all";
  const statusFilter = document.getElementById("acct-status-filter")?.value || "all";
  const sort = document.getElementById("acct-sort")?.value || "warmup-desc";

  let filtered = allAccounts.filter(a => {
    const email = (a.email || "").toLowerCase();
    const domain = email.split("@")[1] || "";
    if (search && !email.includes(search) && !domain.includes(search)) return false;
    if (domainFilter !== "all" && domain !== domainFilter) return false;
    if (statusFilter === "active" && a.status !== 1) return false;
    if (statusFilter === "warmup" && a.warmup_status !== 1) return false;
    if (statusFilter === "inactive" && a.status === 1) return false;
    return true;
  });

  if (sort === "warmup-desc") filtered.sort((a, b) => (b.stat_warmup_score || 0) - (a.stat_warmup_score || 0));
  else if (sort === "warmup-asc") filtered.sort((a, b) => (a.stat_warmup_score || 0) - (b.stat_warmup_score || 0));
  else if (sort === "email-asc") filtered.sort((a, b) => (a.email || "").localeCompare(b.email || ""));
  else if (sort === "limit-desc") filtered.sort((a, b) => (b.daily_limit || 0) - (a.daily_limit || 0));

  document.getElementById("acct-count").textContent = `${filtered.length} of ${allAccounts.length}`;
  const container = document.getElementById("acct-cards");
  if (!filtered.length) {
    container.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-state-icon">&#128231;</div><div class="empty-state-title">No accounts found</div><div class="empty-state-desc">Try changing your filters</div></div>`;
    return;
  }
  container.className = "acct-cards-grid stagger-children";
  container.innerHTML = filtered.map(a => {
    const domain = (a.email || "").split("@")[1] || "";
    const score = a.stat_warmup_score || 0;
    const statusCls = a.status === 1 ? "s-active" : a.warmup_status === 1 ? "s-warmup" : "s-inactive";
    const statusText = a.status === 1 ? "Active" : a.warmup_status === 1 ? "Warming Up" : "Inactive";
    const trackingOk = a.tracking_domain_status === "CTD_ACTIVE";
    const acctCamps = accountCampaignMap[a.email] || [];
    const campFooter = acctCamps.length ? `<div class="acct-card-footer">${acctCamps.slice(0, 3).map(c =>
      `<span class="acct-camp-chip" title="${c.name}">${(c.name || "").slice(0, 22)}</span>`
    ).join("")}${acctCamps.length > 3 ? `<span class="acct-camp-chip" style="background:var(--gray-100);color:var(--gray-600);">+${acctCamps.length - 3}</span>` : ""}</div>` : "";

    return `<div class="acct-card">
      <div class="acct-card-header">
        <div class="acct-card-status ${statusCls}"></div>
        <div class="acct-card-email" title="${a.email}">${a.email}</div>
        <span class="warmup-score ${score >= 80 ? 'warmup-good' : score >= 40 ? 'warmup-warn' : 'warmup-bad'}">${statusText}</span>
      </div>
      <div class="acct-card-body">
        <div class="acct-card-gauge">${renderWarmupGauge(score)}</div>
        <div class="acct-card-details">
          <span class="acct-detail-label">Domain</span>
          <span class="acct-detail-value">${domain}</span>
          <span class="acct-detail-label">Daily Limit</span>
          <span class="acct-detail-value">${a.daily_limit || 0}/day</span>
          <span class="acct-detail-label">Tracking</span>
          <span class="acct-detail-value" style="color:${trackingOk ? 'var(--success-600)' : 'var(--error-500)'};">${trackingOk ? '&#10003; Active' : '&#10007; Inactive'}</span>
          <span class="acct-detail-label">Campaigns</span>
          <span class="acct-detail-value">${acctCamps.length}</span>
        </div>
      </div>
      ${campFooter}
    </div>`;
  }).join("");
}

// ===== GROUP MANAGER =====

function renderGroupManager() {
  const filter = document.getElementById("grp-mgr-filter")?.value || "all";
  const all = getAllGroups();
  const entries = Object.entries(all).filter(([, d]) => {
    if (filter === "html") return d.type === "HTML";
    if (filter === "pt") return d.type === "Plain Text";
    if (filter === "csv") return d.type === "CSV";
    if (filter === "custom") return d.type === "Custom";
    return true;
  });
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  document.getElementById("grp-mgr-count").textContent = `(${entries.length})`;
  const container = document.getElementById("grp-mgr-list");
  if (!entries.length) {
    container.innerHTML = `<div class="empty-state" style="padding:24px;"><div class="empty-state-icon">&#128233;</div><div class="empty-state-desc">No groups found</div></div>`;
    return;
  }
  const assignedEmails = new Set();
  for (const c of campaigns) for (const e of (c.email_list || [])) assignedEmails.add(e);

  container.innerHTML = entries.map(([name, data]) => {
    const gEmails = data.type === "CSV" || data.type === "Custom"
      ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email)
      : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
    const count = gEmails.length;
    const assignedCount = gEmails.filter(e => assignedEmails.has(e)).length;
    const cls = selectedManagedGroup === name ? "active" : "";
    let badgeCls, badgeText;
    if (data.type === "CSV") { badgeCls = "badge-csv"; badgeText = "CSV"; }
    else if (data.type === "HTML") { badgeCls = "badge-html"; badgeText = "HTML"; }
    else if (data.type === "Custom") { badgeCls = "badge-csv"; badgeText = "Custom"; }
    else { badgeCls = "badge-pt"; badgeText = "PT"; }
    const campCount = campaigns.filter(c => gEmails.some(e => (c.email_list || []).includes(e))).length;
    return `<div class="grp-mgr-card ${cls}" onclick="selectManagedGroup('${name.replace(/'/g, "\\'")}')">
      <div style="width:36px;height:36px;border-radius:var(--radius);background:var(--primary-50);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:var(--primary-700);flex-shrink:0;">${name.charAt(0).toUpperCase()}</div>
      <div class="grp-mgr-card-body">
        <div class="grp-mgr-card-name">${name}</div>
        <div class="grp-mgr-card-meta">
          <span>${count} emails</span>
          <span style="color:var(--gray-300);">&middot;</span>
          <span>${campCount} campaign${campCount !== 1 ? "s" : ""}</span>
          ${assignedCount > 0 ? `<span style="color:var(--gray-300);">&middot;</span><span style="color:var(--success-600);">${assignedCount === count ? "All assigned" : assignedCount + " assigned"}</span>` : ""}
        </div>
      </div>
      <span class="group-badge ${badgeCls}" style="flex-shrink:0;">${badgeText}</span>
    </div>`;
  }).join("");
}

function selectManagedGroup(name) {
  selectedManagedGroup = name;
  const all = getAllGroups();
  const data = all[name];
  if (!data) return;
  document.getElementById("grp-mgr-detail").style.display = "block";
  document.getElementById("grp-mgr-empty").style.display = "none";
  document.getElementById("grp-mgr-name").textContent = name;

  let badgeCls, badgeText;
  if (data.type === "CSV") { badgeCls = "badge-csv"; badgeText = "CSV"; }
  else if (data.type === "HTML") { badgeCls = "badge-html"; badgeText = "HTML"; }
  else if (data.type === "Custom") { badgeCls = "badge-csv"; badgeText = "Custom"; }
  else { badgeCls = "badge-pt"; badgeText = "PT"; }
  document.getElementById("grp-mgr-badge").innerHTML = `<span class="group-badge ${badgeCls}">${badgeText}</span>`;

  const gEmails = data.type === "CSV" || data.type === "Custom"
    ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email)
    : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);

  // Stats
  const campCount = campaigns.filter(c => gEmails.some(e => (c.email_list || []).includes(e))).length;
  const assignedEmails = new Set();
  for (const c of campaigns) for (const e of (c.email_list || [])) assignedEmails.add(e);
  const assignedCount = gEmails.filter(e => assignedEmails.has(e)).length;
  const coverage = gEmails.length ? Math.round(assignedCount / gEmails.length * 100) : 0;

  document.getElementById("grp-mgr-stats").innerHTML = `
    <div class="acct-summary-card"><div class="acct-summary-value">${gEmails.length}</div><div class="acct-summary-label">Emails</div></div>
    <div class="acct-summary-card"><div class="acct-summary-value">${campCount}</div><div class="acct-summary-label">Campaigns</div></div>
    <div class="acct-summary-card"><div class="acct-summary-value" style="color:${coverage >= 80 ? 'var(--success-600)' : coverage >= 40 ? 'var(--warn-700)' : 'var(--gray-500)'};">${coverage}%</div><div class="acct-summary-label">Coverage</div></div>
  `;

  // Campaigns
  const matchedCamps = campaigns.filter(c => gEmails.some(e => (c.email_list || []).includes(e)));
  document.getElementById("grp-mgr-campaigns").innerHTML = matchedCamps.length
    ? matchedCamps.map(c => `<span class="acct-camp-chip">${(c.name || "").slice(0, 25)}</span>`).join("")
    : `<span style="font-size:12px;color:var(--gray-400);">Not assigned to any campaign</span>`;
  document.getElementById("grp-mgr-clear-camps").style.display = matchedCamps.length ? "" : "none";

  // Mailbox selector — all accounts grouped by domain, assigned ones checked
  document.getElementById("grp-mgr-email-count").textContent = `(${gEmails.length} / ${allAccounts.length})`;
  const searchInput = document.getElementById("grp-mgr-email-search");
  if (searchInput) searchInput.value = "";
  renderGroupEmailSelector();

  // Show/hide rename/delete for editable groups only
  const btns = document.querySelectorAll("#grp-mgr-detail button");
  const canEdit = data.type === "Custom" || data.type === "CSV";
  btns.forEach(b => {
    if (b.textContent === "Rename" || b.textContent === "Delete") b.style.display = canEdit ? "" : "none";
  });

  renderGroupManager();
}

function showCreateGroupModal() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "modal-overlay";
  overlay.onclick = function(e) { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `<div class="modal-box">
    <h2 style="margin-bottom:16px;">Create New Group</h2>
    <div style="margin-bottom:12px;">
      <label style="display:block;margin-bottom:4px;">Group Name</label>
      <input type="text" class="search-input" id="modal-group-name" placeholder="e.g. Outreach Batch 2" style="width:100%;" autofocus>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:20px;">
      <button class="btn" onclick="document.getElementById('modal-overlay').remove()">Cancel</button>
      <button class="btn btn-primary" onclick="createNewGroup()">Create Group</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  setTimeout(() => document.getElementById("modal-group-name")?.focus(), 100);
}

function createNewGroup() {
  const nameInput = document.getElementById("modal-group-name");
  const name = (nameInput?.value || "").trim();
  if (!name) { nameInput?.focus(); return; }
  if (getAllGroups()[name]) { alert("A group with this name already exists"); return; }
  customGroups[name] = { type: "Custom", emails: [] };
  persistCustomGroups();
  document.getElementById("modal-overlay")?.remove();
  renderGroupManager();
  renderGroups();
  selectManagedGroup(name);
  showMsg(`Group "${name}" created`);
}

function renameGroupPrompt() {
  if (!selectedManagedGroup) return;
  const newName = prompt("Rename group:", selectedManagedGroup);
  if (!newName || newName.trim() === selectedManagedGroup) return;
  const trimmed = newName.trim();
  if (getAllGroups()[trimmed]) { alert("A group with this name already exists"); return; }
  // Only rename custom/csv groups
  if (customGroups[selectedManagedGroup]) {
    customGroups[trimmed] = customGroups[selectedManagedGroup];
    delete customGroups[selectedManagedGroup];
    persistCustomGroups();
  } else if (csvGroups[selectedManagedGroup]) {
    csvGroups[trimmed] = csvGroups[selectedManagedGroup];
    delete csvGroups[selectedManagedGroup];
  }
  selectedManagedGroup = trimmed;
  renderGroupManager();
  renderGroups();
  selectManagedGroup(trimmed);
  showMsg(`Group renamed to "${trimmed}"`);
}

function deleteSelectedGroup() {
  if (!selectedManagedGroup) return;
  if (!confirm(`Delete group "${selectedManagedGroup}"? This cannot be undone.`)) return;
  if (customGroups[selectedManagedGroup]) {
    delete customGroups[selectedManagedGroup];
    persistCustomGroups();
  } else if (csvGroups[selectedManagedGroup]) {
    delete csvGroups[selectedManagedGroup];
  } else {
    showMsg("Cannot delete built-in groups", "error"); return;
  }
  showMsg(`Group "${selectedManagedGroup}" deleted`);
  selectedManagedGroup = null;
  document.getElementById("grp-mgr-detail").style.display = "none";
  document.getElementById("grp-mgr-empty").style.display = "block";
  renderGroupManager();
  renderGroups();
}

async function clearGroupFromAllCampaigns() {
  if (!selectedManagedGroup) return;
  const all = getAllGroups();
  const data = all[selectedManagedGroup];
  if (!data) return;
  const gEmails = data.type === "CSV" || data.type === "Custom"
    ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email)
    : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
  const emailSet = new Set(gEmails);
  const affectedCamps = campaigns.filter(c => (c.email_list || []).some(e => emailSet.has(e)));
  if (!affectedCamps.length) return;
  const totalEmails = affectedCamps.reduce((s, c) => s + (c.email_list || []).filter(e => emailSet.has(e)).length, 0);
  if (!confirm(`Remove ${totalEmails} email assignment(s) across ${affectedCamps.length} campaign(s)?`)) return;

  let ok = 0, fail = 0;
  for (const c of affectedCamps) {
    const toRemove = (c.email_list || []).filter(e => emailSet.has(e));
    try {
      await fetch(`/api/campaigns/${c.id}/unassign`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: toRemove }),
      });
      ok += toRemove.length;
    } catch { fail += toRemove.length; }
  }
  showMsg(`Cleared ${ok} assignment(s)${fail ? `, ${fail} failed` : ""}`);
  await loadCampaigns();
  selectManagedGroup(selectedManagedGroup);
}

function renderGroupEmailSelector() {
  if (!selectedManagedGroup) return;
  const all = getAllGroups();
  const data = all[selectedManagedGroup];
  if (!data) return;

  const gEmails = data.type === "CSV" || data.type === "Custom"
    ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email)
    : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
  const assignedSet = new Set(gEmails);

  const query = (document.getElementById("grp-mgr-email-search")?.value || "").toLowerCase();

  // Build domain map from ALL accounts
  const domainMap = {};
  for (const a of allAccounts) {
    const email = a.email || "";
    if (query && !email.toLowerCase().includes(query)) continue;
    const domain = email.split("@")[1] || "unknown";
    (domainMap[domain] = domainMap[domain] || []).push(email);
  }
  const sortedDomains = Object.keys(domainMap).sort();

  if (!sortedDomains.length) {
    document.getElementById("grp-mgr-emails").innerHTML = `<span style="color:var(--gray-400);font-size:12px;">${query ? "No matching accounts" : "No accounts loaded"}</span>`;
    return;
  }

  const html = sortedDomains.map(domain => {
    const emails = domainMap[domain];
    const domainId = domain.replace(/[^a-zA-Z0-9]/g, "_");
    const checkedCount = emails.filter(e => assignedSet.has(e)).length;
    const allChecked = checkedCount === emails.length;
    const someChecked = checkedCount > 0 && !allChecked;
    return `<div class="domain-group">
      <div class="domain-group-header" onclick="event.stopPropagation()">
        <div class="dg-left">
          <input type="checkbox" class="dg-checkbox" data-domain-id="${domainId}" ${allChecked ? "checked" : ""} onchange="toggleDomainEmails('${domainId}', this.checked)" />
          <span class="dg-domain">${domain}</span>
          <span class="dg-count">${checkedCount}/${emails.length}</span>
        </div>
      </div>
      <div class="domain-group-emails" data-domain-id="${domainId}">
        ${emails.map(e => `<div class="email-row">
          <label><input type="checkbox" class="dg-checkbox email-cb" data-email="${e}" data-domain="${domainId}" ${assignedSet.has(e) ? "checked" : ""} onchange="onEmailToggle(this)" /><span>${e}</span></label>
        </div>`).join("")}
      </div>
    </div>`;
  }).join("");
  document.getElementById("grp-mgr-emails").innerHTML = html;

  // Set indeterminate state for partially checked domains
  sortedDomains.forEach(domain => {
    const domainId = domain.replace(/[^a-zA-Z0-9]/g, "_");
    const emails = domainMap[domain];
    const checkedCount = emails.filter(e => assignedSet.has(e)).length;
    if (checkedCount > 0 && checkedCount < emails.length) {
      const dcb = document.querySelector(`.dg-checkbox[data-domain-id="${domainId}"]`);
      if (dcb) dcb.indeterminate = true;
    }
  });
}

function onEmailToggle(cb) {
  if (!selectedManagedGroup) return;
  const email = cb.dataset.email;
  const checked = cb.checked;

  // Find the group data in whichever source it lives
  const data = emailGroups[selectedManagedGroup] || csvGroups[selectedManagedGroup] || customGroups[selectedManagedGroup];
  if (!data) return;

  const existing = (data.emails || []).map(e => typeof e === 'string' ? e : e.email);
  if (checked && !existing.includes(email)) {
    const batch = data.type === "CSV" ? "CSV" : data.type === "Custom" ? "Custom" : "Batch 1";
    data.emails.push({ email, batch });
  } else if (!checked) {
    data.emails = (data.emails || []).filter(e => (typeof e === 'string' ? e : e.email) !== email);
  }
  if (customGroups[selectedManagedGroup]) persistCustomGroups();

  // Recompute assigned count
  const gEmails = data.type === "CSV" || data.type === "Custom"
    ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email)
    : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
  document.getElementById("grp-mgr-email-count").textContent = `(${gEmails.length} / ${allAccounts.length})`;

  // Sync domain header checkbox
  const domainId = cb.dataset.domain;
  const domainCbs = document.querySelectorAll(`.email-cb[data-domain="${domainId}"]`);
  const domainChecked = document.querySelectorAll(`.email-cb[data-domain="${domainId}"]:checked`);
  const dcb = document.querySelector(`.dg-checkbox[data-domain-id="${domainId}"]`);
  if (dcb) {
    dcb.checked = domainCbs.length > 0 && domainCbs.length === domainChecked.length;
    dcb.indeterminate = domainChecked.length > 0 && domainChecked.length < domainCbs.length;
  }
  const countBadge = dcb?.closest(".domain-group-header")?.querySelector(".dg-count");
  if (countBadge) countBadge.textContent = `${domainChecked.length}/${domainCbs.length}`;

  // Update stats card
  const statsEmails = document.querySelector("#grp-mgr-stats .acct-summary-value");
  if (statsEmails) statsEmails.textContent = gEmails.length;

  renderGroups();
  renderGroupManager();
}

function toggleDomainEmails(domainId, checked) {
  const cbs = document.querySelectorAll(`.email-cb[data-domain="${domainId}"]`);
  cbs.forEach(cb => {
    if (cb.checked !== checked) {
      cb.checked = checked;
      onEmailToggle(cb);
    }
  });
}
