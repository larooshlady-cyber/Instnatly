// ===== TEMPLATES =====
// Extracted from index.html — all template page functions

function setTemplateMode(mode) {
  templateMode = mode;
  document.querySelectorAll("#tmpl-mode-toggle span").forEach(s => s.classList.toggle("active", s.dataset.mode === mode));
  // Update current template's mode
  if (selectedTemplate !== null) {
    templates[selectedTemplate].mode = mode;
  }
  renderTemplatePreview();
}

function renderTemplateList() {
  const el = document.getElementById("tmpl-list");
  if (!templates.length) { el.innerHTML = `<div class="loading">No templates yet</div>`; return; }
  el.innerHTML = templates.map((t, i) => {
    const cls = selectedTemplate === i ? "active" : "";
    const subPreview = (t.subject || "").slice(0, 40) || "(no subject)";
    const modeBadge = t.mode === "html" ? `<span class="group-badge badge-html" style="font-size:9px;padding:1px 5px;">HTML</span>` : "";
    return `<div class="tmpl-card ${cls}" onclick="selectTemplate(${i})">
      <div class="tmpl-card-name">${t.name || "Untitled"} ${modeBadge}</div>
      <div class="tmpl-card-meta">${subPreview}</div>
    </div>`;
  }).join("");
}

function selectTemplate(idx) {
  selectedTemplate = idx;
  const t = templates[idx];
  document.getElementById("tmpl-editor-panel").style.display = "block";
  document.getElementById("tmpl-name").value = t.name || "";
  document.getElementById("tmpl-subject").value = t.subject || "";
  document.getElementById("tmpl-body").value = t.body || "";
  templateMode = t.mode || "text";
  document.querySelectorAll("#tmpl-mode-toggle span").forEach(s => s.classList.toggle("active", s.dataset.mode === templateMode));
  renderTemplatePreview();
  renderTemplateList();
}

function newTemplate() {
  templates.push({ name: "New Template", subject: "", body: "", mode: "text" });
  persistTemplates();
  selectTemplate(templates.length - 1);
}

function saveTemplate() {
  if (selectedTemplate === null) return;
  templates[selectedTemplate] = {
    name: document.getElementById("tmpl-name").value || "Untitled",
    subject: document.getElementById("tmpl-subject").value,
    body: document.getElementById("tmpl-body").value,
    mode: templateMode,
  };
  persistTemplates();
  showMsg("Template saved");
}

function deleteTemplate() {
  if (selectedTemplate === null) return;
  if (!confirm("Delete this template?")) return;
  templates.splice(selectedTemplate, 1);
  selectedTemplate = null;
  persistTemplates();
  document.getElementById("tmpl-editor-panel").style.display = "none";
}

function resolveSpintax(text) {
  return text.replace(/\{\{random\s*\|([^}]+)\}\}/gi, (_, opts) => {
    const options = opts.split("|").map(o => o.trim()).filter(Boolean);
    return options.length ? options[Math.floor(Math.random() * options.length)] : "";
  });
}

function highlightSpintax(text) {
  // Show spintax as highlighted, resolve one random option for display
  let html = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  html = html.replace(/\{\{random\s*\|([^}]+)\}\}/gi, (_, opts) => {
    const options = opts.split("|").map(o => o.trim()).filter(Boolean);
    const chosen = options.length ? options[Math.floor(Math.random() * options.length)] : "";
    return `<span class="spin-highlight" title="Options: ${options.join(', ')}">${chosen}</span>`;
  });
  // Highlight variables
  html = html.replace(/\{\{(\w+)\}\}/g, '<span class="spin-highlight" style="background:#FFFAEB;color:#B54708;">{{$1}}</span>');
  return html.replace(/\n/g, "<br>");
}

function renderTemplatePreview() {
  const subject = document.getElementById("tmpl-subject").value;
  const body = document.getElementById("tmpl-body").value;
  document.getElementById("tmpl-preview-subject").innerHTML = highlightSpintax(subject);

  const previewEl = document.getElementById("tmpl-preview-body");
  const gmailToggle = document.getElementById("gmail-mode-toggle");
  const colormapEl = document.getElementById("tmpl-colormap");

  if (templateMode === "html") {
    gmailToggle.style.display = "";
    colormapEl.style.display = "";
    // Scan colors for the color map swatches
    scanTemplateColors();
    // Resolve spintax in HTML, then apply Gmail mode
    let resolved = resolveSpintax(body);
    if (gmailPreviewMode === "dark") {
      resolved = gmailDarkInvert(resolved);
    }
    previewEl.innerHTML = `<iframe id="tmpl-html-iframe" style="width:100%;min-height:200px;border:none;border-radius:6px;"></iframe>`;
    const iframe = document.getElementById("tmpl-html-iframe");
    iframe.srcdoc = resolved;
    iframe.onload = () => {
      iframe.style.height = (iframe.contentDocument.body.scrollHeight + 20) + "px";
    };
  } else {
    gmailToggle.style.display = "none";
    colormapEl.style.display = "none";
    previewEl.classList.remove("gmail-dark");
    previewEl.innerHTML = highlightSpintax(body);
  }
}

