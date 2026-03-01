const express = require("express");
const path = require("path");
const fs = require("fs");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const API_KEY = "ZmFmMjA3YWItNDE1Zi00NjU2LWE1YzctZjMwZmQxNmY2MDJlOkNHQ3FCRU54Q0t4Tg==";
const BASE = "https://api.instantly.ai/api/v2";

const headers = {
  Authorization: `Bearer ${API_KEY}`,
  "Content-Type": "application/json",
};

// CRM integration
const CRM_BASE = "https://cms-api.mybc.game";
let crmToken = null;

async function getCrmToken() {
  if (crmToken) return crmToken;
  const resp = await fetch(`${CRM_BASE}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "mick@mybc.game", password: "Davit1234" }),
  });
  const data = await resp.json();
  crmToken = data.data?.tokens?.accessToken;
  return crmToken;
}

// Load email groups from the parsed Excel
const emailGroups = JSON.parse(
  fs.readFileSync(path.join(__dirname, "email_groups.json"), "utf-8")
);

// Helper: fetch campaign details
async function getCampaign(id) {
  const resp = await fetch(`${BASE}/campaigns/${id}`, { headers });
  if (!resp.ok) throw new Error(await resp.text());
  return resp.json();
}

// Helper: update campaign email_list via PATCH
async function patchCampaignEmails(id, emailList) {
  const resp = await fetch(`${BASE}/campaigns/${id}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ email_list: emailList }),
  });
  if (!resp.ok) throw new Error(await resp.text());
  return resp.json();
}

// Helper: paginate through all items
async function fetchAll(endpoint) {
  let all = [];
  let startingAfter = undefined;

  while (true) {
    const url = new URL(`${BASE}/${endpoint}`);
    url.searchParams.set("limit", "100");
    if (startingAfter) url.searchParams.set("starting_after", startingAfter);

    const resp = await fetch(url.toString(), { headers });
    if (!resp.ok) throw new Error(await resp.text());
    const data = await resp.json();
    const items = data.items || [];

    if (items.length === 0) break;
    all = all.concat(items);

    if (!data.next_starting_after) break;
    startingAfter = data.next_starting_after;
  }

  return all;
}

// Serve email groups
app.get("/api/email-groups", (req, res) => {
  res.json(emailGroups);
});

