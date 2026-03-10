// ===== GLOBAL VARIABLES =====
let campaigns = [];
let emailGroups = {};
let selectedCampaign = null;
let selectedGroup = null;

let customGroups = JSON.parse(localStorage.getItem("instantly_custom_groups") || "{}");
let csvGroups = {}; // CSV-imported groups stored here
let csvData = { headers: [], rows: [] };

let allAccounts = [];
let accountsLoaded = false;
let accountCampaignMap = {};
let selectedManagedGroup = null;

let templates = JSON.parse(localStorage.getItem("instantly_templates") || "[]");
let selectedTemplate = null;
let templateMode = "text"; // "text" or "html"
let colorMap = {}; // { originalHex: newHex }
let gmailPreviewMode = "original";

let analyticsLoaded = false;
let analyticsCampaigns = [];
let analyticsData = {};
let chartMetric = "sent";
let compSortCol = "sent";
let compSortDir = "desc";
let pickerSort = "date"; // status | name | date
let analyticsPresets = JSON.parse(localStorage.getItem("instantly_a_presets") || "[]");

let insightsLoaded = false;
let insightsCampaigns = [];
let insightsPickerSort = "date";
let insightsPresets = analyticsPresets; // shared with analytics

let tokenHubLoaded = false;
let tokenAssignments = JSON.parse(localStorage.getItem("instantly_token_assignments") || "[]");
let tokenActivityLog = JSON.parse(localStorage.getItem("instantly_token_activity") || "[]");
let tokenCsvData = { headers: [], rows: [] };
let crmUsersData = []; // Full CRM user objects
let crmUsersFiltered = [];
let crmUserSelectedIds = new Set();
let tokenSelectedIds = new Set();

let leadSearchLog = JSON.parse(localStorage.getItem("instantly_lead_log") || "[]");
let campaignNameMap = {};
let activeLeadIdx = -1;

let campaignSequenceSteps = [];
let campaignLeads = [];
let campaignLeadsFiltered = [];

let quickAssignOpen = false;
let newCampStep = 1;
let activePreset = null;
let leadCsvData = { headers: [], rows: [] };
let editingLead = null;
let crmGroups = [];
let crmGroupUsers = [];
let selectedCrmGroup = null;
let crmSyncing = false;
let selectedCrmGroupIds = new Set();
let analyticsDebounce = null;
let insightsDebounce = null;

// ===== SHARED UTILITY FUNCTIONS =====

function showMsg(text, type = "success") {
  const el = document.getElementById("msg");
  el.innerHTML = `<div class="msg ${type} animate-slideInDown">${text}</div>`;
  setTimeout(() => {
    const child = el.firstChild;
    if (child) { child.style.transition = "opacity 0.3s ease"; child.style.opacity = "0"; setTimeout(() => el.innerHTML = "", 300); }
  }, 3500);
}

