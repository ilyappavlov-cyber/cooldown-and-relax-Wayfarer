// --- МОЛИТВА И ПРОФИЛЬ ПОЛЬЗОВАТЕЛЯ ---
function togglePrayer() {
  const textEl = document.getElementById('prayerText');
  const btn = document.getElementById('prayerToggleBtn');
  const isHidden = textEl.classList.toggle('hidden');
  btn.textContent = isHidden ? 'Показать молитву' : 'Свернуть молитву';
}

function loadProfile() {
  const name = localStorage.getItem('rtw_profile_name') || 'Путешественник';
  document.getElementById('profileNameDisplay').textContent = name;
}

function editProfileName() {
  const current = localStorage.getItem('rtw_profile_name') || 'Путешественник';
  const next = prompt('Введите ваше имя или позывной для профиля:', current);
  if (next && next.trim()) {
    localStorage.setItem('rtw_profile_name', next.trim());
    loadProfile();
  }
}

// --- НАВИГАЦИЯ ---
function switchTab(tab) {
  ['countries', 'route', 'expenses', 'currency', 'vault'].forEach(t => {
    document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tab);
    const btn = document.getElementById(`tab-${t}`);
    if (t === tab) {
      btn.classList.add('bg-[#E59A38]', 'text-[#2C1E16]', 'border', 'border-[#2C1E16]', 'font-extrabold');
      btn.classList.remove('text-[#5A3A27]', 'font-bold');
    } else {
      btn.classList.remove('bg-[#E59A38]', 'text-[#2C1E16]', 'border', 'border-[#2C1E16]', 'font-extrabold');
      btn.classList.add('text-[#5A3A27]', 'font-bold');
    }
  });
  if (tab === 'expenses') syncExpenseFormDefaults();
  if (tab === 'route') renderRouteTimeline();
}
// --- 1. ТРЕКЕР ЛОКАЦИЙ, ВИЗ И КАРТА ---
let stays = JSON.parse(localStorage.getItem('rtw_stays')) || [
  {
    id: 1,
    country: 'Филиппины',
    city: 'Корон',
    district: 'Тагумпай (Палаван)',
    lat: 11.9986,
    lon: 120.2043,
    entry: '2026-12-04',
    exit: '',
    visaEnd: '',
    limitDays: 30
  }
];

function saveStays() {
  localStorage.setItem('rtw_stays', JSON.stringify(stays));
  renderAllLocationWidgets();
}

async function lookupCoordinates() {
  const country = document.getElementById('countryName').value.trim();
  const city = document.getElementById('cityName').value.trim();
  const district = document.getElementById('districtName').value.trim();
  const query = [district, city, country].filter(Boolean).join(', ');
  if (!query) return alert('Сначала введите страну, город или район');

  const btn = document.getElementById('geoBtn');
  btn.textContent = '⏳ Поиск...';
  try {
    const res = await fetch(`https://openstreetmap.org{encodeURIComponent(query)}`);
    const data = await res.json();
    if (data && data.length > 0) {
      document.getElementById('locLat').value = parseFloat(data[0].lat).toFixed(4);
      document.getElementById('locLon').value = parseFloat(data[0].lon).toFixed(4);
    } else {
      alert('Локация не найдена. Попробуйте указать только город и страну или введите координаты вручную.');
    }
  } catch (e) {
    alert('Нет интернета для автопоиска координат — можно ввести их вручную.');
  }
  btn.textContent = '📍 Найти автоматически';
}

function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some(v => v === null || v === undefined || isNaN(v))) return 0;
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}
function getChronologicalRoute() {
  const sorted = [...stays].sort((a, b) => new Date(a.entry) - new Date(b.entry));
  let totalKm = 0;
  const segments = sorted.map((loc, idx) => {
    let distFromPrev = 0;
    if (idx > 0) {
      const prev = sorted[idx - 1];
      distFromPrev = haversineKm(prev.lat, prev.lon, loc.lat, loc.lon);
      totalKm += distFromPrev;
    }
    return { ...loc, distFromPrev, days: calcDaysBetween(loc.entry, loc.exit) };
  });
  return { segments, totalKm };
}

function calcDaysBetween(startStr, endStr) {
  const start = new Date(startStr);
  const end = endStr ? new Date(endStr) : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const diff = Math.floor((end - start) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diff);
}

