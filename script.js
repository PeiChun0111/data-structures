const TOTAL_SLOTS = 15;
const RATE_PER_HOUR = 40;
const FREE_MINUTES = 30;

let simNow = Date.now();
let lastTick = Date.now();
let totalRevenue = 0;

// plate -> { slot, carType, entrySimMs }
const activeCars = new Map();

// 初始化車位：A-01~02 身障、A-03~04 孕婦/親子、其餘一般
const slots = Array.from({ length: TOTAL_SLOTS }, (_, i) => {
  const num = i + 1;
  let type = "normal";
  if (num <= 2) type = "disabled";
  else if (num <= 4) type = "pregnant";
  return {
    name: `A-${String(num).padStart(2, "0")}`,
    type,
    plate: null
  };
});

const typeTextMap = {
  normal: "一般",
  disabled: "♿ 身障",
  pregnant: "🤰 孕婦"
};

const badgeMap = {
  disabled: '<span class="badge-type badge-disabled">♿ 身障</span>',
  pregnant: '<span class="badge-type badge-pregnant">🤰 孕婦</span>',
  normal: ""
};

function normalizePlate(raw) {
  return (raw || "").trim().toUpperCase().replace(/\s+/g, "");
}

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString("zh-TW", { hour12: false });
}

function calculateFee(minutes) {
  // 未滿 30 分鐘不計費
  if (minutes <= 0 || minutes < FREE_MINUTES) return 0;
  const hours = Math.ceil(minutes / 60);
  return hours * RATE_PER_HOUR;
}

function setAlert(id, text, type = "") {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = `alert ${type}`.trim();
}

function addLog(plate, carType, event, durationText, feeText, ok) {
  const tbody = document.getElementById("logBody");
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td>${formatTime(simNow)}</td>
    <td><strong>${plate || "-"}</strong></td>
    <td>${typeTextMap[carType] || "-"}</td>
    <td>${event}</td>
    <td>${durationText}</td>
    <td>${feeText}</td>
    <td><span class="pill ${ok ? "ok" : "err"}">${ok ? "通過" : "阻擋"}</span></td>
  `;
  tbody.prepend(tr);
}

function randomPlate(inputId) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const pick = (n) => Array.from({ length: n }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  const nums = String(Math.floor(1000 + Math.random() * 9000));
  document.getElementById(inputId).value = `${pick(3)}-${nums}`;
}

function handleEntry() {
  const plate = normalizePlate(document.getElementById("entryPlate").value);
  const carType = document.getElementById("entryType").value;

  if (!plate) {
    setAlert("entryMsg", "請先輸入或產生車牌號碼。", "err");
    return;
  }

  // 1. 阻擋重複入場
  if (activeCars.has(plate)) {
    const info = activeCars.get(plate);
    setAlert("entryMsg", `阻擋重複入場：${plate} 已在場內（車位 ${info.slot}，進場 ${formatTime(info.entrySimMs)}）。`, "err");
    addLog(plate, carType, "重複入場", "-", "-", false);
    return;
  }

  // 2. 依身分智慧分配車位（一般車不佔用優先格）
  let freeSlot = null;
  if (carType === "disabled") {
    freeSlot = slots.find((s) => s.plate === null && s.type === "disabled")
            || slots.find((s) => s.plate === null && s.type === "normal");
  } else if (carType === "pregnant") {
    freeSlot = slots.find((s) => s.plate === null && s.type === "pregnant")
            || slots.find((s) => s.plate === null && s.type === "normal");
  } else {
    freeSlot = slots.find((s) => s.plate === null && s.type === "normal");
  }

  if (!freeSlot) {
    setAlert("entryMsg", `阻擋入場：目前沒有符合「${typeTextMap[carType]}」的空車位。`, "err");
    addLog(plate, carType, "無合適空位", "-", "-", false);
    return;
  }

  // 3. 放行入場
  freeSlot.plate = plate;
  activeCars.set(plate, { slot: freeSlot.name, carType, entrySimMs: simNow });

  const slotNote = freeSlot.type === "normal" && carType !== "normal"
    ? `（專屬格已滿，改配一般格 ${freeSlot.name}）`
    : `（車位 ${freeSlot.name}）`;

  setAlert("entryMsg", `入場成功：${plate}${slotNote}，開始計時（未滿 30 分鐘免費）。`, "ok");
  addLog(plate, carType, `入場（${freeSlot.name}）`, "0 分", "NT$ 0", true);
  document.getElementById("entryPlate").value = "";
  render();
}

function handleExit() {
  const plate = normalizePlate(document.getElementById("exitPlate").value);
  if (!plate) {
    setAlert("exitMsg", "請輸入或選取要出場的車牌。", "err");
    return;
  }

  // 4. 阻擋不在場車牌出場
  if (!activeCars.has(plate)) {
    setAlert("exitMsg", `阻擋出場：${plate} 目前不在場內，無法結算放行。`, "err");
    addLog(plate, "-", "不在場出場", "-", "-", false);
    return;
  }

  // 5. 出場結算時間與金額（未滿 30 分鐘免費）
  const info = activeCars.get(plate);
  const elapsedMs = Math.max(0, simNow - info.entrySimMs);
  const minutes = elapsedMs / 60000;
  const fee = calculateFee(minutes);

  const slotObj = slots.find((s) => s.name === info.slot);
  if (slotObj) slotObj.plate = null;
  activeCars.delete(plate);

  totalRevenue += fee;
  const minsDisplay = `${minutes.toFixed(1)} 分`;
  const reason = minutes < FREE_MINUTES ? "未滿 30 分鐘免費" : "逾 30 分鐘計費";

  setAlert("exitMsg", `出場結算：${plate} 停留 ${minsDisplay}（${reason}），應繳 NT$ ${fee} 元。`, "ok");
  addLog(plate, info.carType, `出場（${info.slot}）`, minsDisplay, `NT$ ${fee}`, true);
  document.getElementById("exitPlate").value = "";
  render();
}

function render() {
  const freeCount = slots.filter((s) => s.plate === null).length;
  document.getElementById("totalSlots").textContent = TOTAL_SLOTS;
  document.getElementById("freeSlots").textContent = freeCount;
  document.getElementById("activeCount").textContent = activeCars.size;
  document.getElementById("revenue").textContent = `NT$ ${totalRevenue}`;
  document.getElementById("clock").textContent = `模擬時間：${formatTime(simNow)}`;

  const slotMap = document.getElementById("slotMap");
  slotMap.innerHTML = slots.map((s) => {
    const elapsedMin = s.plate
      ? ((simNow - activeCars.get(s.plate).entrySimMs) / 60000).toFixed(1)
      : null;
    return `
      <div class="slot ${s.type} ${s.plate ? "taken" : ""}">
        <div class="slot-head">
          <span>${s.name}</span>
          ${badgeMap[s.type]}
        </div>
        <div class="slot-status" style="color:${s.plate ? "#fca5a5" : "#86efac"};">
          ${s.plate ? `${s.plate} (${elapsedMin}分)` : "空位"}
        </div>
      </div>
    `;
  }).join("");

  const select = document.getElementById("activeSelect");
  const currentVal = select.value;
  select.innerHTML = `<option value="">-- 在場車輛 --</option>` +
    Array.from(activeCars.keys()).map((p) => `<option value="${p}">${p}</option>`).join("");
  if (activeCars.has(currentVal)) select.value = currentVal;
}

setInterval(() => {
  const now = Date.now();
  const speed = Number(document.getElementById("speedSelect").value) || 1;
  simNow += (now - lastTick) * speed;
  lastTick = now;
  render();
}, 250);

render();
