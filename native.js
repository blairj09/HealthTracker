// Bridge to the native Android shell (Capacitor). Everything here is a no-op in a normal browser,
// so the same code still runs as a plain PWA.
const Native = (() => {
  const cap = window.Capacitor, isNative = !!cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android';
  const plug = n => cap?.Plugins?.[n];
  const HEALTH_TYPES = ['heartRate', 'bodyTemperature'];
  const none = { hr: null, hrAt: 0, tempF: null, tempAt: 0 };

  // ---- Health Connect (Pixel Watch heart rate and temperature) ----
  async function watchStatus() {
    const H = plug('Health');
    if (!isNative || !H) return { state: 'unsupported' };
    try {
      const a = await H.isAvailable();
      if (!a.available) return { state: 'unavailable', reason: a.reason || '' };
      const s = await H.checkAuthorization({ read: HEALTH_TYPES });
      return { state: s.readAuthorized.includes('heartRate') ? 'ready' : 'needs-permission', temp: s.readAuthorized.includes('bodyTemperature') };
    } catch (e) { return { state: 'unavailable', reason: String(e.message || e) }; }
  }
  async function connectWatch() {
    const H = plug('Health');
    if (!H) throw new Error('Health Connect is not available here');
    const a = await H.isAvailable();
    if (!a.available) { await H.openHealthConnectSettings?.().catch(() => {}); throw new Error('Install or enable Health Connect first'); }
    const s = await H.requestAuthorization({ read: HEALTH_TYPES, write: [] });
    if (!s.readAuthorized.includes('heartRate')) throw new Error('Heart rate permission was not granted');
    return s;
  }
  const openWatchSettings = () => plug('Health')?.openHealthConnectSettings?.();
  const cToF = c => Math.round((c * 9 / 5 + 32) * 10) / 10;
  // Newest heart rate from the last 30 minutes and newest body temperature from the last 24 hours.
  async function latestWatch(now = Date.now()) {
    const H = plug('Health');
    if (!isNative || !H) return none;
    const read = async (dataType, ms) => {
      const r = await H.readSamples({ dataType, startDate: new Date(now - ms).toISOString(), endDate: new Date(now + 6e4).toISOString(), limit: 50, ascending: false });
      return (r.samples || []).filter(s => Number.isFinite(s.value)).sort((a, b) => Date.parse(b.endDate) - Date.parse(a.endDate))[0];
    };
    const [hr, t] = await Promise.all([read('heartRate', 30 * 6e4).catch(() => null), read('bodyTemperature', 24 * 36e5).catch(() => null)]);
    return {
      hr: hr ? Math.round(hr.value) : null, hrAt: hr ? Date.parse(hr.endDate) : 0,
      tempF: t ? cToF(t.value) : null, tempAt: t ? Date.parse(t.endDate) : 0,
    };
  }

  // ---- Reminders (real scheduled notifications, work with the app closed) ----
  async function notifPermission(ask) {
    const L = plug('LocalNotifications');
    if (!L) return false;
    let p = await L.checkPermissions();
    if (p.display !== 'granted' && ask) p = await L.requestPermissions();
    return p.display === 'granted';
  }
  // times: array of epoch ms. Replaces all pending reminders.
  async function scheduleReminders(times) {
    const L = plug('LocalNotifications');
    if (!isNative || !L) return;
    const pending = await L.getPending();
    if (pending.notifications.length) await L.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
    if (!times.length || !(await notifPermission(false))) return;
    await L.schedule({
      notifications: times.map((t, i) => ({
        id: i + 1, title: 'Time for a quick check-in', body: 'Tap to log how you’re feeling.',
        schedule: { at: new Date(t), allowWhileIdle: true }, smallIcon: 'ic_stat_checkin',
      })),
    });
  }

  // ---- Sharing a file (WebView cannot download blobs or share Files itself) ----
  async function shareText(name, text, mime) {
    const F = plug('Filesystem'), S = plug('Share');
    if (!F || !S) throw new Error('Sharing is not available');
    const w = await F.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await S.share({ title: name, files: [w.uri] });
  }

  return { shareText, isNative, watchStatus, connectWatch, openWatchSettings, latestWatch, notifPermission, scheduleReminders, cToF };
})();
if (typeof module !== 'undefined') module.exports = Native;