function addCountryStay() {
  const country = document.getElementById('countryName').value.trim();
  const city = document.getElementById('cityName').value.trim();
  const district = document.getElementById('districtName').value.trim();
  const lat = parseFloat(document.getElementById('locLat').value);
  const lon = parseFloat(document.getElementById('locLon').value);
  const entry = document.getElementById('entryDate').value;
  const exit = document.getElementById('exitDate').value;
  const visaEnd = document.getElementById('visaEndDate').value;
  const limitDays = parseInt(document.getElementById('visaLimitDays').value) || null;

  if (!country || !entry) return alert('Укажите страну и дату пересечения границы');

  stays.unshift({
    id: Date.now(),
    country,
    city: city || '',
    district: district || '',
    lat: isNaN(lat) ? null : lat,
    lon: isNaN(lon) ? null : lon,
    entry,
    exit,
    visaEnd,
    limitDays
  });

  ['countryName', 'cityName', 'districtName', 'locLat', 'locLon', 'entryDate', 'exitDate', 'visaEndDate', 'visaLimitDays'].forEach(id => {
    document.getElementById(id).value = '';
  });
  saveStays();
}

function deleteStay(id) {
  if (!confirm('Удалить запись о локации?')) return;
  stays = stays.filter(s => s.id !== id);
  saveStays();
}
let mainMapInstance = null;

function renderAllLocationWidgets() {
  const { segments, totalKm } = getChronologicalRoute();
  const totalDays = stays.reduce((acc, s) => acc + calcDaysBetween(s.entry, s.exit), 0);
  const uniqueCountries = [...new Set(segments.map(s => s.country.trim()))];
  const uniqueCities = [...new Set(segments.map(s => (s.city || s.country).trim()))];

  document.getElementById('profileStatsSummary').textContent = `В пути: ${totalDays} дн. • ${totalKm.toLocaleString('ru-RU')} км`;
  document.getElementById('statDistance').textContent = `${totalKm.toLocaleString('ru-RU')} км`;
  document.getElementById('statCountries').textContent = uniqueCountries.length;
  document.getElementById('statCities').textContent = uniqueCities.length;

  const current = stays.find(s => !s.exit) || stays[0];
  const bannerEl = document.getElementById('currentLocationBanner');
  const visaWidgetEl = document.getElementById('topVisaWidget');

  if (current) {
    const locParts = [current.country, current.city, current.district].filter(Boolean);
    bannerEl.textContent = locParts.join(' / ');

    const daysInCountry = calcDaysBetween(current.entry, current.exit);
    let visaStatusHtml = `<div class="text-xs text-[#6E4730]">Визовый лимит не задан</div>`;

    if (current.visaEnd || current.limitDays) {
      let deadline = current.visaEnd
        ? new Date(current.visaEnd)
        : new Date(new Date(current.entry).getTime() + (current.limitDays - 1) * 86400000);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      deadline.setHours(0, 0, 0, 0);
      const daysLeft = Math.floor((deadline - today) / 86400000);

      let badgeStyle = 'bg-[#3A5A40]/15 text-[#2D4A32] border-[#3A5A40]';
      if (daysLeft <= 5) badgeStyle = 'bg-[#C85A32]/20 text-[#9E3C19] border-[#C85A32]';
      else if (daysLeft <= 10) badgeStyle = 'bg-[#E59A38]/25 text-[#8A5208] border-[#E59A38]';

      visaStatusHtml = `
        <div class="flex justify-between items-center text-xs px-2.5 py-1.5 rounded-xl border ${badgeStyle}">
          <span>Виза до: <b>${deadline.toLocaleDateString('ru-RU')}</b></span>
          <span class="font-extrabold">${daysLeft >= 0 ? `Осталось ${daysLeft} дн.` : `Просрочка ${Math.abs(daysLeft)} дн.`}</span>
        </div>`;
    }

    visaWidgetEl.innerHTML = `
      <div class="flex justify-between items-baseline">
        <span class="text-xs text-[#5A3A27]">Въезд: <b class="text-[#2C1E16]">${new Date(current.entry).toLocaleDateString('ru-RU')}</b></span>
        <span class="text-sm font-extrabold text-[#3A5A40]">${daysInCountry}-й день в стране</span>
      </div>
      ${visaStatusHtml}
    `;
  } else {
    bannerEl.textContent = 'Локация не указана';
    visaWidgetEl.innerHTML = '<p class="text-xs text-[#6E4730]">Добавьте запись о въезде</p>';
  }

  const list = document.getElementById('countriesList');
  list.innerHTML = '';
  stays.forEach(s => {
    const daysSpent = calcDaysBetween(s.entry, s.exit);
    const isCurrent = !s.exit;
    const title = [s.country, s.city, s.district].filter(Boolean).join(' / ');

    list.innerHTML += `
      <div class="sketch-card p-4 rounded-2xl ${isCurrent ? 'bg-[#FBE7C6]' : ''}">
        <div class="flex justify-between items-start gap-2">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="font-extrabold text-sm text-[#2C1E16]">${title}</h3>
              ${isCurrent ? '<span class="text-[10px] font-bold bg-[#3A5A40] text-[#FFFDF8] px-2 py-0.5 rounded-full">Текущая</span>' : ''}
            </div>
            <p class="text-xs text-[#5A3A27] mt-1">Граница: <b>${s.entry}</b> ${s.exit ? `→ Выезд: <b>${s.exit}</b>` : ''}</p>
          </div>
          <div class="text-right shrink-0">
            <span class="text-base font-extrabold text-[#C85A32]">${daysSpent} дн.</span>
            <button onclick="deleteStay(${s.id})" class="block text-[11px] text-[#6E4730] hover:text-[#C85A32] ml-auto mt-1 underline">Удалить</button>
          </div>
        </div>
      </div>`;
  });

  if (!mainMapInstance) {
    mainMapInstance = L.map('mainRouteMap').setView([11.9986, 120.2043], 4);
    L.tileLayer('https://{s}about:sanitized{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap'
    }).addTo(mainMapInstance);
  }
  setTimeout(() => mainMapInstance.invalidateSize(), 100);

  mainMapInstance.eachLayer(layer => {
    if (layer instanceof L.Marker || layer instanceof L.Polyline) {
      mainMapInstance.removeLayer(layer);
    }
  });

  const coords = [];
  segments.forEach((seg, idx) => {
    if (seg.lat && seg.lon) {
      const pt = [seg.lat, seg.lon];
      coords.push(pt);
      const popupTitle = [seg.country, seg.city, seg.district].filter(Boolean).join(' / ');
      L.marker(pt).addTo(mainMapInstance)
        .bindPopup(`<b>${idx + 1}. ${popupTitle}</b><br>Срок: ${seg.days} дн.`);
    }
  });

  if (coords.length > 1) {
    const polyline = L.polyline(coords, { color: '#C85A32', weight: 3.5, dashArray: '7, 7' }).addTo(mainMapInstance);
    mainMapInstance.fitBounds(polyline.getBounds(), { padding: [35, 35] });
  } else if (coords.length === 1) {
    mainMapInstance.setView(coords[0], 6);
  }

  renderRouteTimeline();
}