function setGmailMode(mode) {
  gmailPreviewMode = mode;
  document.querySelectorAll("#gmail-mode-toggle span").forEach(s => s.classList.toggle("active", s.dataset.gmode === mode));
  const previewEl = document.getElementById("tmpl-preview-body");
  previewEl.classList.toggle("gmail-dark", mode === "dark");
  renderTemplatePreview();
}

function copyTemplateHtml() {
  const body = document.getElementById("tmpl-body").value;
  if (!body.trim()) { showMsg("Nothing to copy", "error"); return; }
  const resolved = templateMode === "html" ? resolveSpintax(body) : body;
  navigator.clipboard.writeText(resolved).then(() => {
    showMsg("HTML copied to clipboard", "success");
  }).catch(() => {
    // Fallback
    const ta = document.createElement("textarea");
    ta.value = resolved;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showMsg("HTML copied to clipboard", "success");
  });
}

// ===== COLOR MAP (scan & replace) =====

function normalizeHex(str) {
  str = (str || "").trim().toLowerCase();
  // 3-char hex
  let m = str.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (m) return "#" + m[1]+m[1]+m[2]+m[2]+m[3]+m[3];
  // 6-char hex
  m = str.match(/^#[0-9a-f]{6}$/);
  if (m) return str;
  // rgb()
  m = str.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/);
  if (m) return "#" + [+m[1],+m[2],+m[3]].map(v => v.toString(16).padStart(2,"0")).join("");
  // Named
  const named = { white:"#ffffff", black:"#000000", red:"#ff0000", green:"#008000", blue:"#0000ff",
    yellow:"#ffff00", gray:"#808080", grey:"#808080", silver:"#c0c0c0", orange:"#ffa500",
    purple:"#800080", navy:"#000080", maroon:"#800000", teal:"#008080", aqua:"#00ffff" };
  if (named[str]) return named[str];
  return null;
}

function scanTemplateColors() {
  const body = document.getElementById("tmpl-body").value;
  const found = new Map(); // hex -> count

  // Scan hex colors
  const hexRe = /#[0-9a-fA-F]{3,6}\b/g;
  let m;
  while ((m = hexRe.exec(body)) !== null) {
    const n = normalizeHex(m[0]);
    if (n) found.set(n, (found.get(n) || 0) + 1);
  }

  // Scan rgb()
  const rgbRe = /rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)/g;
  while ((m = rgbRe.exec(body)) !== null) {
    const n = normalizeHex(m[0]);
    if (n) found.set(n, (found.get(n) || 0) + 1);
  }

  // Scan bgcolor attributes
  const bgcRe = /bgcolor\s*=\s*["']([^"']+)["']/gi;
  while ((m = bgcRe.exec(body)) !== null) {
    const n = normalizeHex(m[1].startsWith("#") ? m[1] : "#" + m[1]);
    if (n) found.set(n, (found.get(n) || 0) + 1);
  }

  // Sort by frequency (most used first)
  const sorted = [...found.entries()].sort((a, b) => b[1] - a[1]);

  // Keep existing mappings, add new ones
  const newMap = {};
  for (const [hex] of sorted) {
    newMap[hex] = colorMap[hex] || hex;
  }
  colorMap = newMap;

  renderColorSwatches();
}

function renderColorSwatches() {
  const container = document.getElementById("colormap-swatches");
  const entries = Object.entries(colorMap);
  if (!entries.length) {
    container.innerHTML = `<span style="font-size:11px;color:var(--gray-400);">No colors found</span>`;
    return;
  }
  container.innerHTML = entries.map(([orig, cur]) => {
    const changed = orig !== cur;
    return `<div class="cmap-item">
      <div class="cmap-swatch" style="background:${cur};${changed ? "border-color:var(--primary-500);box-shadow:0 0 0 2px var(--primary-200);" : ""}">
        <input type="color" value="${cur}" onchange="changeColor('${orig}', this.value)">
      </div>
      <div class="cmap-hex">${cur.toUpperCase().slice(0,7)}</div>
      ${changed ? `<div style="font-size:8px;color:var(--primary-600);cursor:pointer;" onclick="changeColor('${orig}','${orig}')" title="Reset">reset</div>` : ""}
    </div>`;
  }).join("");
}

function changeColor(originalHex, newHex) {
  colorMap[originalHex] = newHex.toLowerCase();

  // Apply all color replacements to the actual HTML source
  let html = document.getElementById("tmpl-body").value;
  for (const [orig, replacement] of Object.entries(colorMap)) {
    if (orig === replacement) continue;
    // Replace 6-char hex (case insensitive)
    const escaped = orig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(new RegExp(escaped, "gi"), replacement);
    // Also replace 3-char shorthand if applicable
    if (orig.length === 7 && orig[1]===orig[2] && orig[3]===orig[4] && orig[5]===orig[6]) {
      const short = "#" + orig[1] + orig[3] + orig[5];
      html = html.replace(new RegExp(short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), replacement);
    }
  }
  document.getElementById("tmpl-body").value = html;

  // Re-scan to update swatches with new state
  scanTemplateColors();
  renderTemplatePreview();
}

