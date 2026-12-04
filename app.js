// ==========================================
// WAYFARER • ~cooldown&relax~ — APP.JS
// ==========================================

// --- 1. УТИЛИТЫ И РАБОТА С ФОТО ---
function previewFileName(input, labelId) {
  const label = document.getElementById(labelId);
  if (!label) return;
  if (input.files && input.files[0]) {
    label.textContent = `📎 Выбрано: ${input.files[0].name}`;
    label.classList.remove('hidden');
  } else {
    label.classList.add('hidden');
  }
}

function compressImage(file, maxWidth = 900, quality = 0.72) {
  return new Promise((resolve) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(null);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function openImageModal(base64Src, caption = '') {
  const modal = document.getElementById('imageModal');
  const imgEl = document.getElementById('modalImg');
  const capEl = document.getElementById('modalCaption');
  if (!modal || !imgEl || !base64Src) return;

  imgEl.src = base64Src;
  if (capEl) capEl.textContent = caption;
  modal.classList.remove('hidden');
}
// --- 2. МОЛИТВА, ПРОФИЛЬ И НАВИГАЦИЯ ---
function togglePrayer() {
  const textEl = document.getElementById('prayerText');
  const btn = document.getElementById('prayerToggleBtn');
  if (!textEl || !btn) return;
  const isHidden = textEl.classList.toggle('hidden');
  btn.textContent = isHidden ? 'Показать молитву' : 'Свернуть молитву';
}

function loadProfile() {
  const name = localStorage.getItem('rtw_profile_name') || 'Путешественник';
  const el = document.getElementById('profileNameDisplay');
  if (el) el.textContent = name;
}

function editProfileName() {
  const current = localStorage.getItem('rtw_profile_name') || 'Путешественник';
  const next = prompt('Введите ваше имя или позывной для профиля:', current);
  if (next && next.trim()) {
    localStorage.setItem('rtw_profile_name', next.trim());
    loadProfile();
  }
}

function openPage(pageName) {
  document.querySelectorAll('.page-view').forEach((sec) => {
    sec.classList.toggle('hidden', sec.id !== `page-${pageName}`);
  });

  document.querySelectorAll('.nav-pill').forEach((btn) => {
    const isActive = btn.id === `nav-${pageName}`;
    btn.classList.toggle('opacity-80', !isActive);
    btn.classList.toggle('shadow-[2px_2px_0px_#2C1E16]', isActive);
    btn.classList.toggle('-translate-y-0.5', isActive);
  });

  if (pageName === 'map' && mainMapInstance) {
    setTimeout(() => mainMapInstance.invalidateSize(), 100);
  }
  if (pageName === 'route') renderRouteTimeline();
  if (pageName === 'expenses') {
    syncExpenseFormDefaults();
    renderExpenses();
  }
  if (pageName === 'currency') renderCurrencyConverter();
  if (pageName === 'vault') renderVault();
}
// --- 3. ТРЕКЕР ЛОКАЦИЙ И ГЕОКОДИНГ ---
let stays = JSON.parse(localStorage.getItem('rtw_stays')) || [
  {
    id: 1,
    country: 'Филиппины',
    city: 'Корон',
    district: 'Тагумпай (Палаван)',
    lat: 11.9986,
    lon: 120.2043,
    entry: '2026-12-04T10:00',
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
    const url = `https://openstreetmap.org{encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'ru' } });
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
// --- 4. РАСЧЁТЫ МАРШРУТА И УПРАВЛЕНИЕ ЛОКАЦИЯМИ ---
function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => v === null || v === undefined || isNaN(v))) return 0;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function calcDaysBetween(startStr, endStr) {
  if (!startStr) return 1;
  const start = new Date(startStr);
  const end = endStr ? new Date(endStr) : new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const diff = Math.floor((end - start) / 86400000) + 1;
  return Math.max(1, diff);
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

  ['countryName', 'cityName', 'districtName', 'locLat', 'locLon', 'entryDate', 'exitDate', 'visaEndDate', 'visaLimitDays'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  saveStays();
}

function deleteStay(id) {
  if (!confirm('Удалить запись о локации?')) return;
  stays = stays.filter((s) => s.id !== id);
  saveStays();
}
// --- 5. КАРТА LEAFLET ---
let mainMapInstance = null;
let currentTileLayer = null;
let mapStyleMode = 'illustration';

function toggleMapStyle() {
  mapStyleMode = mapStyleMode === 'illustration' ? 'standard' : 'illustration';
  const btn = document.getElementById('mapStyleBtn');
  if (btn) btn.textContent = mapStyleMode === 'illustration' ? 'Стиль: Иллюстрация' : 'Стиль: Стандарт';
  renderMap();
}

function renderMap() {
  const mapEl = document.getElementById('mainRouteMap');
  if (!mapEl || typeof L === 'undefined') return;

  if (!mainMapInstance) {
    mainMapInstance = L.map('mainRouteMap', { zoomControl: true }).setView([11.9986, 120.2043], 6);
  }

  if (currentTileLayer) {
    mainMapInstance.removeLayer(currentTileLayer);
  }

  const tileUrl =
    mapStyleMode === 'illustration'
      ? 'https://{s}about:sanitized{z}/{x}/{y}{r}.png'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  currentTileLayer = L.tileLayer(tileUrl, {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 18
  }).addTo(mainMapInstance);

  mainMapInstance.eachLayer((layer) => {
    if (layer instanceof L.Marker || layer instanceof L.Polyline) {
      mainMapInstance.removeLayer(layer);
    }
  });

  const { segments } = getChronologicalRoute();
  const validCoords = [];

  segments.forEach((loc, idx) => {
    if (loc.lat !== null && loc.lon !== null && !isNaN(loc.lat) && !isNaN(loc.lon)) {
      const point = [loc.lat, loc.lon];
      validCoords.push(point);

      const isLast = idx === segments.length - 1;
      const markerHtml = `<div style="background:${isLast ? '#C85A32' : '#3A5A40'};color:#FFFDF8;border:2px solid #2C1E16;border-radius:999px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:1px 1px 0 #2C1E16;">${idx + 1}</div>`;
      const icon = L.divIcon({ html: markerHtml, className: '', iconSize:, iconAnchor: [12, 12] });

      const title = [loc.country, loc.city, loc.district].filter(Boolean).join(' • ');
      L.marker(point, { icon })
        .addTo(mainMapInstance)
        .bindPopup(`<b>${title}</b><br><span style="font-size:11px;">Дней: ${loc.days}</span>`);
    }
  });

  if (validCoords.length > 1) {
    L.polyline(validCoords, { color: '#C85A32', weight: 3, dashArray: '6, 6' }).addTo(mainMapInstance);
  }

  if (validCoords.length === 1) {
    mainMapInstance.setView(validCoords[0], 10);
  } else if (validCoords.length > 1) {
    mainMapInstance.fitBounds(validCoords, { padding: [35, 35] });
  }
}
// --- 6. ОТОБРАЖЕНИЕ ВИЗ, СТАТИСТИКИ И СПИСКА ЛОКАЦИЙ ---
function renderAllLocationWidgets() {
  const { segments, totalKm } = getChronologicalRoute();
  const totalDays = stays.reduce((acc, s) => acc + calcDaysBetween(s.entry, s.exit), 0);
  const uniqueCountries = [...new Set(segments.map((s) => s.country.trim()))];
  const uniqueCities = [...new Set(segments.map((s) => (s.city || s.country).trim()))];

  const sumEl = document.getElementById('profileStatsSummary');
  if (sumEl) sumEl.textContent = `В пути: ${totalDays} дн. • ${totalKm.toLocaleString('ru-RU')} км`;

  const distEl = document.getElementById('statDistance');
  const cntEl = document.getElementById('statCountries');
  const citEl = document.getElementById('statCities');
  if (distEl) distEl.textContent = `${totalKm.toLocaleString('ru-RU')} км`;
  if (cntEl) cntEl.textContent = uniqueCountries.length;
  if (citEl) citEl.textContent = uniqueCities.length;

  const current = stays.find((s) => !s.exit) || stays[0];
  const bannerEl = document.getElementById('currentLocationBanner');
  const visaWidgetEl = document.getElementById('topVisaWidget');

  if (current) {
    const locParts = [current.country, current.city, current.district].filter(Boolean);
    if (bannerEl) bannerEl.textContent = locParts.join(' / ');

    const daysInCountry = calcDaysBetween(current.entry, current.exit);
    let visaStatusHtml = `<div class="text-xs text-[#6E4730]">Визовый лимит не задан</div>`;

    if (current.visaEnd || current.limitDays) {
      const deadline = current.visaEnd
        ? new Date(current.visaEnd)
        : new Date(new Date(current.entry).getTime() + (current.limitDays - 1) * 86400000);
      const now = new Date();
      const diffMs = deadline - now;
      const daysLeft = Math.floor(diffMs / 86400000);
      const hoursLeft = Math.max(0, Math.floor((diffMs % 86400000) / 3600000));

      let badgeStyle = 'bg-[#3A5A40]/15 text-[#2D4A32] border-[#3A5A40]';
      if (daysLeft <= 5) badgeStyle = 'bg-[#C85A32]/20 text-[#9E3C19] border-[#C85A32]';
      else if (daysLeft <= 10) badgeStyle = 'bg-[#E59A38]/25 text-[#8A5208] border-[#E59A38]';

      visaStatusHtml = `
        <div class="flex justify-between items-center text-xs px-2.5 py-1.5 rounded-xl border ${badgeStyle}">
          <span>До: <b>${deadline.toLocaleDateString('ru-RU')}</b></span>
          <span class="font-extrabold">${daysLeft >= 0 ? `${daysLeft} дн. ${hoursLeft} ч.` : `Просрочка ${Math.abs(daysLeft)} дн.`}</span>
        </div>`;
    }

    if (visaWidgetEl) {
      visaWidgetEl.innerHTML = `
        <div class="flex justify-between items-baseline">
          <span class="text-xs text-[#5A3A27]">Въезд: <b class="text-[#2C1E16]">${new Date(current.entry).toLocaleDateString('ru-RU')}</b></span>
          <span class="text-sm font-extrabold text-[#3A5A40]">${daysInCountry}-й день</span>
        </div>
        ${visaStatusHtml}`;
    }
  } else {
    if (bannerEl) bannerEl.textContent = 'Локация не добавлена';
    if (visaWidgetEl) visaWidgetEl.innerHTML = `<div class="text-xs text-[#6E4730]">Добавьте первую страну</div>`;
  }

  const listEl = document.getElementById('countriesList');
  if (listEl) {
    listEl.innerHTML = stays
      .map((s) => {
        const title = [s.country, s.city, s.district].filter(Boolean).join(' • ');
        const entryFmt = new Date(s.entry).toLocaleDateString('ru-RU');
        const exitFmt = s.exit ? new Date(s.exit).toLocaleDateString('ru-RU') : 'Сейчас там';
        return `
        <div class="sketch-card p-3 rounded-2xl flex justify-between items-center gap-2">
          <div>
            <div class="font-extrabold text-sm text-[#2C1E16]">${title}</div>
            <div class="text-xs text-[#5A3A27] mt-0.5">📅 ${entryFmt} — ${exitFmt} (${calcDaysBetween(s.entry, s.exit)} дн.)</div>
            ${s.lat && s.lon ? `<div class="text-[10px] font-mono text-[#6E4730] mt-0.5">🌐 ${s.lat}, ${s.lon}</div>` : ''}
          </div>
          <button type="button" onclick="deleteStay(${s.id})" class="text-xs bg-[#C85A32]/15 hover:bg-[#C85A32]/30 text-[#9E3C19] font-bold px-2.5 py-1.5 rounded-xl border border-[#C85A32]">🗑️</button>
        </div>`;
      })
      .join('');
  }

  renderMap();
}
// --- 7. ХРОНОЛОГИЯ ПУТИ И PDF-ОТЧЁТ ---
function renderRouteTimeline() {
  const container = document.getElementById('routeTimeline');
  if (!container) return;
  const { segments } = getChronologicalRoute();

  if (segments.length === 0) {
    container.innerHTML = `<p class="text-xs text-[#6E4730]">Маршрут пока пуст. Добавьте первую локацию!</p>`;
    return;
  }

  container.innerHTML = segments
    .map((seg, i) => {
      const title = [seg.country, seg.city, seg.district].filter(Boolean).join(' / ');
      const dateStr = new Date(seg.entry).toLocaleDateString('ru-RU');
      return `
      <div class="relative pl-6 pb-3 border-l-2 border-[#C85A32] last:border-transparent">
        <div class="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-[#C85A32] border-2 border-[#2C1E16]"></div>
        <div class="bg-[#F7EFE2] p-2.5 rounded-xl border border-[#2C1E16]/40">
          <div class="flex justify-between items-start gap-2">
            <span class="font-extrabold text-xs text-[#2C1E16]">${i + 1}. ${title}</span>
            <span class="text-[10px] font-bold bg-[#FFFDF8] px-2 py-0.5 rounded border border-[#2C1E16]">${seg.days} дн.</span>
          </div>
          <div class="text-[11px] text-[#5A3A27] mt-1">
            Въезд: ${dateStr} ${seg.distFromPrev > 0 ? `• Переход: <b>+${seg.distFromPrev} км</b>` : ''}
          </div>
        </div>
      </div>`;
    })
    .join('');
}

function generatePdfReport() {
  const name = localStorage.getItem('rtw_profile_name') || 'Путешественник';
  const { segments, totalKm } = getChronologicalRoute();
  const totalDays = stays.reduce((acc, s) => acc + calcDaysBetween(s.entry, s.exit), 0);

  const reportHtml = `
    <div style="font-family: sans-serif; padding: 20px; color: #2C1E16; background: #FFFDF8;">
      <h1 style="border-bottom: 2px solid #2C1E16; padding-bottom: 8px;">Wayfarer • Дневник путешествия</h1>
      <p><b>Путешественник:</b> ${name}</p>
      <p><b>Итого в пути:</b> ${totalDays} дн. • <b>Пройдено:</b> ${totalKm.toLocaleString('ru-RU')} км</p>
      <h3 style="margin-top: 16px;">Маршрут:</h3>
      <ul>
        ${segments
          .map(
            (s) =>
              `<li><b>${[s.country, s.city, s.district].filter(Boolean).join(', ')}</b> — с ${new Date(
                s.entry
              ).toLocaleDateString('ru-RU')} (${s.days} дн.)</li>`
          )
          .join('')}
      </ul>
      <h3 style="margin-top: 16px;">Расходы (${expenses.length} записей):</h3>
      <ul>
        ${expenses
          .map((e) => `<li>${e.date} | ${e.category}: <b>${e.amount} ${e.currency}</b> (${e.country}) — ${e.comment || ''}</li>`)
          .join('')}
      </ul>
    </div>`;

  const container = document.getElementById('pdfReportContainer');
  if (typeof html2pdf !== 'undefined' && container) {
    container.innerHTML = reportHtml;
    container.classList.remove('hidden');
    html2pdf()
      .from(container)
      .save(`Wayfarer_Report_${new Date().toISOString().slice(0, 10)}.pdf`)
      .then(() => {
        container.classList.add('hidden');
        container.innerHTML = '';
      });
  } else {
    const win = window.open('', '_blank');
    win.document.write(reportHtml);
    win.document.close();
    win.print();
  }
}
// --- 8. ВАЛЮТЫ И КОНВЕРТЕР ---
let currencies = JSON.parse(localStorage.getItem('rtw_currencies')) || [
  { code: 'USD', name: 'Доллар США', rate: 1 },
  { code: 'RUB', name: 'Российский рубль', rate: 92.5 },
  { code: 'PHP', name: 'Филиппинское песо', rate: 56.2 },
  { code: 'THB', name: 'Тайский бат', rate: 34.8 },
  { code: 'EUR', name: 'Евро', rate: 0.92 }
];

function saveCurrencies() {
  localStorage.setItem('rtw_currencies', JSON.stringify(currencies));
}

function renderCurrencyConverter(baseCode = 'USD', baseValue = 1) {
  const container = document.getElementById('currencyInputs');
  if (!container) return;

  const baseCurr = currencies.find((c) => c.code === baseCode) || currencies[0];
  const usdEquivalent = baseValue / baseCurr.rate;

  container.innerHTML = currencies
    .map((c) => {
      const val = c.code === baseCode ? baseValue : +(usdEquivalent * c.rate).toFixed(2);
      return `
      <div class="flex items-center gap-2 bg-[#F7EFE2] p-2 rounded-xl border border-[#2C1E16]">
        <div class="w-24 shrink-0">
          <div class="font-extrabold text-sm text-[#2C1E16]">${c.code}</div>
          <div class="text-[10px] text-[#6E4730] truncate">${c.name}</div>
        </div>
        <input
          type="number"
          step="any"
          value="${val || ''}"
          oninput="recalcCurrencies('${c.code}', this.value)"
          class="sketch-input bg-[#FFFDF8] w-full rounded-lg px-3 py-1.5 text-right font-extrabold text-sm"
        />
        ${
          c.code !== 'USD'
            ? `<button type="button" onclick="removeCurrency('${c.code}')" class="text-xs text-[#9E3C19] px-1.5 font-bold">✕</button>`
            : `<span class="w-5"></span>`
        }
      </div>`;
    })
    .join('');
}

function recalcCurrencies(changedCode, rawVal) {
  const val = parseFloat(rawVal) || 0;
  const baseCurr = currencies.find((c) => c.code === changedCode);
  if (!baseCurr) return;
  const usdAmount = val / baseCurr.rate;

  const inputs = document.querySelectorAll('#currencyInputs input[type="number"]');
  currencies.forEach((c, idx) => {
    if (c.code !== changedCode && inputs[idx]) {
      inputs[idx].value = val === 0 ? '' : +(usdAmount * c.rate).toFixed(2);
    }
  });
}

function addNewCurrency() {
  const code = document.getElementById('newCurrCode').value.trim().toUpperCase();
  const name = document.getElementById('newCurrName').value.trim();
  const rate = parseFloat(document.getElementById('newCurrRate').value);

  if (!code || !name || !rate || rate <= 0) return alert('Заполните код, название и курс к 1 USD');
  if (currencies.some((c) => c.code === code)) return alert('Такая валюта уже есть в списке');

  currencies.push({ code, name, rate });
  saveCurrencies();
  document.getElementById('newCurrCode').value = '';
  document.getElementById('newCurrName').value = '';
  document.getElementById('newCurrRate').value = '';
  renderCurrencyConverter();
  syncExpenseFormDefaults();
}

function removeCurrency(code) {
  currencies = currencies.filter((c) => c.code !== code);
  saveCurrencies();
  renderCurrencyConverter();
  syncExpenseFormDefaults();
}

async function fetchLiveRates() {
  const btn = document.getElementById('updateRatesBtn');
  const tsEl = document.getElementById('ratesTimestamp');
  btn.textContent = '⏳ Загрузка...';
  try {
    const res = await fetch('https://er-api.com');
    const data = await res.json();
    if (data && data.rates) {
      currencies = currencies.map((c) => ({
        ...c,
        rate: data.rates[c.code] ? +data.rates[c.code].toFixed(4) : c.rate
      }));
      saveCurrencies();
      renderCurrencyConverter();
      if (tsEl) tsEl.textContent = `Обновлено: ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
    }
  } catch (e) {
    alert('Не удалось обновить курсы — проверьте подключение к интернету.');
  }
  btn.textContent = '🔄 Обновить курсы';
}
// --- 9. КОНТРОЛЬ РАСХОДОВ И ЧЕКИ ---
let expenses = JSON.parse(localStorage.getItem('rtw_expenses')) || [];

function syncExpenseFormDefaults() {
  const sel = document.getElementById('expCurrency');
  if (sel) {
    const prev = sel.value;
    sel.innerHTML = currencies.map((c) => `<option value="${c.code}">${c.code} (${c.name})</option>`).join('');
    if (prev && currencies.some((c) => c.code === prev)) sel.value = prev;
  }
  const countryInput = document.getElementById('expCountry');
  const current = stays.find((s) => !s.exit) || stays[0];
  if (countryInput && !countryInput.value && current) {
    countryInput.value = [current.country, current.city].filter(Boolean).join(', ');
  }
}

async function saveExpense() {
  const amount = parseFloat(document.getElementById('expAmount').value);
  const currency = document.getElementById('expCurrency').value;
  const category = document.getElementById('expCategory').value;
  const country = document.getElementById('expCountry').value.trim();
  const comment = document.getElementById('expComment').value.trim();
  const photoInput = document.getElementById('expPhoto');

  if (!amount || amount <= 0) return alert('Введите сумму расхода');

  const photoBase64 = photoInput.files[0] ? await compressImage(photoInput.files[0]) : null;

  expenses.unshift({
    id: Date.now(),
    amount,
    currency,
    category,
    country: country || 'В пути',
    comment,
    photo: photoBase64,
    date: new Date().toLocaleDateString('ru-RU')
  });

  localStorage.setItem('rtw_expenses', JSON.stringify(expenses));

  document.getElementById('expAmount').value = '';
  document.getElementById('expComment').value = '';
  photoInput.value = '';
  document.getElementById('expFileLabel').classList.add('hidden');
  renderExpenses();
}

function deleteExpense(id) {
  if (!confirm('Удалить запись о расходе?')) return;
  expenses = expenses.filter((e) => e.id !== id);
  localStorage.setItem('rtw_expenses', JSON.stringify(expenses));
  renderExpenses();
}

function renderExpenses() {
  const listEl = document.getElementById('expensesList');
  const sumEl = document.getElementById('expSummary');
  if (!listEl) return;

  const query = (document.getElementById('expSearch')?.value || '').toLowerCase();
  const catFilter = document.getElementById('expFilterCat')?.value || 'ALL';

  const filtered = expenses.filter((e) => {
    const matchCat = catFilter === 'ALL' || e.category === catFilter;
    const matchText =
      !query ||
      (e.comment && e.comment.toLowerCase().includes(query)) ||
      (e.country && e.country.toLowerCase().includes(query)) ||
      e.category.toLowerCase().includes(query);
    return matchCat && matchText;
  });

  const totalUsd = filtered.reduce((sum, e) => {
    const curr = currencies.find((c) => c.code === e.currency);
    const rate = curr ? curr.rate : 1;
    return sum + e.amount / rate;
  }, 0);

  if (sumEl) {
    sumEl.innerHTML = `<span>Записей: <b>${filtered.length}</b></span><span>Итого ≈ <b>$${totalUsd.toFixed(2)} USD</b></span>`;
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `<p class="text-center text-xs text-[#6E4730] py-4">Расходов по фильтру не найдено</p>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(
      (e) => `
    <div class="sketch-card p-3 rounded-2xl space-y-1.5">
      <div class="flex justify-between items-start gap-2">
        <div>
          <span class="text-xs font-extrabold text-[#2E6F40]">${e.category}</span>
          <span class="text-[10px] text-[#6E4730] ml-1.5">• ${e.country} (${e.date})</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="font-extrabold text-sm text-[#2C1E16]">${e.amount} ${e.currency}</span>
          <button type="button" onclick="deleteExpense(${e.id})" class="text-xs text-[#9E3C19] font-bold">✕</button>
        </div>
      </div>
      ${e.comment ? `<p class="text-xs text-[#5A3A27] bg-[#F7EFE2] px-2.5 py-1.5 rounded-lg">${e.comment}</p>` : ''}
      ${
        e.photo
          ? `<button type="button" onclick="openImageModal('${e.photo}', 'Чек: ${e.amount} ${e.currency}')" class="text-[11px] font-bold text-[#2E6F40] underline">📸 Открыть фото чека</button>`
          : ''
      }
    </div>`
    )
    .join('');
}
// --- 10. БИЛЕТЫ, ДОКУМЕНТЫ, БЭКАПЫ И СТАРТ ---
let vaultItems = JSON.parse(localStorage.getItem('rtw_vault')) || [];

async function saveVaultItem(type) {
  if (type === 'ticket') {
    const transport = document.getElementById('ticketTransport').value;
    const dateTime = document.getElementById('ticketDateTime').value;
    const route = document.getElementById('ticketRoute').value.trim();
    const photoInput = document.getElementById('ticketPhoto');

    if (!route) return alert('Укажите маршрут билета');
    const photoBase64 = photoInput.files[0] ? await compressImage(photoInput.files[0]) : null;

    vaultItems.unshift({
      id: Date.now(),
      type: 'ticket',
      transport,
      dateTime,
      title: route,
      photo: photoBase64
    });

    document.getElementById('ticketRoute').value = '';
    document.getElementById('ticketDateTime').value = '';
    photoInput.value = '';
    document.getElementById('ticketFileLabel').classList.add('hidden');
  } else if (type === 'doc') {
    const title = document.getElementById('docTitle').value.trim();
    const photoInput = document.getElementById('docPhoto');

    if (!title) return alert('Введите название документа');
    const photoBase64 = photoInput?.files[0] ? await compressImage(photoInput.files[0]) : null;

    vaultItems.unshift({
      id: Date.now(),
      type: 'doc',
      title,
      photo: photoBase64
    });

    document.getElementById('docTitle').value = '';
    if (photoInput) photoInput.value = '';
    const lbl = document.getElementById('docFileLabel');
    if (lbl) lbl.classList.add('hidden');
  }

  localStorage.setItem('rtw_vault', JSON.stringify(vaultItems));
  renderVault();
  renderQuickDocsBar();
}

function deleteVaultItem(id) {
  if (!confirm('Удалить элемент?')) return;
  vaultItems = vaultItems.filter((item) => item.id !== id);
  localStorage.setItem('rtw_vault', JSON.stringify(vaultItems));
  renderVault();
  renderQuickDocsBar();
}

function renderQuickDocsBar() {
  const bar = document.getElementById('quickDocsBar');
  if (!bar) return;
  const docs = vaultItems.filter((i) => i.type === 'doc');

  if (docs.length === 0) {
    bar.innerHTML = `<span class="text-[11px] text-[#6E4730]">Нет сохранённых копий</span>`;
    return;
  }

  bar.innerHTML = docs
    .map(
      (d) => `
    <button type="button" onclick="${d.photo ? `openImageModal('${d.photo}', '${d.title}')` : `openPage('vault')`}" class="text-[11px] font-bold bg-[#F7EFE2] hover:bg-[#E59A38]/30 text-[#2C1E16] px-2 py-0.5 rounded-lg border border-[#2C1E16]">
      📄 ${d.title}
    </button>`
    )
    .join('');
}

function renderVault() {
  const listEl = document.getElementById('vaultList');
  if (!listEl) return;

  if (vaultItems.length === 0) {
    listEl.innerHTML = `<p class="text-center text-xs text-[#6E4730] py-3">Билетов и документов пока нет</p>`;
    return;
  }

  listEl.innerHTML = vaultItems
    .map((item) => {
      const isTicket = item.type === 'ticket';
      const dateLabel = item.dateTime ? new Date(item.dateTime).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '';
      return `
      <div class="sketch-card p-3 rounded-2xl flex justify-between items-center gap-2">
        <div>
          <div class="text-[10px] font-extrabold uppercase text-[#6D597A]">${isTicket ? item.transport : '🛂 Документ'}</div>
          <div class="font-extrabold text-sm text-[#2C1E16]">${item.title}</div>
          ${dateLabel ? `<div class="text-xs text-[#5A3A27]">🕒 ${dateLabel}</div>` : ''}
          ${
            item.photo
              ? `<button type="button" onclick="openImageModal('${item.photo}', '${item.title}')" class="mt-1 text-[11px] font-bold text-[#6D597A] underline">📎 Открыть скан / фото</button>`
              : ''
          }
        </div>
        <button type="button" onclick="deleteVaultItem(${item.id})" class="text-xs text-[#9E3C19] font-bold px-2 py-1">🗑️</button>
      </div>`;
    })
    .join('');
}

function exportBackup() {
  const backupData = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    profileName: localStorage.getItem('rtw_profile_name') || 'Путешественник',
    stays,
    expenses,
    currencies,
    vaultItems
  };

  const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Wayfarer_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importBackup(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (data.profileName) localStorage.setItem('rtw_profile_name', data.profileName);
      if (Array.isArray(data.stays)) {
        stays = data.stays;
        localStorage.setItem('rtw_stays', JSON.stringify(stays));
      }
      if (Array.isArray(data.expenses)) {
        expenses = data.expenses;
        localStorage.setItem('rtw_expenses', JSON.stringify(expenses));
      }
      if (Array.isArray(data.currencies)) {
        currencies = data.currencies;
        localStorage.setItem('rtw_currencies', JSON.stringify(currencies));
      }
      if (Array.isArray(data.vaultItems)) {
        vaultItems = data.vaultItems;
        localStorage.setItem('rtw_vault', JSON.stringify(vaultItems));
      }
      alert('✅ Бэкап успешно восстановлен!');
      initApp();
    } catch (err) {
      alert('❌ Ошибка чтения файла бэкапа');
    }
  };
  reader.readAsText(file);
}

function initApp() {
  loadProfile();
  renderAllLocationWidgets();
  renderQuickDocsBar();
  syncExpenseFormDefaults();
  renderCurrencyConverter();
  renderVault();
}

document.addEventListener('DOMContentLoaded', initApp);
