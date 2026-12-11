import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IphoneUsageMeter } from '../src/components/iphone/IphoneUsageMeter.tsx';

test('usage meter shows remaining data and warns as quota gets low', () => {
  const markup = renderToStaticMarkup(
    React.createElement(IphoneUsageMeter, {
      label: 'Votre consommation internet',
      usedLabel: '8 Go',
      quotaLabel: '10 Go',
      percent: 80,
      remainingLabel: 'Il vous reste',
      remainingValue: '2 Go',
      warningLabel: 'À surveiller',
      criticalLabel: 'Presque épuisé',
      prominent: true,
    })
  );

  assert.match(markup, /8 Go/);
  assert.match(markup, /2 Go/);
  assert.match(markup, /À surveiller · 80%/);
  assert.match(markup, /aria-valuenow="80"/);
  assert.match(markup, /npv-usage-fill-warning/);
});

test('usage meter clamps over-quota percentages accessibly', () => {
  const markup = renderToStaticMarkup(
    React.createElement(IphoneUsageMeter, {
      label: 'Usage',
      usedLabel: '12 Go',
      quotaLabel: '10 Go',
      percent: 140,
      criticalLabel: 'Almost used',
    })
  );

  assert.match(markup, /Almost used · 100%/);
  assert.match(markup, /aria-valuenow="100"/);
  assert.match(markup, /npv-usage-fill-critical/);
  assert.match(markup, /style="width:100%"/);
});
