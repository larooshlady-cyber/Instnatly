// ===== APP INITIALIZATION =====
// All code that executes at page load: event listeners, IIFEs, render calls, data loading.

// --- Multi-select picker: close on outside click (from line 4298) ---
document.addEventListener("click", function(e) {
  if (!e.target.closest(".ms-picker")) {
    document.querySelectorAll(".ms-picker-dropdown").forEach(d => d.classList.remove("open"));
    document.querySelectorAll(".ms-picker-trigger").forEach(t => t.classList.remove("open"));
  }
});

// --- Initial template render (from line 4231) ---
renderTemplateList();

// --- Lead search: enter key listener (from line 6447) ---
document.getElementById("lead-search").addEventListener("keydown", function(e) {
  if (e.key === "Enter") searchLead();
});

// --- Restore most recent lead lookup from log (IIFE, from line 6452) ---
(function restoreLastLead() {
  try {
    if (leadSearchLog.length && leadSearchLog[0].entries?.length) {
      const last = leadSearchLog[0];
      activeLeadIdx = 0;
      document.getElementById("lead-search").value = last.email;
      buildCampaignNameMap();
      renderLeadResults(last.email, last.entries);
      document.getElementById("lead-search-status").textContent =
        `Found in ${last.entries.length} campaign(s)`;
    }
  } catch {}
})();

// --- Render recent lead searches (from line 6466) ---
renderLeadRecent();

// --- Campaign & group event listeners (from line 6469) ---
document.getElementById("campaign-search").addEventListener("input", renderCampaigns);
document.getElementById("campaign-filter").addEventListener("change", renderCampaigns);
document.getElementById("campaign-sort").addEventListener("change", renderCampaigns);
document.getElementById("group-filter").addEventListener("change", renderGroups);

// --- Initial data loading (from line 6475) ---
loadCampaigns();
loadGroups();
