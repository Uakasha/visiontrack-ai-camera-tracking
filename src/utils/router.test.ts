import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LAYERS,
  countEnabledLayers,
  getRoutePath,
  getRouteTitle,
  loadPersistedLayers,
  parseRoute,
} from './router';

test('parseRoute resolves canonical routes, aliases, trailing slashes, and fallback', () => {
  assert.equal(parseRoute('/'), 'camera');
  assert.equal(parseRoute(''), 'camera');
  assert.equal(parseRoute('/camera'), 'camera');
  assert.equal(parseRoute('/camera/'), 'camera');
  assert.equal(parseRoute('/settings'), 'settings');
  assert.equal(parseRoute('/settings/'), 'settings');
  assert.equal(parseRoute('/options'), 'settings');
  assert.equal(parseRoute('/help'), 'help');
  assert.equal(parseRoute('/help/'), 'help');
  assert.equal(parseRoute('/how-it-works'), 'help');
  assert.equal(parseRoute('/info'), 'help');
  assert.equal(parseRoute('/unknown-path'), 'camera');
});

test('getRoutePath and getRouteTitle return stable route metadata', () => {
  assert.equal(getRoutePath('camera'), '/');
  assert.equal(getRoutePath('settings'), '/settings');
  assert.equal(getRoutePath('help'), '/help');
  assert.match(getRouteTitle('settings'), /Settings/);
  assert.match(getRouteTitle('help'), /Help/);
  assert.match(getRouteTitle('camera'), /VisionTrack AI/);
});

test('loadPersistedLayers safely restores booleans and ignores malformed storage', () => {
  assert.deepEqual(loadPersistedLayers(null), DEFAULT_LAYERS);
  assert.deepEqual(loadPersistedLayers('{broken json'), DEFAULT_LAYERS);
  assert.deepEqual(
    loadPersistedLayers(
      JSON.stringify({ hands: false, face: true, eyesMouth: 'bad', body: false })
    ),
    { hands: false, face: true, eyesMouth: true, body: false }
  );
  assert.equal(
    countEnabledLayers({ hands: false, face: true, eyesMouth: true, body: false }),
    2
  );
});
