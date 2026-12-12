// Edit this to make it yours.
const CONFIG = {
  countdowns: [
    ['Next exam', '2027-01-04'],
    ['Coursework deadline', '2027-01-15'],
    ['Later exam', '2027-02-11']
  ],
  lines: ['central', 'victoria', 'jubilee', 'elizabeth'],
  links: [
    ['Gmail', 'https://mail.google.com'],
    ['Calendar', 'https://calendar.google.com'],
    ['Drive', 'https://drive.google.com'],
    ['GitHub', 'https://github.com']
  ]
};
const COLOURS = { central: '#E32017', victoria: '#0098D4', jubilee: '#A0A5A9', elizabeth: '#7A63B8' };
const $ = id => document.getElementById(id);
const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const row = (...kids) => { const r = el('div', '', 'row'); r.append(...kids); return r; };
const fmt = (d, o) => d.toLocaleDateString('en-GB', o);

function tick() {
  const now = new Date();
  $('clock').textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = fmt(now, { weekday: 'long', day: 'numeric', month: 'long' });
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  $('counts').replaceChildren(...CONFIG.countdowns.map(([name, iso]) => {
    const days = Math.round((Date.parse(iso) - today) / 864e5);
    const box = el('div');
    const when = fmt(new Date(iso), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
    box.append(el('b', Math.abs(days)), el('p', name), el('small', (days < 0 ? 'days ago, ' : 'days, ') + when));
    return box;
  }));
}

async function loadLines() {
  try {
    const res = await fetch(`https://api.tfl.gov.uk/Line/${CONFIG.lines.join(',')}/Status`);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    $('lines').replaceChildren(...data.map(line => {
      const status = line.lineStatuses[0];
      const swatch = el('i');
      swatch.style.background = COLOURS[line.id] || '#8C8881';
      return row(swatch, el('span', line.name.replace(' line', '')),
        el('span', status.statusSeverityDescription, status.statusSeverity === 10 ? '' : 'bad'));
    }));
  } catch (err) {
    console.error('TfL failed:', err);
    $('lines').replaceChildren(row(el('span', 'Status unavailable. Retrying shortly.')));
  }
}

// interactive = false: silent refresh, no sign-in popup.
// interactive = true: only from the button click, shows Google's sign-in if needed.
async function loadEvents(interactive = false) {
  try {
    const { token } = await chrome.identity.getAuthToken({ interactive });
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    const url = 'https://www.googleapis.com/calendar/v3/calendars/primary/events?' +
      new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(),
        singleEvents: 'true', orderBy: 'startTime', maxResults: '5' });
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Calendar API ${res.status}`);
    const { items = [] } = await res.json();
    $('events').replaceChildren(...(items.length ? items : [null]).map(ev => {
      if (!ev) return row(el('span', 'Nothing today'));
      const time = ev.start.dateTime
        ? new Date(ev.start.dateTime).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        : 'All day';
      return row(el('span', time), el('span', ev.summary || '(no title)'));
    }));
  } catch (err) {
    console.error('Calendar failed:', err);
    const btn = el('button', interactive ? 'Calendar unavailable. Retry' : 'Connect Google Calendar');
    btn.onclick = () => loadEvents(true);
    $('events').replaceChildren(row(btn));
  }
}

for (const id of ['inbox', 'updates']) $(id).replaceChildren(row(el('span', 'Email not connected')));
$('links').replaceChildren(...CONFIG.links.map(([name, href]) => Object.assign(el('a', name), { href })));

// The "/" hint only shows while the page (not the address bar) has focus.
const hint = () => { $('hint').hidden = !document.hasFocus() || document.activeElement === $('q'); };
for (const type of ['focus', 'blur', 'focusin', 'focusout']) window.addEventListener(type, () => setTimeout(hint));
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.activeElement !== $('q')) { e.preventDefault(); $('q').focus(); }
});

tick(); hint(); loadLines(); loadEvents();
setInterval(tick, 10000);
setInterval(loadLines, 120000);
setInterval(loadEvents, 300000);