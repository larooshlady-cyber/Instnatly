// ===== EMAIL GROUPS =====

async function loadGroups() {
  document.getElementById("group-list").innerHTML = `<div class="skeleton skeleton-card" style="height:52px;"></div><div class="skeleton skeleton-card" style="height:52px;"></div><div class="skeleton skeleton-card" style="height:52px;"></div>`;
  try {
    const resp = await fetch("/api/email-groups");
    emailGroups = await resp.json();
    renderGroups();
  } catch (err) { document.getElementById("group-list").innerHTML = `<div class="error">${err.message}</div>`; }
}

function renderGroups() {
  const filter = document.getElementById("group-filter").value;
  const all = getAllGroups();
  const entries = Object.entries(all).filter(([, d]) => {
    if (filter === "html") return d.type === "HTML";
    if (filter === "pt") return d.type === "Plain Text";
    if (filter === "csv") return d.type === "CSV";
    return true;
  });
  entries.sort((a, b) => {
    const typeOrder = { "HTML": 0, "Plain Text": 1, "CSV": 2 };
    const d = (typeOrder[a[1].type] ?? 3) - (typeOrder[b[1].type] ?? 3);
    return d !== 0 ? d : (parseInt(a[0].replace(/\D/g, "")) || 0) - (parseInt(b[0].replace(/\D/g, "")) || 0);
  });
  const container = document.getElementById("group-list");
  if (!entries.length) { container.innerHTML = `<div class="empty-state" style="padding:20px;"><div class="empty-state-icon">&#128233;</div><div class="empty-state-desc">No groups found</div></div>`; return; }
  // Check which groups are assigned to selected campaign
  const assignedEmails = selectedCampaign?.email_list || [];
  container.className = "stagger-children";
  container.style.maxHeight = "260px";
  container.style.overflowY = "auto";
  container.innerHTML = entries.map(([name, data]) => {
    const gEmails = data.type === "CSV"
      ? (data.emails || []).map(e => typeof e === 'string' ? e : e.email)
      : (data.emails || []).filter(e => e.batch === "Batch 1").map(e => e.email);
    const count = gEmails.length;
    const assignedCount = gEmails.filter(e => assignedEmails.includes(e)).length;
    const cls = selectedGroup === name ? "active" : "";
    let badgeCls, badgeText;
    if (data.type === "CSV") { badgeCls = "badge-csv"; badgeText = "CSV"; }
    else if (data.type === "HTML") { badgeCls = "badge-html"; badgeText = "HTML"; }
    else { badgeCls = "badge-pt"; badgeText = "PT"; }
    const assignedTag = assignedCount > 0
      ? `<span style="font-size:10px;padding:1px 6px;border-radius:8px;background:var(--success-50);color:var(--success-700);font-weight:600;margin-left:6px;">${assignedCount === count ? "&#10003; all" : assignedCount + "/" + count}</span>`
      : "";
    return `<div class="group-card ${cls}" onclick="selectGroup('${name}')">
      <div class="group-header"><span class="group-name">${name}${assignedTag}</span><span class="group-badge ${badgeCls}">${badgeText}</span></div>
      <div class="group-meta">${count} emails</div>
    </div>`;
  }).join("");
}

function selectGroup(name) {
  selectedGroup = name;
  const all = getAllGroups();
  const data = all[name];
  if (!data) return;

  const emails = data.type === "CSV"
    ? (data.emails || [])
    : (data.emails || []).filter(e => e.batch === "Batch 1");

  const gdEl = document.getElementById("group-detail");
  const gdWasHidden = gdEl.style.display === "none";
  gdEl.style.display = "block";
  if (gdWasHidden) gdEl.classList.add("animate-scaleIn");
  document.getElementById("gd-name").textContent = name;
  let badgeCls, badgeText;
  if (data.type === "CSV") { badgeCls = "badge-csv"; badgeText = "CSV"; }
  else if (data.type === "HTML") { badgeCls = "badge-html"; badgeText = "HTML"; }
  else { badgeCls = "badge-pt"; badgeText = "PT"; }
  document.getElementById("gd-badge").innerHTML = `<span class="group-badge ${badgeCls}">${badgeText}</span>`;
  document.getElementById("gd-meta").textContent = `${emails.length} emails`;
  document.getElementById("gd-emails").innerHTML = emails.length
    ? emails.map(e => `<span class="email-chip">${typeof e === 'string' ? e : e.email}</span>`).join("")
    : `<span style="color:#667085;font-size:11px;">None</span>`;
  renderGroups();
  updateAssignBtn();
}

// ===== CSV IMPORT =====

function handleCsvFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    csvData = parseCsv(e.target.result);
    if (!csvData.headers.length) { showMsg("Could not parse CSV", "error"); return; }
    showCsvConfig();
  };
  reader.readAsText(file);
}

function showCsvConfig() {
  document.getElementById("csv-config").style.display = "block";

  // Populate email column dropdown
  const emailSelect = document.getElementById("csv-email-col");
  emailSelect.innerHTML = csvData.headers.map((h, i) => {
    const sel = h.toLowerCase().includes("email") ? "selected" : "";
    return `<option value="${i}" ${sel}>${h}</option>`;
  }).join("");

  // Populate group-by column dropdown
  const groupSelect = document.getElementById("csv-group-col");
  groupSelect.innerHTML = `<option value="__none__">— None (all in one) —</option><option value="__custom__">Custom row split</option>`;
  csvData.headers.forEach((h, i) => {
    groupSelect.innerHTML += `<option value="${i}">${h}</option>`;
  });

  renderCsvPreview();
}

function onGroupColChange() {
  const val = document.getElementById("csv-group-col").value;
  document.getElementById("csv-custom-split").style.display = val === "__custom__" ? "block" : "none";
  renderCsvPreview();
}

function renderCsvPreview() {
  const emailCol = parseInt(document.getElementById("csv-email-col").value);
  document.getElementById("csv-summary").textContent =
    `${csvData.rows.length} rows, ${csvData.headers.length} columns`;

  // Header
  document.getElementById("csv-thead").innerHTML = `<tr>${csvData.headers.map((h, i) =>
    `<th style="${i === emailCol ? 'color:#6941C6;' : ''}">${h}</th>`
  ).join("")}</tr>`;

  // First 10 rows preview
  document.getElementById("csv-tbody").innerHTML = csvData.rows.slice(0, 10).map(row =>
    `<tr>${row.map((v, i) =>
      `<td style="${i === emailCol ? 'font-weight:600;' : ''}">${v || ""}</td>`
    ).join("")}</tr>`
  ).join("") + (csvData.rows.length > 10 ? `<tr><td colspan="${csvData.headers.length}" class="loading">...${csvData.rows.length - 10} more rows</td></tr>` : "");
}

function buildCustomGroups() {
  // Just re-render preview — actual grouping happens in applyCsvGroups
  renderCsvPreview();
}

function applyCsvGroups() {
  const emailCol = parseInt(document.getElementById("csv-email-col").value);
  const groupColVal = document.getElementById("csv-group-col").value;

  // Extract emails
  const allEmails = csvData.rows
    .map(row => row[emailCol]?.trim())
    .filter(e => e && e.includes("@"));

  if (!allEmails.length) { showMsg("No valid emails found in selected column", "error"); return; }

  csvGroups = {};

  if (groupColVal === "__none__") {
    // All emails in one group
    csvGroups["CSV Import"] = {
      type: "CSV",
      emails: allEmails.map(e => ({ email: e, batch: "CSV" })),
    };
  } else if (groupColVal === "__custom__") {
    // Custom row split
    const perGroup = parseInt(document.getElementById("csv-rows-per-group").value) || 20;
    const prefix = document.getElementById("csv-group-prefix").value || "Group";
    let groupNum = 1;
    for (let i = 0; i < allEmails.length; i += perGroup) {
      const chunk = allEmails.slice(i, i + perGroup);
      csvGroups[`${prefix} ${groupNum}`] = {
        type: "CSV",
        emails: chunk.map(e => ({ email: e, batch: "CSV" })),
      };
      groupNum++;
    }
  } else {
    // Group by column value
    const groupCol = parseInt(groupColVal);
    const grouped = {};
    csvData.rows.forEach(row => {
      const email = row[emailCol]?.trim();
      const groupVal = row[groupCol]?.trim() || "Ungrouped";
      if (!email || !email.includes("@")) return;
      if (!grouped[groupVal]) grouped[groupVal] = [];
      grouped[groupVal].push(email);
    });
    for (const [gname, emails] of Object.entries(grouped)) {
      csvGroups[gname] = {
        type: "CSV",
        emails: emails.map(e => ({ email: e, batch: "CSV" })),
      };
    }
  }

  const groupCount = Object.keys(csvGroups).length;
  const totalEmails = Object.values(csvGroups).reduce((sum, g) => sum + g.emails.length, 0);
  showMsg(`Created ${groupCount} group(s) with ${totalEmails} emails from CSV`);
  renderGroups();
}

function resetCsv() {
  csvData = { headers: [], rows: [] };
  csvGroups = {};
  document.getElementById("csv-file").value = "";
  document.getElementById("csv-config").style.display = "none";
  document.getElementById("csv-custom-split").style.display = "none";
  renderGroups();
}
