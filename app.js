const CONFIG = {
  stops: [
    { name: 'Finchley Central (southbound)', id: '9400ZZLUFYC2' },
    { name: 'Finchley Central (northbound)', id: '9400ZZLUFYC1' },
    { name: 'Long Lane (Stop A)', id: '490009322A' },
    { name: 'Long Lane (Stop L)', id: '490009322S2' },
    { name: 'Long Lane (Stop B)', id: '490009322B' },
    { name: 'Victoria Park (Stop MM)', id: '490006642S' }
  ],
  links: [
    ['Gmail', 'https://mail.google.com'],
    ['Calendar', 'https://calendar.google.com'],
    ['Drive', 'https://drive.google.com'],
    ['GitHub', 'https://github.com']
  ]
};
const $ = id => document.getElementById(id);
const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const row = (...kids) => { const r = el('div', '', 'row'); r.append(...kids); return r; };
const fmt = (d, o) => d.toLocaleDateString('en-GB', o);

function tick() {
  const now = new Date();
  $('clock').textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = fmt(now, { weekday: 'long', day: 'numeric', month: 'long' });
}

// ---------- Arrivals ----------
const TUBE = { Northern: 'N', Victoria: 'V', Central: 'C', Jubilee: 'J', Elizabeth: 'E',
  Piccadilly: 'P', District: 'D', Circle: 'Ci', Bakerloo: 'B', Metropolitan: 'M',
  'Hammersmith & City': 'H', Overground: 'O', 'Waterloo & City': 'W&C' };
const shortLine = n => TUBE[n] || n;
const shortDest = d => d.replace(/ Underground Station$/, '').replace(/ Station$/, '');

async function loadArrivals() {
  const results = await Promise.allSettled(CONFIG.stops.map(async ({ name, id }) => {
    const res = await fetch(`https://api.tfl.gov.uk/StopPoint/${id}/Arrivals`);
    if (!res.ok) throw new Error(`Arrivals ${res.status} for ${name}`);
    const arr = (await res.json()).sort((a, b) => a.timeToStation - b.timeToStation).slice(0, 3);
    return { name, arr };
  }));

  $('arrivals').replaceChildren(...results.map((r, i) => {
    const tile = el('div', '', 'tile');
    tile.append(el('div', CONFIG.stops[i].name, 'tname'));

    if (r.status === 'rejected') {
      console.error('Arrivals failed:', r.reason);
      tile.append(el('div', 'Unavailable', 'arr'));
      return tile;
    }
    if (!r.value.arr.length) tile.append(el('div', 'No arrivals', 'arr'));

    for (const a of r.value.arr) {
      const mins = Math.round(a.timeToStation / 60);   // TfL returns seconds
      const line = el('div', '', 'arr');
      line.append(el('span', shortLine(a.lineName), 'line'), el('span', shortDest(a.destinationName), 'dest'),
        el('span', mins <= 0 ? 'due' : `${mins} min`, 'eta'));
      tile.append(line);
    }
    return tile;
  }));
}

// ---------- Location ----------
function getLocation() {
  try { return JSON.parse(localStorage.getItem('dashLocation')); } catch { return null; }
}

function setLocation() {
  if (!navigator.geolocation) { alert('Location is not available in this browser.'); return; }
  navigator.geolocation.getCurrentPosition(
    p => {
      localStorage.setItem('dashLocation', JSON.stringify({
        name: 'My location',
        lat: +p.coords.latitude.toFixed(4),
        lon: +p.coords.longitude.toFixed(4)
      }));
      loadWeather();
    },
    err => {
      console.error('Location failed:', err);
      alert('Location was not allowed. Click the button again and choose Allow.');
    },
    { timeout: 15000 }
  );
}