function renderRouteTimeline() {
  const { segments } = getChronologicalRoute();
  const timelineEl = document.getElementById('routeTimeline');
  timelineEl.innerHTML = '';

  segments.forEach((seg, idx) => {
    const label = [seg.country, seg.city, seg.district].filter(Boolean).join(' / ');
    timelineEl.innerHTML += `
      <div class="relative pl-5 border-l-2 ${idx === segments.length - 1 ? 'border-[#C85A32]' : 'border-[#2C1E16]/40'} pb-2">
        <span class="absolute -left-[7px] top-1 w-3 h-3 rounded-full border border-[#2C1E16] ${idx === segments.length - 1 ? 'bg-[#E59A38]' : 'bg-[#FFFDF8]'}"></span>
        ${seg.distFromPrev > 0 ? `<div class="text-[11px] text-[#C85A32] font-extrabold mb-1">✈️ Переезд: +${seg.distFromPrev.toLocaleString('ru-RU')} км</div>` : ''}
        <div class="bg-[#F7EFE2] p-3 rounded-xl border border-[#2C1E16] flex justify-between items-center">
          <div>
            <div class="font-extrabold text-sm text-[#2C1E16]">${idx + 1}. ${label}</div>
            <div class="text-[11px] text-[#5A3A27]">${seg.entry} — ${seg.exit || 'по настоящее время'}</div>
          </div>
          <span class="text-xs font-extrabold bg-[#FFFDF8] border border-[#2C1E16] px-2.5 py-1 rounded-lg text-[#2C1E16]">${seg.days} дн.</span>
        </div>
      </div>`;
  });
}
function generatePdfReport() {
  const { segments, totalKm } = getChronologicalRoute();
  const totalDays = segments.reduce((acc, s) => acc + s.days, 0);
  const uniqueCountries = [...new Set(segments.map(s => s.country.trim()))];
  const uniqueCities = [...new Set(segments.map(s => (s.city || s.country).trim()))];
  const travelerName = localStorage.getItem('rtw_profile_name') || 'Путешественник';

  const tx = db.transaction('expenses', 'readonly');
  tx.objectStore('expenses').getAll().onsuccess = e => {
    const expenses = e.target.result || [];
    const totalUsd = expenses.reduce((sum, item) => sum + (item.amountUsd || 0), 0);
    const totalRub = expenses.reduce((sum, item) => sum + (item.amountRub || 0), 0);

    const rowsHtml = segments.map((s, i) => `
      <tr style="border-bottom: 1px solid #d6c5ad;">
        <td style="padding: 8px;">${i + 1}</td>
        <td style="padding: 8px;"><b>${s.country}</b></td>
        <td style="padding: 8px;">${[s.city, s.district].filter(Boolean).join(', ') || '—'}</td>
        <td style="padding: 8px;">${s.entry} — ${s.exit || 'н.в.'}</td>
        <td style="padding: 8px; text-align: right;">${s.days} дн.</td>
        <td style="padding: 8px; text-align: right;">${s.distFromPrev > 0 ? `+${s.distFromPrev} км` : 'Старт'}</td>
      </tr>
    `).join('');

    const reportHtml = `
      <div style="font-family: Arial, sans-serif; color: #2C1E16; background: #FFFDF8; padding: 24px; max-width: 800px; margin: 0 auto;">
        <div style="border-bottom: 3px solid #E59A38; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end;">
          <div>
            <div style="font-size: 11px; color: #6E4730; font-weight: bold;">Wayfarer • ~cooldown&amp;relax~ • Спаси и сохрани Боже</div>
            <h1 style="margin: 4px 0 0; font-size: 22px; color: #2C1E16;">Отчёт о кругосветном путешествии</h1>
            <p style="margin: 4px 0 0; font-size: 12px; color: #5A3A27;">Путешественник: <b>${travelerName}</b> • Дата: ${new Date().toLocaleDateString('ru-RU')}</p>
          </div>
          <div style="text-align: right; font-size: 12px; color: #2C1E16;">
            <b>Всего в пути:</b> ${totalDays} дн.
          </div>
        </div>

        <div style="display: flex; gap: 12px; margin-bottom: 20px;">
          <div style="flex: 1; background: #F7EFE2; border: 1px solid #2C1E16; padding: 12px; border-radius: 8px; text-align: center;">
            <div style="font-size: 18px; font-weight: bold; color: #C85A32;">${totalKm.toLocaleString('ru-RU')} км</div>
            <div style="font-size: 11px; color: #5A3A27;">Пройденное расстояние</div>
          </div>
          <div style="flex: 1; background: #F7EFE2; border: 1px solid #2C1E16; padding: 12px; border-radius: 8px; text-align: center;">
            <div style="font-size: 18px; font-weight: bold; color: #3A5A40;">${uniqueCountries.length}</div>
            <div style="font-size: 11px; color: #5A3A27;">Посещено стран</div>
          </div>
          <div style="flex: 1; background: #F7EFE2; border: 1px solid #2C1E16; padding: 12px; border-radius: 8px; text-align: center;">
            <div style="font-size: 18px; font-weight: bold; color: #B86B11;">${uniqueCities.length}</div>
            <div style="font-size: 11px; color: #5A3A27;">Посещено городов</div>
          </div>
          <div style="flex: 1; background: #F7EFE2; border: 1px solid #2C1E16; padding: 12px; border-radius: 8px; text-align: center;">
            <div style="font-size: 18px; font-weight: bold; color: #2C1E16;">$${totalUsd.toFixed(0)}</div>
            <div style="font-size: 11px; color: #5A3A27;">Траты (≈${Math.round(totalRub).toLocaleString('ru-RU')} ₽)</div>
          </div>
        </div>

        <h3 style="font-size: 15px; margin-bottom: 8px; color: #2C1E16;">Список посещённых стран и городов:</h3>
        <p style="font-size: 12px; color: #2C1E16; background: #F7EFE2; padding: 10px; border-radius: 6px; border: 1px solid #2C1E16; margin-bottom: 20px;">
          <b>Страны:</b> ${uniqueCountries.join(', ') || '—'}<br><br>
          <b>Города:</b> ${uniqueCities.join(', ') || '—'}
        </p>

        <h3 style="font-size: 15px; margin-bottom: 8px; color: #2C1E16;">Хронология маршрута:</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <thead>
            <tr style="background: #2C1E16; color: #FFFDF8; text-align: left;">
              <th style="padding: 8px;">№</th>
              <th style="padding: 8px;">Страна</th>
              <th style="padding: 8px;">Город / Район</th>
              <th style="padding: 8px;">Даты</th>
              <th style="padding: 8px; text-align: right;">Срок</th>
              <th style="padding: 8px; text-align: right;">Дистанция</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;

    const container = document.getElementById('pdfReportContainer');
    container.innerHTML = reportHtml;
    container.classList.remove('hidden');

    const opt = {
      margin: 0.3,
      filename: `Wayfarer-Report-${new Date().toISOString().slice(0, 10)}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
    };

    html2pdf().set(opt).from(container).save().then(() => {
      container.classList.add('hidden');
    });
  };
}
// --- 2. МУЛЬТИВАЛЮТНЫЙ КОНВЕРТЕР ---
let currencies = JSON.parse(localStorage.getItem('rtw_currencies')) || [
  { code: 'PHP', name: 'Филиппинское песо', rateToUsd: 64.05 },
  { code: 'USD', name: 'Доллар США', rateToUsd: 1 },
  { code: 'RUB', name: 'Российский рубль', rateToUsd: 83.03 }
];