function gmailDarkInvert(htmlStr) {
  // Gmail dark mode algorithm: invert light backgrounds to dark, dark text to light
  // Parse colors and invert luminance
  function parseColor(str) {
    str = (str || "").trim().toLowerCase();
    if (str === "transparent" || str === "inherit" || str === "initial" || !str) return null;
    // Hex
    let m = str.match(/^#([0-9a-f]{3,8})$/);
    if (m) {
      let hex = m[1];
      if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
      if (hex.length === 6 || hex.length === 8) {
        return { r: parseInt(hex.slice(0,2),16), g: parseInt(hex.slice(2,4),16), b: parseInt(hex.slice(4,6),16) };
      }
    }
    // rgb/rgba
    m = str.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) return { r: +m[1], g: +m[2], b: +m[3] };
    // Named colors (common ones)
    const named = { white:[255,255,255], black:[0,0,0], red:[255,0,0], green:[0,128,0], blue:[0,0,255],
      yellow:[255,255,0], gray:[128,128,128], grey:[128,128,128], silver:[192,192,192],
      navy:[0,0,128], maroon:[128,0,0], olive:[128,128,0], teal:[0,128,128], aqua:[0,255,255],
      orange:[255,165,0], purple:[128,0,128], fuchsia:[255,0,255] };
    if (named[str]) return { r: named[str][0], g: named[str][1], b: named[str][2] };
    return null;
  }

  function luminance(c) { return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255; }

  function invertColor(c) {
    // Gmail-style: invert luminance while preserving hue
    const lum = luminance(c);
    if (lum > 0.7) {
      // Light color -> make dark (Gmail uses #1f1f1f for white bg)
      const factor = 0.15 + (1 - lum) * 0.3;
      return { r: Math.round(c.r * factor), g: Math.round(c.g * factor), b: Math.round(c.b * factor) };
    } else if (lum < 0.3) {
      // Dark color -> make light
      const factor = 0.85 + lum * 0.4;
      return { r: Math.round(255 - (255 - c.r) * (1 - factor)), g: Math.round(255 - (255 - c.g) * (1 - factor)), b: Math.round(255 - (255 - c.b) * (1 - factor)) };
    } else {
      // Mid-range -> slight shift
      const target = 1 - lum;
      const shift = target - lum;
      return {
        r: Math.round(Math.min(255, Math.max(0, c.r + shift * 200))),
        g: Math.round(Math.min(255, Math.max(0, c.g + shift * 200))),
        b: Math.round(Math.min(255, Math.max(0, c.b + shift * 200)))
      };
    }
  }

  function toHex(c) { return "#" + [c.r,c.g,c.b].map(v => v.toString(16).padStart(2,"0")).join(""); }

  // Replace color values in inline styles and style tags
  function replaceColors(css) {
    // Match color and background-color properties
    return css.replace(/((?:background-color|background|color|border-color|border)\s*:\s*)([^;}"']+)/gi, (full, prop, val) => {
      // Handle compound values like "background: #fff url(...)" -- only replace color part
      const replaced = val.replace(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|white|black|silver|gray|grey|navy|maroon|olive|teal|aqua|orange|purple|fuchsia|red|green|blue|yellow)\b/gi, (colorStr) => {
        const c = parseColor(colorStr);
        if (!c) return colorStr;
        return toHex(invertColor(c));
      });
      return prop + replaced;
    });
  }

  // Also handle bgcolor attribute
  let result = htmlStr.replace(/bgcolor\s*=\s*["']([^"']+)["']/gi, (full, val) => {
    const c = parseColor(val);
    if (!c) return full;
    return `bgcolor="${toHex(invertColor(c))}"`;
  });

  // Replace inline styles and <style> blocks
  result = replaceColors(result);

  // Add Gmail dark mode body defaults
  result = result.replace(/<body/i, '<body data-gmail-dark="1"');
  // Inject dark mode base style
  const darkBase = `<style>body[data-gmail-dark]{background:#1f1f1f!important;color:#e3e3e3!important;} a{color:#8ab4f8!important;}</style>`;
  if (result.includes("</head>")) {
    result = result.replace("</head>", darkBase + "</head>");
  } else {
    result = darkBase + result;
  }

  return result;
}

function insertSpintax() {
  const ta = document.getElementById("tmpl-body");
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const text = ta.value;
  const insert = "{{random | option 1 | option 2 | option 3}}";
  ta.value = text.slice(0, start) + insert + text.slice(end);
  ta.selectionStart = start + 10; // position after "{{random | "
  ta.selectionEnd = start + 18; // select "option 1"
  ta.focus();
  renderTemplatePreview();
}

function insertVar(name) {
  const ta = document.getElementById("tmpl-body");
  const start = ta.selectionStart;
  const text = ta.value;
  const insert = `{{${name}}}`;
  ta.value = text.slice(0, start) + insert + text.slice(ta.selectionEnd);
  ta.selectionStart = ta.selectionEnd = start + insert.length;
  ta.focus();
  renderTemplatePreview();
}
