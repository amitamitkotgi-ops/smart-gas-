import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getDatabase,
  ref,
  onValue,
  push,
  set,
  query,
  limitToLast
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAIPwjphkmGyvANHYdUotXobBja2Su2Iyk",
  authDomain: "smart-gas-66c1e.firebaseapp.com",
  databaseURL: "https://smart-gas-66c1e-default-rtdb.firebaseio.com",
  projectId: "smart-gas-66c1e",
  storageBucket: "smart-gas-66c1e.firebasestorage.app",
  messagingSenderId: "544804926458",
  appId: "1:544804926458:web:cb27ff281cec4ec50caa43",
  measurementId: "G-FB33WNFJE5"
};

const DEVICE_ID = "esp32_001";
const OFFLINE_TIME = 15000;
const ALERT_COOLDOWN = 15000;

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const temperatureEl = document.getElementById("temperature");
const humidityEl = document.getElementById("humidity");
const gasLevelEl = document.getElementById("gasLevel");
const temperatureStatusEl = document.getElementById("temperatureStatus");
const humidityStatusEl = document.getElementById("humidityStatus");
const gasStatusEl = document.getElementById("gasStatus");
const systemStatusEl = document.getElementById("systemStatus");
const deviceStatusEl = document.getElementById("deviceStatus");
const lastUpdateEl = document.getElementById("lastUpdate");
const alertBoxEl = document.getElementById("alertBox");
const alertTitleEl = document.getElementById("alertTitle");
const alertMessageEl = document.getElementById("alertMessage");
const alertHistoryEl = document.getElementById("alertHistory");

let lastHeartbeat = 0;
let offlineLogged = false;

const lastAlertTime = {};

function now() {
  return Date.now();
}

function formatTime(timestamp) {
  if (!timestamp) return "--";
  return new Date(timestamp).toLocaleString();
}

function setClass(element, level) {
  element.classList.remove("safe", "warning", "danger");
  element.classList.add(level.toLowerCase());
}

function checkTemperature(value) {
  if (value > 60) return { level: "DANGER", text: "Danger temperature" };
  if (value > 45) return { level: "WARNING", text: "High temperature" };
  return { level: "SAFE", text: "Normal" };
}

function checkHumidity(value) {
  if (value < 20 || value > 90) return { level: "WARNING", text: "Humidity warning" };
  return { level: "SAFE", text: "Normal" };
}

function checkGas(value) {
  if (value > 700) return { level: "DANGER", text: "Gas danger" };
  if (value > 400) return { level: "WARNING", text: "Gas warning" };
  return { level: "SAFE", text: "Normal" };
}

function overallStatus(temp, hum, gas) {
  if (temp.level === "DANGER" || gas.level === "DANGER") return "DANGER";
  if (temp.level === "WARNING" || hum.level === "WARNING" || gas.level === "WARNING") return "WARNING";
  return "SAFE";
}

function showVisualAlert(level, message) {
  if (level === "SAFE") {
    alertBoxEl.classList.add("hidden");
    return;
  }

  alertBoxEl.classList.remove("hidden");
  alertTitleEl.textContent = level;
  alertMessageEl.textContent = message;
}

async function writeAlert(type, level, message, value, unit) {
  const currentTime = now();

  if (lastAlertTime[type] && currentTime - lastAlertTime[type] < ALERT_COOLDOWN) {
    return;
  }

  lastAlertTime[type] = currentTime;

  await set(push(ref(db, "/alertHistory")), {
    deviceId: DEVICE_ID,
    type,
    level,
    message,
    value,
    unit,
    timestamp: currentTime,
    acknowledged: false
  });
}