// ---------- Weather ----------
const ICON = {
  sun: '<circle cx="16" cy="16" r="9" fill="#F2B233"/>',
  moon: '<circle cx="16" cy="16" r="9" fill="#D9DEE8"/><circle cx="21" cy="12" r="8" fill="#111111"/>',
  cloud: '<circle cx="11" cy="16" r="6" fill="#B8BEC6"/><circle cx="19" cy="13" r="8" fill="#B8BEC6"/><rect x="5" y="16" width="20" height="7" rx="3.5" fill="#B8BEC6"/>',
  partly: '<circle cx="11" cy="10" r="6" fill="#F2B233"/><circle cx="19" cy="18" r="6.5" fill="#B8BEC6"/><rect x="11" y="18" width="16" height="7" rx="3.5" fill="#B8BEC6"/>',
  rain: '<circle cx="11" cy="12" r="5" fill="#B8BEC6"/><circle cx="18" cy="10" r="6.5" fill="#B8BEC6"/><rect x="6" y="12" width="17" height="6" rx="3" fill="#B8BEC6"/>' +
    [9, 15, 21].map(x => `<rect x="${x}" y="22" width="2.4" height="7" rx="1.2" fill="#4DA3E0"/>`).join('')
};
const svgIcon = (kind, size = 24) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg width="${size}" height="${size}" viewBox="4 4 24 24" aria-hidden="true">${ICON[kind]}</svg>`;
  return t.content.firstChild;
};

// Open-Meteo WMO weather codes -> icon kind
function wmoKind(code, night) {
  if (code === 0) return night ? 'moon' : 'sun';
  if (code <= 2) return night ? 'moon' : 'partly';
  if (code === 3 || code === 45 || code === 48) return 'cloud';
  if (code >= 51) return 'rain';
  return 'cloud';
}

async function loadWeather() {
  const weather = $('weather');
  const loc = getLocation();

  if (!loc) {
    const head = el('div', '', 'wlabel');
    const btn = el('button', 'Use my location', 'wtoggle');
    btn.type = 'button';
    btn.onclick = setLocation;
    head.append(el('span', 'Weather'), btn);
    weather.replaceChildren(head);
    return;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
      `&current=temperature_2m,weather_code&hourly=temperature_2m,precipitation_probability,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=auto&forecast_days=5`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Weather ${res.status}`);
    const d = await res.json();

    const isNight = h => h < 6 || h >= 20;
    const nowHour = +d.current.time.slice(11, 13);
    const start = d.hourly.time.findIndex(t => t.slice(0, 13) === d.current.time.slice(0, 13));

    const hours = d.hourly.time.slice(start, start + 6).map((t, k) => {
      const i = start + k, hr = +t.slice(11, 13);
      return { label: k === 0 ? 'Now' : t.slice(11, 16), kind: wmoKind(d.hourly.weather_code[i], isNight(hr)),
        temp: Math.round(d.hourly.temperature_2m[i]), rain: d.hourly.precipitation_probability[i] };
    });

    const days = d.daily.time.map((t, k) => ({
      name: k === 0 ? 'Today' : new Date(t + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' }),
      kind: wmoKind(d.daily.weather_code[k], false),
      hi: Math.round(d.daily.temperature_2m_max[k]),
      lo: Math.round(d.daily.temperature_2m_min[k]),
      rain: d.daily.precipitation_probability_max[k]
    }));

    const wet = hours.find(h => h.rain > 20);
    const summary = wet ? `Rain from ${wet.label}` : 'No rain expected in the next 6 hours';

    const head = el('div', '', 'wlabel');
    const placeBtn = el('button', loc.name, 'wtoggle');
    placeBtn.type = 'button';
    placeBtn.title = 'Update location';
    placeBtn.onclick = setLocation;
    head.append(el('span', 'Weather'), placeBtn);

    const hero = el('div', '', 'w-hero');
    const heroRow = el('div', '', 'w-heroRow');
    heroRow.append(el('div', `${Math.round(d.current.temperature_2m)}°`, 'w-temp'),
      svgIcon(wmoKind(d.current.weather_code, isNight(nowHour)), 52));
    hero.append(heroRow, el('div', summary, 'w-sum'));

    const daily = el('div', '', 'w-daily');
    const dayHead = el('div', '', 'w-dayhead');
    dayHead.append(el('span'), el('span'), el('span'), el('span'), el('span', 'Low', 'w-lo'), el('span', 'High', 'w-hi'));
    daily.append(dayHead, ...days.map(dy => {
      const r = el('div', '', 'w-day');
      r.append(el('span', dy.name), svgIcon(dy.kind), el('span', dy.rain > 20 ? `${dy.rain}%` : '', 'w-rain'),
        el('span'), el('span', `${dy.lo}°`, 'w-lo'), el('span', `${dy.hi}°`, 'w-hi'));
      return r;
    }));

    const top = el('div', '', 'w-top');
    top.append(hero, daily);

    const hoursBox = el('div', '', 'w-hours');
    hoursBox.append(...hours.map(h => {
      const c = el('div', '', 'w-hour');
      c.append(el('span', h.label, 'w-time'), svgIcon(h.kind), el('span', `${h.temp}°`, 'w-ht'),
        el('span', h.rain > 20 ? `${h.rain}%` : '', 'w-hrain'));
      return c;
    }));

    weather.replaceChildren(head, top, hoursBox);
  } catch (err) {
    console.error('Weather failed:', err);
    weather.replaceChildren(el('div', 'Weather unavailable', 'wlabel'));
  }
}

