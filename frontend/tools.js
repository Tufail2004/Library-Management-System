const methods = [["cash", "Cash"], "UPI", ["card", "Debit or credit card"], ["bank", "Bank transfer"]];
const encode = (value) => encodeURIComponent(value);
function options(fields, initial = {}) {
  const f = el("form", "row", ...fields);
  for (const [key, value] of Object.entries(initial)) {
    const input = f.elements.namedItem(key);
    if (input && value != null) input.value = value;
  }
  f.onsubmit = (e) => e.preventDefault();
  return f;
}
function query(f) {
  return new URLSearchParams(new FormData(f));
}
function paged(path, filters, view) {
  const output = stack();
  function load(page = 1) {
    const q = query(filters);
    q.set("page", page);
    return render(output, async () => {
      const data = await apiRequest(path + "?" + q);
      return stack(
        view(data, () => load(page)),
        pagination(data, load)
      );
    });
  }
  filters.oninput = debounce(() => load());
  filters.onsubmit = (e) => {
    e.preventDefault();
    load();
  };
  load();
  return { node: stack(filters, output), load };
}
function dialogConfirm(title, message, label, run) {
  return ask(title, [el("p", "", message)], label, run);
}
function printPage(title, content) {
  const paper = el("section", "paper", content);
  document.body.append(paper);
  const before = document.title;
  const style = el(
    "style",
    "",
    "@media print {dialog[open],dialog::backdrop {display:none!important;background:transparent}}"
  );
  document.head.append(style);
  document.title = title;
  window.print();
  document.title = before;
  style.remove();
  paper.remove();
}
function printReceipt(t) {
  printPage(
    t.receipt,
    stack(
      el("h1", "", settings.name),
      settings.address || "",
      settings.phone || "",
      el("h2", "", t.type + " · " + t.receipt),
      stamp(t.at),
      t.title,
      t.category + " · " + t.method,
      el("h2", "", cash(t.amount)),
      t.locker ? "Includes locker fees of " + cash(t.locker) : null
    )
  );
}
function payment(title, path, amount, refresh) {
  ask(
    title,
    [
      field("amount", "Amount in INR", "number", amount / 100, true),
      field("method", "Payment method", methods),
    ],
    "Record payment",
    async (data) => {
      const saved = await send(path, { ...data, paymentMethod: data.method });
      await refresh();
      if (saved.receipt)
        modal(
          "Payment recorded",
          cash(saved.receipt.amount),
          button("Print / Save PDF", () => printReceipt(saved.receipt))
        );
    }
  );
}
async function qrCode(text) {
  const qr = (await import("./qr.mjs")).default;
  const image = el("img", "qr");
  image.alt = "QR code for " + text;
  image.src = await qr.toDataURL(text, { width: 184, margin: 3 });
  return image;
}
function scanner(title, onCode, camera = false) {
  const video = el("video");
  video.playsInline = true;
  video.muted = true;
  video.hidden = true;
  const input = field("code", "Scan with USB or type a code", "text", "", true);
  const info = el("p", "muted");
  info.role = "status";
  let controls,
    reader,
    version = 0,
    last = "",
    at = 0,
    working = false;
  const d = modal(
    title,
    video,
    info,
    form([input], "Use code", (data) => receive(data.code))
  );
  const switcher = button("Switch camera", async () => {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (x) => x.kind === "videoinput"
    );
    if (devices.length < 2) throw Error("One camera available.");
    const id = video.srcObject?.getVideoTracks()[0].getSettings().deviceId;
    await startCamera(
      devices[(devices.findIndex((x) => x.deviceId === id) + 1) % devices.length].deviceId
    );
  });
  switcher.hidden = true;
  d.append(
    row(
      button("Start camera", () => startCamera(), "ghost", "scan-barcode"),
      switcher
    )
  );
  function stop() {
    version++;
    controls?.stop();
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    video.hidden = true;
  }
  d.addEventListener("close", () => {
    stop();
    window.removeEventListener("pagehide", stop);
  });
  window.addEventListener("pagehide", stop);
  async function receive(value) {
    const code = value.trim();
    if (!code || !d.open || working || (code === last && Date.now() - at < 2200)) return;
    last = code;
    at = Date.now();
    working = true;
    input.lastChild.value = "";
    try {
      const message = await onCode(code);
      if (message) {
        info.textContent = message;
        info.className = "muted";
      } else {
        stop();
        d.close();
      }
    } catch (e) {
      info.textContent = e.message;
      info.className = "error";
    } finally {
      working = false;
      if (d.open) input.lastChild.focus();
    }
  }
  async function startCamera(id) {
    stop();
    const v = version;
    try {
      info.textContent = "Starting camera…";
      const zxing = (await import("./camera.mjs")).default;
      if (v !== version || !d.open) return;
      reader = new zxing.BrowserMultiFormatReader(undefined, {
        delayBetweenScanAttempts: 250,
        delayBetweenScanSuccess: 800,
      });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: id ? { deviceId: { exact: id } } : { facingMode: { ideal: "environment" } },
      });
      if (v !== version || !d.open) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.hidden = false;
      const control = await reader.decodeFromStream(stream, video, (result) => {
        if (result && v === version) receive(result.getText());
      });
      if (v !== version || !d.open) {
        control.stop();
        return;
      }
      controls = control;
      switcher.hidden = false;
      info.textContent = "Point the camera at a barcode or QR code.";
    } catch {
      stop();
      info.textContent =
        "Camera unavailable. Allow camera access on HTTPS or use the code field below.";
    }
  }
  input.lastChild.focus();
  if (camera) startCamera();
  return d;
}
function memberPicker(initial = {}) {
  const input = field("memberSearch", "Find a member by name, phone or ID", "search");
  const select = field("member", "Member", [["", "Choose a member"]]);
  const box = stack(input, select);
  input.lastChild.value = initial.phone || initial.name || "";
  let sequence = 0;
  async function update() {
    const n = ++sequence;
    try {
      const data = await apiRequest("/members?limit=15&q=" + encode(input.lastChild.value));
      if (n !== sequence) return;
      select.lastChild.replaceChildren(
        new Option("Choose a member", ""),
        ...data.map((m) => new Option(m.name + " · " + m.memberId, m._id))
      );
      if (n === 1 && initial.name && initial.phone) {
        const matches = data.filter(
          (m) => m.name.toLowerCase() === initial.name.toLowerCase() && m.phone === initial.phone
        );
        if (matches.length === 1) {
          select.lastChild.value = matches[0]._id;
          const f = input.lastChild.form;
          if (f) {
            f.elements.namedItem("name").value = "";
            f.elements.namedItem("phone").value = "";
          }
        }
      }
    } catch (e) {
      toast(e.message, true);
    }
  }
  input.lastChild.oninput = debounce(update);
  update();
  return box;
}
async function allPages(path, q) {
  const result = [];
  const filters = new URLSearchParams(q);
  filters.set("limit", "100");
  for (let i = 1; ; i++) {
    filters.set("page", i);
    const page = await apiRequest(path + "?" + filters);
    result.push(...page.items);
    if (!page.items.length || result.length >= page.total) return result;
  }
}
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = link("", url);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function exportRows(name, headers, rows, format = "CSV") {
  if (format === "PDF") return printPage(name, stack(el("h1", "", name), table(headers, rows)));
  const data = [headers, ...rows.map((r) => r.map((v) => v ?? ""))];
  if (format === "Excel") {
    const write = (await import("./excel.mjs")).default;
    return write(data.map((r) => r.map((value) => ({ value })))).toFile(name + ".xlsx");
  }
  const csv = (await import("./csv.mjs")).default;
  download(
    new Blob(["\uFEFF", csv.unparse(data, { escapeFormulae: true })], {
      type: "text/csv;charset=utf-8",
    }),
    name + ".csv"
  );
}
function amountStatus(i) {
  return pill(i.state, i.balance ? "red" : "green");
}
function horizontal(title, actions) {
  return el("div", "row between", el("h2", "", title), actions);
}