// List campaigns
app.get("/api/campaigns", async (req, res) => {
  try {
    res.json(await fetchAll("campaigns"));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create campaign
app.post("/api/campaigns", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/campaigns`, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get single campaign
app.get("/api/campaigns/:id", async (req, res) => {
  try {
    res.json(await getCampaign(req.params.id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List accounts
app.get("/api/accounts", async (req, res) => {
  try {
    res.json(await fetchAll("accounts"));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Assign emails to a campaign (merge with existing)
app.post("/api/campaigns/:id/assign", async (req, res) => {
  try {
    const { emails } = req.body;
    const campaign = await getCampaign(req.params.id);
    const existing = new Set(campaign.email_list || []);
    emails.forEach((e) => existing.add(e));
    const updated = await patchCampaignEmails(req.params.id, [...existing]);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update campaign settings (PATCH any fields)
app.patch("/api/campaigns/:id", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/campaigns/${req.params.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Analytics: overview (all or single campaign)
app.get("/api/analytics/overview", async (req, res) => {
  try {
    const url = new URL(`${BASE}/campaigns/analytics/overview`);
    if (req.query.id) url.searchParams.set("id", req.query.id);
    const resp = await fetch(url.toString(), { headers });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Analytics: daily (all or single campaign, with date range)
app.get("/api/analytics/daily", async (req, res) => {
  try {
    const url = new URL(`${BASE}/campaigns/analytics/daily`);
    if (req.query.id) url.searchParams.set("id", req.query.id);
    if (req.query.start_date) url.searchParams.set("start_date", req.query.start_date);
    if (req.query.end_date) url.searchParams.set("end_date", req.query.end_date);
    url.searchParams.set("limit", "100");
    const resp = await fetch(url.toString(), { headers });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Analytics: steps (all or single campaign)
app.get("/api/analytics/steps", async (req, res) => {
  try {
    const url = new URL(`${BASE}/campaigns/analytics/steps`);
    if (req.query.id) url.searchParams.set("id", req.query.id);
    const resp = await fetch(url.toString(), { headers });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Remove emails from a campaign
app.post("/api/campaigns/:id/unassign", async (req, res) => {
  try {
    const { emails } = req.body;
    const campaign = await getCampaign(req.params.id);
    const toRemove = new Set(emails);
    const remaining = (campaign.email_list || []).filter((e) => !toRemove.has(e));
    const updated = await patchCampaignEmails(req.params.id, remaining);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Lead search: proxy POST to /leads/list
app.post("/api/leads/search", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/leads/list`, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create a lead in a campaign
app.post("/api/leads", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/leads`, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List leads for a campaign (with pagination)
app.post("/api/leads/list", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/leads/list`, {
      method: "POST",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete leads by IDs
app.delete("/api/leads", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/leads`, {
      method: "DELETE",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update a lead
app.patch("/api/leads/:id", async (req, res) => {
  try {
    const resp = await fetch(`${BASE}/leads/${req.params.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) throw new Error(await resp.text());
    res.json(await resp.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CRM: list groups
app.get("/api/crm/groups", async (req, res) => {
  try {
    const token = await getCrmToken();
    let all = [];
    let page = 0;
    while (true) {
      const resp = await fetch(`${CRM_BASE}/groups?page=${page}&size=100`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error(await resp.text());
      const data = await resp.json();
      const items = data.data || [];
      all = all.concat(items);
      if (page >= (data.totalPages || 1) - 1) break;
      page++;
    }
    res.json(all);
  } catch (err) {
    crmToken = null;
    res.status(500).json({ error: err.message });
  }
});

// CRM: get group users
app.get("/api/crm/groups/:id/users", async (req, res) => {
  try {
    const token = await getCrmToken();
    let all = [];
    let page = 0;
    while (true) {
      const resp = await fetch(
        `${CRM_BASE}/groups/${req.params.id}/users?page=${page}&size=100`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!resp.ok) throw new Error(await resp.text());
      const data = await resp.json();
      const items = data.data || [];
      all = all.concat(items);
      if (page >= (data.totalPages || 1) - 1) break;
      page++;
    }
    res.json(all);
  } catch (err) {
    crmToken = null;
    res.status(500).json({ error: err.message });
  }
});

// CRM users cache (5 min TTL)
let crmUsersCache = null;
let crmUsersCacheTime = 0;
const CRM_CACHE_TTL = 5 * 60 * 1000;

// CRM: list all users (full data — country, balance, deposits, UTM, etc.)
app.get("/api/crm/users", async (req, res) => {
  try {
    // Return cached data if fresh
    if (crmUsersCache && Date.now() - crmUsersCacheTime < CRM_CACHE_TTL && !req.query.refresh) {
      return res.json(crmUsersCache);
    }

    const token = await getCrmToken();
    // First page to get totalPages
    const firstResp = await fetch(`${CRM_BASE}/users?page=0&size=100`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!firstResp.ok) throw new Error(await firstResp.text());
    const firstData = await firstResp.json();
    const totalPages = firstData.totalPages || 1;
    let all = firstData.data || [];

    // Fetch remaining pages in parallel batches of 5
    for (let batch = 1; batch < totalPages; batch += 5) {
      const pages = [];
      for (let p = batch; p < Math.min(batch + 5, totalPages); p++) {
        pages.push(
          fetch(`${CRM_BASE}/users?page=${p}&size=100`, {
            headers: { Authorization: `Bearer ${token}` },
          }).then(r => r.ok ? r.json() : Promise.reject(new Error("Page " + p + " failed")))
        );
      }
      const results = await Promise.all(pages);
      results.forEach(d => { all = all.concat(d.data || []); });
    }

    crmUsersCache = all;
    crmUsersCacheTime = Date.now();
    res.json(all);
  } catch (err) {
    crmToken = null;
    res.status(500).json({ error: err.message });
  }
});

// CRM: get single user by ID
app.get("/api/crm/users/:id", async (req, res) => {
  try {
    const token = await getCrmToken();
    const resp = await fetch(`${CRM_BASE}/users/${req.params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) throw new Error(await resp.text());
    const data = await resp.json();
    res.json(data.data || data);
  } catch (err) {
    crmToken = null;
    res.status(500).json({ error: err.message });
  }
});

const PORT = 3456;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
