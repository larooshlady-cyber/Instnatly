// ===== TABS =====
function switchTab(name) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".tab-content").forEach(t => {
    const isActive = t.id === `tab-${name}`;
    t.classList.toggle("active", isActive);
    if (isActive) t.classList.add("animate-fadeIn");
  });
  if (name === "upload-leads" && selectedCampaign && !campaignLeads.length) loadCampaignLeads();
}

// ===== PAGE NAVIGATION =====
function switchPage(name) {
  document.querySelectorAll(".nav-tab").forEach(t => t.classList.toggle("active", t.dataset.page === name));
  document.querySelectorAll(".page").forEach(p => {
    const isActive = p.id === `page-${name}`;
    p.classList.toggle("active", isActive);
    if (isActive) p.classList.add("animate-fadeIn");
  });
  if (name === "analytics" && !analyticsLoaded) initAnalytics();
  if (name === "insights" && !insightsLoaded) initInsights();
  if (name === "accounts" && !accountsLoaded) initAccounts();
  if (name === "tokenhub" && !tokenHubLoaded) initTokenHub();
}

// ===== ACCOUNTS: SUB-TAB TOGGLE =====
function switchAcctTab(name) {
  document.querySelectorAll("#acct-tab-bar .tab").forEach(t => t.classList.toggle("active", t.dataset.atab === name));
  document.getElementById("acct-tab-cards").style.display = name === "cards" ? "block" : "none";
  document.getElementById("acct-tab-groups").style.display = name === "groups" ? "block" : "none";
  if (name === "groups") renderGroupManager();
}

// ===== TOKEN HUB: SUB-TAB TOGGLE =====
function switchThTab(name) {
  document.querySelectorAll("#th-tab-bar .tab").forEach(t =>
    t.classList.toggle("active", t.dataset.thtab === name)
  );
  document.querySelectorAll(".th-tab-content").forEach(t => {
    const isActive = t.id === `thtab-${name}`;
    t.classList.toggle("active", isActive);
    if (isActive) t.classList.add("animate-fadeIn");
  });
  if (name === "users") renderCrmUsersTable();
  if (name === "assignments") renderTokenAssignments();
  if (name === "activity") renderTokenActivityLog();
}
