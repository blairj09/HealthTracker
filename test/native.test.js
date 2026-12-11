const test = require('node:test'), assert = require('node:assert');
const load = plugins => { delete require.cache[require.resolve('../native.js')]; global.window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: plugins } }; return require('../native.js'); };

test('browser (no Capacitor) is a no-op', async () => {
  global.window = {}; delete require.cache[require.resolve('../native.js')];
  const N = require('../native.js');
  assert.equal(N.isNative, false);
  assert.deepEqual(await N.latestWatch(), { hr: null, hrAt: 0, tempF: null, tempAt: 0 });
  assert.equal((await N.watchStatus()).state, 'unsupported');
});

test('latestWatch picks newest samples and converts C to F', async () => {
  const now = Date.parse('2026-12-11T20:00:00Z');
  const N = load({ Health: { isAvailable: async () => ({ available: true }), readSamples: async ({ dataType }) => ({ samples: dataType === 'heartRate'
    ? [{ value: 70, endDate: '2026-12-11T19:40:00Z' }, { value: 74.4, endDate: '2026-12-11T19:55:00Z' }]
    : [{ value: 37, endDate: '2026-12-11T18:00:00Z' }] }) } });
  const r = await N.latestWatch(now);
  assert.equal(r.hr, 74); assert.equal(r.tempF, 98.6); assert.equal(r.hrAt, Date.parse('2026-12-11T19:55:00Z'));
});

test('scheduleReminders cancels pending then schedules one per time', async () => {
  const calls = [];
  const N = load({ LocalNotifications: {
    checkPermissions: async () => ({ display: 'granted' }), getPending: async () => ({ notifications: [{ id: 9 }] }),
    cancel: async a => calls.push(['cancel', a.notifications.length]), schedule: async a => calls.push(['schedule', a.notifications.length]) } });
  await N.scheduleReminders([Date.now() + 1e6, Date.now() + 2e6]);
  assert.deepEqual(calls, [['cancel', 1], ['schedule', 2]]);
});