// ---------- Calendar ----------
// interactive = false: silent refresh, no sign-in popup.
// interactive = true: only from the button click, shows Google's sign-in if needed.
async function loadEvents(interactive = false) {
  try {
    const { token } = await chrome.identity.getAuthToken({ interactive });

    // Monday 00:00 to next Monday 00:00 (week runs Mon-Sun)
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?' +
      new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(),
        singleEvents: 'true', orderBy: 'startTime', maxResults: '25' });
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Calendar API ${res.status}`);
    const { items = [] } = await res.json();

    $('events').replaceChildren(...(items.length ? items : [null]).map(ev => {
      if (!ev) return row(el('span', 'Nothing this week'));
      const d = ev.start.dateTime ? new Date(ev.start.dateTime) : new Date(ev.start.date + 'T00:00:00');
      const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
      const time = ev.start.dateTime
        ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        : 'All day';
      return row(el('span', day, 'day'), el('span', time), el('span', ev.summary || '(no title)'));
    }));
  } catch (err) {
    console.error('Calendar failed:', err);
    const btn = el('button', interactive ? 'Calendar unavailable. Retry' : 'Connect Google Calendar');
    btn.onclick = () => loadEvents(true);
    $('events').replaceChildren(row(btn));
  }
}

// ---------- Responsive scaling ----------
// Wide screens: page fills the window up to 60% of the monitor's width, text scales (1440 px = 1x, capped at 1.5x).
// Narrow screens (phones): page is full width at 1x, no cap.
function fitLayout() {
  const narrow = window.innerWidth <= 800;
  const z = narrow ? 1 : Math.min(1.3, Math.max(0.9, window.innerWidth / 1440));
  const visualW = narrow ? window.innerWidth : Math.min(window.innerWidth, Math.max(window.innerWidth * 0.7, 1280));
  document.documentElement.style.zoom = z;
  document.querySelector('.page').style.maxWidth = narrow ? '' : Math.round(visualW / z) + 'px';
}
window.addEventListener('resize', fitLayout);
fitLayout();

// ---------- Mail ----------
function fillMail(id, items) {
  $(id).replaceChildren(...(items.length ? items : [null]).map(m => {
    if (!m) return row(el('span', 'Nothing here'));
    const r = el('a', '', `mrow ${m.unread ? 'unread' : 'read'}`);
    r.href = 'https://mail.google.com';
    r.target = '_blank';
    const body = el('div', '', 'mbody');
    body.append(el('span', m.from, 'mfrom'), el('span', m.subject, 'msub'));
    r.append(el('span', '', 'mdot'), body);
    return r;
  }));
}

async function loadMail(interactive = false) {
  try {
    const { token } = await chrome.identity.getAuthToken({ interactive });
    const auth = { headers: { Authorization: `Bearer ${token}` } };

    const list = async q => {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5&q=${encodeURIComponent(q)}`, auth);
      if (!r.ok) throw new Error(`Gmail ${r.status}`);
      const { messages = [] } = await r.json();
      return Promise.all(messages.map(async m => {
        const g = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, auth);
        if (!g.ok) throw new Error(`Gmail ${g.status}`);
        const msg = await g.json();
        const h = name => (msg.payload.headers.find(x => x.name === name) || {}).value || '';
        return {
          from: h('From').replace(/<.*>/, '').replace(/"/g, '').trim() || 'Unknown',
          subject: h('Subject') || '(no subject)',
          unread: (msg.labelIds || []).includes('UNREAD')
        };
      }));
    };

    const [inbox, updates] = await Promise.all([
      list('in:inbox'),
      list('category:updates')
    ]);
    fillMail('inbox', inbox);
    fillMail('updates', updates);
  } catch (err) {
    console.error('Mail failed:', err);
    for (const id of ['inbox', 'updates']) {
      const btn = el('button', interactive ? 'Gmail unavailable. Retry' : 'Connect Gmail');
      btn.onclick = () => loadMail(true);
      $(id).replaceChildren(row(btn));
    }
  }
}