function handleAlerts(data) {
  if (data.temperature > 60) {
    writeAlert("TEMPERATURE_DANGER", "DANGER", "Temperature above 60 C", data.temperature, "C");
  } else if (data.temperature > 45) {
    writeAlert("TEMPERATURE_WARNING", "WARNING", "Temperature above 45 C", data.temperature, "C");
  }

  if (data.humidity < 20 || data.humidity > 90) {
    writeAlert("HUMIDITY_WARNING", "WARNING", "Humidity outside safe range", data.humidity, "%");
  }

  if (data.gasLevel > 700) {
    writeAlert("GAS_DANGER", "DANGER", "Gas level above 700 PPM", data.gasLevel, "PPM");
  } else if (data.gasLevel > 400) {
    writeAlert("GAS_WARNING", "WARNING", "Gas level above 400 PPM", data.gasLevel, "PPM");
  }
}

function updateDashboard(data) {
  const temperature = Number(data.temperature || 0);
  const humidity = Number(data.humidity || 0);
  const gasLevel = Number(data.gasLevel || 0);
  const timestamp = Number(data.timestamp || now());

  const tempState = checkTemperature(temperature);
  const humidityState = checkHumidity(humidity);
  const gasState = checkGas(gasLevel);
  const systemState = overallStatus(tempState, humidityState, gasState);

  temperatureEl.textContent = temperature.toFixed(1);
  humidityEl.textContent = humidity.toFixed(0);
  gasLevelEl.textContent = gasLevel.toFixed(0);

  temperatureStatusEl.textContent = tempState.text;
  humidityStatusEl.textContent = humidityState.text;
  gasStatusEl.textContent = gasState.text;

  setClass(temperatureStatusEl, tempState.level);
  setClass(humidityStatusEl, humidityState.level);
  setClass(gasStatusEl, gasState.level);

  systemStatusEl.textContent = systemState;
  setClass(systemStatusEl, systemState);

  lastUpdateEl.textContent = `Last update: ${formatTime(timestamp)}`;

  if (systemState === "DANGER") {
    showVisualAlert("DANGER", "Danger threshold crossed. Take immediate action.");
  } else if (systemState === "WARNING") {
    showVisualAlert("WARNING", "One or more readings are outside safe range.");
  } else {
    showVisualAlert("SAFE", "");
  }

  handleAlerts({ temperature, humidity, gasLevel });
}

function checkOffline() {
  const isOffline = !lastHeartbeat || now() - lastHeartbeat > OFFLINE_TIME;

  if (isOffline) {
    deviceStatusEl.textContent = "OFFLINE";
    deviceStatusEl.className = "badge offline";

    if (!offlineLogged) {
      offlineLogged = true;
      writeAlert("DEVICE_OFFLINE", "DANGER", "Device went offline", null, null);
    }
  } else {
    deviceStatusEl.textContent = "ONLINE";
    deviceStatusEl.className = "badge online";
    offlineLogged = false;
  }
}

onValue(ref(db, `/sensorData/${DEVICE_ID}`), (snapshot) => {
  const data = snapshot.val();

  if (!data) {
    systemStatusEl.textContent = "NO SENSOR DATA";
    return;
  }

  updateDashboard(data);
});

onValue(ref(db, `/devices/${DEVICE_ID}/status/lastHeartbeat`), (snapshot) => {
  lastHeartbeat = Number(snapshot.val() || 0);
  checkOffline();
});

onValue(query(ref(db, "/alertHistory"), limitToLast(10)), (snapshot) => {
  const alerts = [];

  snapshot.forEach((child) => {
    alerts.push(child.val());
  });

  alerts.sort((a, b) => b.timestamp - a.timestamp);

  if (!alerts.length) {
    alertHistoryEl.textContent = "No alerts yet.";
    return;
  }

  alertHistoryEl.innerHTML = alerts.map((alert) => `
    <div class="alert-item ${alert.level === "DANGER" ? "danger-item" : ""}">
      <strong>${alert.level}: ${alert.message}</strong><br />
      <small>${formatTime(alert.timestamp)}</small>
    </div>
  `).join("");
});

setInterval(checkOffline, 1000);