function saveCurrencies() {
  localStorage.setItem('rtw_currencies', JSON.stringify(currencies));
  renderCurrencies();
  syncExpenseFormDefaults();
}

function renderCurrencies(activeCode = null, activeVal = null) {
  const container = document.getElementById('currencyInputs');
  container.innerHTML = '';

  const baseUsd = (activeCode && activeVal !== null)
    ? activeVal / currencies.find(c => c.code === activeCode).rateToUsd
    : 100 / currencies[0].rateToUsd;

  currencies.forEach((c, idx) => {
    const val = (activeCode === c.code) ? activeVal : (baseUsd * c.rateToUsd).toFixed(2);
    container.innerHTML += `
      <div class="flex items-center bg-[#F7EFE2] border-2 border-[#2C1E16] rounded-xl px-3 py-2">
        <div class="w-28">
          <div class="font-extrabold text-sm text-[#C85A32]">${c.code}</div>
          <div class="text-[10px] font-semibold text-[#5A3A27] truncate">${c.name}</div>
        </div>
        <input type="number" step="any" value="${val}" oninput="handleCurrencyInput('${c.code}', this.value)"
          class="w-full bg-transparent text-right font-extrabold text-base text-[#2C1E16] focus:outline-none" />
        ${idx > 2 ? `<button onclick="removeCurrency('${c.code}')" class="ml-2 text-xs font-bold text-[#6E4730] hover:text-[#C85A32]">✕</button>` : ''}
      </div>`;
  });
}