const STATUS_MAP = { 1: "Active", 0: "Paused", 2: "Completed", 3: "Completed", "-1": "Draft", "-2": "Archived" };
const STATUS_ORDER = { 0: 0, "-1": 0, 1: 1, 2: 2, 3: 2, "-2": 3 };
function statusLabel(s) { return STATUS_MAP[s] ?? `Status ${s}`; }
function statusFilter(s) {
  if (s === 1) return "active";
  if (s === 0 || s === -1) return "paused";
  if (s === 2 || s === 3) return "completed";
  if (s === -2) return "archived";
  return "other";
}
function fmtDate(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { headers: [], rows: [] };

  // Detect delimiter
  const firstLine = lines[0];
  const delim = firstLine.includes("\t") ? "\t" : ",";

  const headers = firstLine.split(delim).map(h => h.replace(/^["']|["']$/g, "").trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(delim).map(v => v.replace(/^["']|["']$/g, "").trim());
    if (vals.some(v => v)) rows.push(vals);
  }
  return { headers, rows };
}

function pct(num, denom) {
  if (!denom) return "0.0";
  return ((num / denom) * 100).toFixed(1);
}

function rateClass(val, good, warn) {
  if (val >= good) return "rate-good";
  if (val >= warn) return "rate-warn";
  return "rate-bad";
}

// ===== SHARED MULTI-SELECT PICKER FUNCTIONS =====

function toggleMsPicker(prefix) {
  const trigger = document.getElementById(`${prefix}-ms-trigger`);
  const dropdown = document.getElementById(`${prefix}-ms-dropdown`);
  const isOpen = dropdown.classList.contains("open");
  document.querySelectorAll(".ms-picker-dropdown").forEach(d => d.classList.remove("open"));
  document.querySelectorAll(".ms-picker-trigger").forEach(t => t.classList.remove("open"));
  if (!isOpen) {
    dropdown.classList.add("open");
    trigger.classList.add("open");
    document.getElementById(`${prefix}-ms-search`).focus();
  }
}

function filterMsPicker(prefix) {
  const search = document.getElementById(`${prefix}-ms-search`).value.toLowerCase();
  document.querySelectorAll(`#${prefix}-ms-list .ms-picker-item`).forEach(item => {
    item.style.display = (item.dataset.name || "").toLowerCase().includes(search) ? "flex" : "none";
  });
}

function renderMsPicker(prefix, campaignsArr) {
  const listEl = document.getElementById(`${prefix}-ms-list`);
  const search = document.getElementById(`${prefix}-ms-search`)?.value?.toLowerCase() || "";
  listEl.innerHTML = campaignsArr.map((c, i) => {
    const visible = !search || c.name.toLowerCase().includes(search);
    return `<div class="ms-picker-item ${c.checked ? "checked" : ""}" data-name="${c.name}" style="${visible ? "" : "display:none;"}" onclick="toggleMsItem('${prefix}',${i})">
      <input type="checkbox" ${c.checked ? "checked" : ""} style="pointer-events:none;">
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${c.name}</span>
      <span class="status status-${c.status}" style="font-size:9px;">${statusLabel(c.status)}</span>
    </div>`;
  }).join("");
  renderMsTags(prefix, campaignsArr);
}

function renderMsTags(prefix, campaignsArr) {
  const tagsEl = document.getElementById(`${prefix}-ms-tags`);
  const countEl = document.getElementById(`${prefix}-ms-count`);
  const selected = campaignsArr.filter(c => c.checked);
  if (!selected.length) {
    tagsEl.innerHTML = `<span class="ms-picker-placeholder">Select campaigns...</span>`;
    countEl.textContent = "";
    return;
  }
  const maxTags = selected.length <= 3 ? selected.length : 2;
  tagsEl.innerHTML = selected.slice(0, maxTags).map(c => {
    const idx = campaignsArr.indexOf(c);
    const short = c.name.length > 20 ? c.name.slice(0, 18) + "..." : c.name;
    return `<span class="ms-picker-tag">${short}<span class="ms-tag-x" onclick="event.stopPropagation();toggleMsItem('${prefix}',${idx})">&times;</span></span>`;
  }).join("");
  countEl.textContent = `${selected.length} selected`;
}

function toggleMsItem(prefix, idx) {
  if (prefix === "a") {
    analyticsCampaigns[idx].checked = !analyticsCampaigns[idx].checked;
    renderMsPicker("a", analyticsCampaigns);
    scheduleAnalyticsReload();
  } else if (prefix === "i") {
    insightsCampaigns[idx].checked = !insightsCampaigns[idx].checked;
    renderMsPicker("i", insightsCampaigns);
    clearTimeout(insightsDebounce);
    insightsDebounce = setTimeout(() => loadInsights(), 400);
  }
}

// ===== SHARED PERSISTENCE HELPERS =====

function persistCustomGroups() { localStorage.setItem("instantly_custom_groups", JSON.stringify(customGroups)); }

function persistTemplates() {
  localStorage.setItem("instantly_templates", JSON.stringify(templates));
  renderTemplateList();
}

function persistTokenAssignments() {
  localStorage.setItem("instantly_token_assignments", JSON.stringify(tokenAssignments));
  updateTokenMetrics();
}
function persistTokenActivity() {
  localStorage.setItem("instantly_token_activity", JSON.stringify(tokenActivityLog));
}

// ===== SHARED GROUP HELPER =====

function getAllGroups() {
  const all = {};
  for (const [k, v] of Object.entries(emailGroups)) all[k] = v;
  for (const [k, v] of Object.entries(csvGroups)) all[k] = v;
  for (const [k, v] of Object.entries(customGroups)) all[k] = v;
  return all;
}

// ===== SHARED LEAD STATUS HELPERS =====

const LEAD_STATUS_MAP = { 1: "Active", 0: "Paused", "-1": "Unsubscribed", 2: "Interested", 3: "Meeting Booked", "-2": "Do Not Contact" };
function leadStatusLabel(s) { return LEAD_STATUS_MAP[s] ?? `Status ${s}`; }
function leadStatusColor(s) {
  if (s === 1) return "#12B76A";
  if (s === 2 || s === 3) return "#7F56D9";
  if (s === -1 || s === -2) return "#F04438";
  return "#98A2B3";
}

// ===== SHARED ANALYTICS HELPERS =====

function aggregateOverviews(items) {
  const keys = ["open_count", "open_count_unique", "link_click_count", "link_click_count_unique",
    "reply_count", "reply_count_unique", "reply_count_automatic", "bounced_count", "unsubscribed_count",
    "emails_sent_count", "contacted_count", "new_leads_contacted_count",
    "total_opportunities", "total_opportunity_value", "total_interested",
    "total_meeting_booked", "total_meeting_completed", "total_closed"];
  const result = {};
  keys.forEach(k => result[k] = items.reduce((s, i) => s + (i[k] || 0), 0));
  return result;
}

// ===== SHARED LINK BUILDER =====

function buildLink(template, a) {
  let link = template
    .replace(/{username}/g, encodeURIComponent(a.username || ""))
    .replace(/{email}/g, encodeURIComponent(a.email || ""))
    .replace(/{token}/g, encodeURIComponent(a.token || ""))
    .replace(/{campaign_tag}/g, encodeURIComponent(a.campaign_tag || ""))
    .replace(/{promo_link}/g, encodeURIComponent(a.promo_link || ""))
    .replace(/{nickname}/g, encodeURIComponent(a.nickname || ""))
    .replace(/{country}/g, encodeURIComponent(a.country || ""));
  const utmSource = document.getElementById("th-utm-source")?.value;
  const utmMedium = document.getElementById("th-utm-medium")?.value;
  const utmCampaign = document.getElementById("th-utm-campaign")?.value;
  const utmParts = [];
  if (utmSource) utmParts.push(`utm_source=${encodeURIComponent(utmSource)}`);
  if (utmMedium) utmParts.push(`utm_medium=${encodeURIComponent(utmMedium)}`);
  if (utmCampaign) utmParts.push(`utm_campaign=${encodeURIComponent(utmCampaign)}`);
  if (utmParts.length) link += (link.includes("?") ? "&" : "?") + utmParts.join("&");
  return link;
}

// ===== SHARED TOKEN HELPER =====

function generateRandomToken(length = 12) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < length; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  return result;
}

// ===== SHARED TIME FORMATTING =====

function formatTimeAgo(ts) {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

// ===== PRESETS CONSTANT =====

const PRESETS = [
  {
    id: "conservative", name: "Conservative / Safe",
    desc: "High gap, low volume. Best for new domains or cold start.",
    gap: 25, perAccount: 15,
  },
  {
    id: "moderate", name: "Moderate",
    desc: "Balanced gap and volume for warmed-up accounts.",
    gap: 18, perAccount: 25,
  },
  {
    id: "aggressive", name: "Aggressive",
    desc: "Lower gap, higher throughput. For fully warmed accounts only.",
    gap: 10, perAccount: 35,
  },
  {
    id: "max24h", name: "Max 24h Coverage",
    desc: "Spread emails across full 24h to maximize volume safely.",
    gap: 0, perAccount: 0, custom: true,
  },
];

// ===== PERFORMANCE METRICS CONSTANT =====

const PERF_METRICS = [
  { key: "openRate", label: "Open %", color: "#12B76A", fmt: v => v.toFixed(1) + "%" },
  { key: "clickRate", label: "Click %", color: "#7F56D9", fmt: v => v.toFixed(1) + "%" },
  { key: "replyRate", label: "Reply %", color: "#0E7090", fmt: v => v.toFixed(2) + "%" },
  { key: "bounceRate", label: "Bounce %", color: "#F04438", fmt: v => v.toFixed(1) + "%" },
];

// ===== MS PICKER DOCUMENT LISTENER =====

document.addEventListener("click", function(e) {
  if (!e.target.closest(".ms-picker")) {
    document.querySelectorAll(".ms-picker-dropdown").forEach(d => d.classList.remove("open"));
    document.querySelectorAll(".ms-picker-trigger").forEach(t => t.classList.remove("open"));
  }
});