// ---------- Layout ----------
// Column and row numbers are 1-based. Widths are in columns of a 12-column grid.
const GRID_COLS = 12;
const DEFAULT_LAYOUT = [
  { id: 'weather',  col: 1, row: 1, span: 6,  rowSpan: 1, minSpan: 4 },
  { id: 'calendar', col: 7, row: 1, span: 6,  rowSpan: 1, minSpan: 4 },
  { id: 'arrivals', col: 1, row: 2, span: 12, rowSpan: 1, minSpan: 4 },
  { id: 'inbox',    col: 1, row: 3, span: 6,  rowSpan: 1, minSpan: 4 },
  { id: 'updates',  col: 7, row: 3, span: 6,  rowSpan: 1, minSpan: 4 }
];

// Use the saved layout if there is one, otherwise the default. Widths are clamped
// to each widget's minimum and to the grid, so a bad saved value can't break the page.
function loadLayout() {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('dashLayout')) || []; } catch {}
  return DEFAULT_LAYOUT.map(def => {
    const w = { ...def, ...(saved.find(s => s.id === def.id) || {}) };
    w.span = Math.min(GRID_COLS, Math.max(w.minSpan, w.span));
    w.col = Math.min(GRID_COLS + 1 - w.span, Math.max(1, w.col));
    return w;
  });
}

function applyLayout() {
  for (const w of loadLayout()) {
    const node = document.querySelector(`[data-id="${w.id}"]`);
    if (!node) continue;
    node.style.gridColumn = `${w.col} / span ${w.span}`;
    node.style.gridRow = `${w.row} / span ${w.rowSpan}`;
  }
}

// ---------- Static bits ----------
$('links').replaceChildren(...CONFIG.links.map(([name, href]) => Object.assign(el('a', name), { href })));

// The "/" hint only shows while the page (not the address bar) has focus.
const hint = () => { $('hint').hidden = !document.hasFocus() || document.activeElement === $('q'); };
for (const type of ['focus', 'blur', 'focusin', 'focusout']) window.addEventListener(type, () => setTimeout(hint));
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.activeElement !== $('q')) { e.preventDefault(); $('q').focus(); }
});

// ---------- Start ----------
applyLayout(); tick(); hint(); loadWeather(); loadEvents(); loadArrivals(); loadMail();
setInterval(tick, 10000);
setInterval(loadWeather, 900000);
setInterval(loadEvents, 300000);
setInterval(loadArrivals, 60000);
setInterval(loadMail, 300000);