function handleCurrencyInput(code, rawVal) {
  const num = parseFloat(rawVal);
  if (isNaN(num)) return;
  const source = currencies.find(c => c.code === code);
  const usdAmount = num / source.rateToUsd;

  const inputs = document.querySelectorAll('#currencyInputs input');
  currencies.forEach((c, index) => {
    if (c.code !== code) {
      inputs[index].value = (usdAmount * c.rateToUsd).toFixed(2);
    }
  });
}

function addNewCurrency() {
  const code = document.getElementById('newCurrCode').value.trim().toUpperCase();
  const name = document.getElementById('newCurrName').value.trim() || code;
  const rateToUsd = parseFloat(document.getElementById('newCurrRate').value);

  if (!code || !rateToUsd || rateToUsd <= 0) return alert('Введите код валюты и курс к 1 USD');
  if (currencies.some(c => c.code === code)) return alert('Эта валюта уже добавлена');

  currencies.push({ code, name, rateToUsd });
  document.getElementById('newCurrCode').value = '';
  document.getElementById('newCurrName').value = '';
  document.getElementById('newCurrRate').value = '';
  saveCurrencies();
}

function removeCurrency(code) {
  currencies = currencies.filter(c => c.code !== code);
  saveCurrencies();
}

async function fetchLiveRates() {
  const btn = document.getElementById('updateRatesBtn');
  btn.textContent = '⏳ Обновление...';
  try {
    const res = await fetch('https://er-api.com');
    const data = await res.json();
    if (data && data.rates) {
      currencies.forEach(c => {
        if (data.rates[c.code]) c.rateToUsd = data.rates[c.code];
      });
      localStorage.setItem('rtw_rates_date', new Date().toLocaleString('ru-RU'));
      document.getElementById('ratesTimestamp').textContent = `Обновлено: ${localStorage.getItem('rtw_rates_date')}`;
      saveCurrencies();
    }
  } catch (e) {
    alert('Нет интернета — используются сохранённые офлайн-курсы.');
  }
  btn.textContent = '🔄 Обновить курсы';
}

// --- 3. БАЗА ДАННЫХ INDEXED DB ---
let db;
const request = indexedDB.open('RTW_Vault_DB', 2);

request.onupgradeneeded = e => {
  db = e.target.result;
  if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('expenses')) db.createObjectStore('expenses', { keyPath: 'id' });
};

request.onsuccess = e => {
  db = e.target.result;
  renderVault();
  renderExpenses();
};

function previewFileName(input, labelId) {
  const label = document.getElementById(labelId);
  if (input.files && input.files[0]) {
    label.textContent = `Выбран файл: ${input.files[0].name}`;
    label.classList.remove('hidden');
  }
}

function compressImage(file) {
  return new Promise(resolve => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 1200;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}
// --- 4. КОНТРОЛЬ РАСХОДОВ И ЧЕКОВ ---
function syncExpenseFormDefaults() {
  const currSelect = document.getElementById('expCurrency');
  if (currSelect) {
    currSelect.innerHTML = currencies.map(c => `<option value="${c.code}">${c.code} (${c.name})</option>`).join('');
  }
  const countryInput = document.getElementById('expCountry');
  if (countryInput && !countryInput.value) {
    const currentStay = stays.find(s => !s.exit);
    if (currentStay) {
      countryInput.value = [currentStay.city, currentStay.country].filter(Boolean).join(', ');
    }
  }
}

async function saveExpense() {
  const amount = parseFloat(document.getElementById('expAmount').value);
  const currency = document.getElementById('expCurrency').value;
  const category = document.getElementById('expCategory').value;
  const country = document.getElementById('expCountry').value.trim() || 'Не указана';
  const comment = document.getElementById('expComment').value.trim();
  const file = document.getElementById('expPhoto').files[0];

  if (!amount || amount <= 0) return alert('Введите сумму расхода');

  const currObj = currencies.find(c => c.code === currency) || { rateToUsd: 1 };
  const rubObj = currencies.find(c => c.code === 'RUB') || { rateToUsd: 83.03 };
  const amountUsd = amount / currObj.rateToUsd;
  const amountRub = amountUsd * rubObj.rateToUsd;

  const expense = {
    id: Date.now(),
    date: new Date().toISOString(),
    amount,
    currency,
    amountUsd,
    amountRub,
    category,
    country,
    comment,
    photo: await compressImage(file)
  };

  const tx = db.transaction('expenses', 'readwrite');
  tx.objectStore('expenses').put(expense);
  tx.oncomplete = () => {
    document.getElementById('expAmount').value = '';
    document.getElementById('expComment').value = '';
    document.getElementById('expPhoto').value = '';
    document.getElementById('expFileLabel').classList.add('hidden');
    renderExpenses();
  };
}

function deleteExpense(id) {
  if (!confirm('Удалить запись о расходе?')) return;
  const tx = db.transaction('expenses', 'readwrite');
  tx.objectStore('expenses').delete(id);
  tx.oncomplete = () => renderExpenses();
}

function renderExpenses() {
  if (!db) return;
  const query = (document.getElementById('expSearch')?.value || '').toLowerCase().trim();
  const catFilter = document.getElementById('expFilterCat')?.value || 'ALL';

  const tx = db.transaction('expenses', 'readonly');
  tx.objectStore('expenses').getAll().onsuccess = e => {
    let listData = e.target.result.sort((a, b) => b.id - a.id);

    if (catFilter !== 'ALL') listData = listData.filter(item => item.category === catFilter);
    if (query) {
      listData = listData.filter(item =>
        (item.comment && item.comment.toLowerCase().includes(query)) ||
        (item.country && item.country.toLowerCase().includes(query)) ||
        (item.category && item.category.toLowerCase().includes(query))
      );
    }

    let totalUsd = 0;
    let totalRub = 0;
    const listEl = document.getElementById('expensesList');
    listEl.innerHTML = '';

    listData.forEach(item => {
      totalUsd += item.amountUsd || 0;
      totalRub += item.amountRub || 0;
      const dateFormatted = new Date(item.date).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

      listEl.innerHTML += `
        <div class="sketch-card p-4 rounded-2xl space-y-2">
          <div class="flex justify-between items-start gap-2">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-extrabold text-[#3A5A40]">${item.category}</span>
                <span class="text-[11px] font-bold bg-[#F7EFE2] text-[#2C1E16] px-2 py-0.5 rounded-md border border-[#2C1E16]/40">📍 ${item.country}</span>
              </div>
              <p class="text-[11px] text-[#6E4730] mt-1">${dateFormatted}</p>
            </div>
            <div class="text-right shrink-0">
              <div class="font-extrabold text-base text-[#2C1E16]">${item.amount} ${item.currency}</div>
              <div class="text-[11px] font-semibold text-[#5A3A27]">≈ $${item.amountUsd.toFixed(2)} • ${Math.round(item.amountRub)} ₽</div>
              <button onclick="deleteExpense(${item.id})" class="text-[11px] text-[#6E4730] hover:text-[#C85A32] mt-0.5 underline">Удалить</button>
            </div>
          </div>
          ${item.comment ? `<p class="text-xs text-[#2C1E16] bg-[#F7EFE2] p-2.5 rounded-xl border border-[#2C1E16]/30">💬 ${item.comment}</p>` : ''}
          ${item.photo ? `<img src="${item.photo}" onclick="openImage('${item.photo}', '${item.category} — ${item.amount} ${item.currency}')" class="w-full h-36 object-cover rounded-xl cursor-pointer border-2 border-[#2C1E16]" />` : ''}
        </div>`;
    });

    document.getElementById('expSummary').innerHTML = `
      <span>Записей: <b>${listData.length}</b></span>
      <span class="font-extrabold text-[#3A5A40]">Итого: $${totalUsd.toFixed(2)} (${Math.round(totalRub).toLocaleString('ru-RU')} ₽)</span>
    `;
  };
}
// --- 5. СЕЙФ БИЛЕТОВ И ДОКУМЕНТОВ ---
async function saveVaultItem(type) {
  let item = { id: Date.now(), type };

  if (type === 'ticket') {
    const transport = document.getElementById('ticketTransport').value;
    const dateTime = document.getElementById('ticketDateTime').value;
    const route = document.getElementById('ticketRoute').value.trim();
    const file = document.getElementById('ticketPhoto').files[0];

    if (!route || !dateTime) return alert('Укажите маршрут и дату/время поездки');
    item = { ...item, transport, dateTime, route, photo: await compressImage(file) };

    document.getElementById('ticketRoute').value = '';
    document.getElementById('ticketDateTime').value = '';
    document.getElementById('ticketPhoto').value = '';
    document.getElementById('ticketFileLabel').classList.add('hidden');
  } else {
    const title = document.getElementById('docTitle').value.trim();
    const file = document.getElementById('docPhoto').files[0];
    if (!title || !file) return alert('Укажите название документа и выберите фото');
    item = { ...item, title, photo: await compressImage(file) };

    document.getElementById('docTitle').value = '';
    document.getElementById('docPhoto').value = '';
    document.getElementById('docFileLabel').classList.add('hidden');
  }

  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').put(item);
  tx.oncomplete = () => renderVault();
}

function deleteVaultItem(id) {
  if (!confirm('Удалить элемент из сейфа?')) return;
  const tx = db.transaction('items', 'readwrite');
  tx.objectStore('items').delete(id);
  tx.oncomplete = () => renderVault();
}

function openImage(src, caption = '') {
  document.getElementById('modalImg').src = src;
  document.getElementById('modalCaption').textContent = caption;
  document.getElementById('imageModal').classList.remove('hidden');
}

function renderVault() {
  if (!db) return;
  const tx = db.transaction('items', 'readonly');
  tx.objectStore('items').getAll().onsuccess = e => {
    const items = e.target.result.sort((a, b) => b.id - a.id);
    const list = document.getElementById('vaultList');
    const quickDocsBar = document.getElementById('quickDocsBar');
    list.innerHTML = '';

    const docs = items.filter(i => i.type === 'doc');
    if (docs.length > 0) {
      quickDocsBar.innerHTML = docs.map(d => `
        <button onclick="openImage('${d.photo}', '📄 ${d.title.replace(/'/g, "\\'")}')"
          class="sketch-btn text-[11px] font-bold bg-[#F7EFE2] hover:bg-[#E59A38]/40 text-[#2C1E16] px-2.5 py-1 rounded-lg flex items-center gap-1">
          <span>📄</span><span>${d.title}</span>
        </button>
      `).join('');
    } else {
      quickDocsBar.innerHTML = '<span class="text-[11px] text-[#6E4730]">Нет загруженных копий — нажмите «+ Загрузить»</span>';
    }

    items.forEach(item => {
      if (item.type === 'ticket') {
        const dt = new Date(item.dateTime).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        list.innerHTML += `
          <div class="sketch-card p-4 rounded-2xl space-y-2">
            <div class="flex justify-between items-start">
              <div>
                <span class="text-xs font-extrabold text-[#C85A32]">${item.transport} • ${dt}</span>
                <h3 class="font-extrabold text-[#2C1E16] text-sm mt-0.5">${item.route}</h3>
              </div>
              <button onclick="deleteVaultItem(${item.id})" class="text-xs text-[#6E4730] hover:text-[#C85A32] underline">Удалить</button>
            </div>
            ${item.photo ? `<img src="${item.photo}" onclick="openImage('${item.photo}', '${item.route}')" class="w-full h-36 object-cover rounded-xl cursor-pointer border-2 border-[#2C1E16]" />` : ''}
          </div>`;
      } else {
        list.innerHTML += `
          <div class="sketch-card p-4 rounded-2xl space-y-2">
            <div class="flex justify-between items-center">
              <h3 class="font-extrabold text-[#2C1E16] text-sm">📄 ${item.title}</h3>
              <button onclick="deleteVaultItem(${item.id})" class="text-xs text-[#6E4730] hover:text-[#C85A32] underline">Удалить</button>
            </div>
            <img src="${item.photo}" onclick="openImage('${item.photo}', '${item.title}')" class="w-full h-40 object-cover rounded-xl cursor-pointer border-2 border-[#2C1E16]" />
          </div>`;
      }
    });
  };
}

// --- 6. БЭКАП ВСЕХ ДАННЫХ ---
function exportBackup() {
  const tx = db.transaction(['items', 'expenses'], 'readonly');
  let vaultData = [];
  let expensesData = [];

  tx.objectStore('items').getAll().onsuccess = e => { vaultData = e.target.result; };
  tx.objectStore('expenses').getAll().onsuccess = e => { expensesData = e.target.result; };

  tx.oncomplete = () => {
    const backup = {
      profileName: localStorage.getItem('rtw_profile_name') || 'Путешественник',
      stays,
      currencies,
      vault: vaultData,
      expenses: expensesData
    };
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `wayfarer-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
}

function importBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const data = JSON.parse(e.target.result);
    if (data.profileName) {
      localStorage.setItem('rtw_profile_name', data.profileName);
      loadProfile();
    }
    if (data.stays) { stays = data.stays; saveStays(); }
    if (data.currencies) { currencies = data.currencies; saveCurrencies(); }
    if (db) {
      const tx = db.transaction(['items', 'expenses'], 'readwrite');
      if (data.vault) data.vault.forEach(item => tx.objectStore('items').put(item));
      if (data.expenses) data.expenses.forEach(exp => tx.objectStore('expenses').put(exp));
      tx.oncomplete = () => {
        renderVault();
        renderExpenses();
      };
    }
    alert('Все данные, профиль, маршрут, фото билетов и чеки восстановлены!');
  };
  reader.readAsText(file);
}

// Инициализация
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (localStorage.getItem('rtw_rates_date')) {
  document.getElementById('ratesTimestamp').textContent = `Обновлено: ${localStorage.getItem('rtw_rates_date')}`;
}
loadProfile();
renderAllLocationWidgets();
renderCurrencies();
syncExpenseFormDefaults();
