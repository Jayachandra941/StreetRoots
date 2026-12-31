import assert from 'node:assert/strict';
import test from 'node:test';
import { mapNominatimResults, mapPhotonFeatures } from '../src/services/places.ts';

test('mapPhotonFeatures maps state, city, and neighbourhood suggestions cleanly', () => {
  const states = mapPhotonFeatures(
    {
      features: [
        {
          properties: {
            osm_type: 'R',
            osm_id: 2019939,
            name: 'Karnataka',
            country: 'India',
          },
        },
      ],
    },
    'state',
  );
  assert.deepEqual(states, [
    { id: 'R-2019939', label: 'Karnataka', subtitle: 'India', state: 'Karnataka' },
  ]);

  const cities = mapPhotonFeatures(
    {
      features: [
        {
          properties: {
            osm_type: 'R',
            osm_id: 7902476,
            name: 'Bangalore',
            state: 'Karnataka',
            country: 'India',
          },
        },
        {
          properties: {
            osm_type: 'R',
            osm_id: 7902477,
            name: 'Bengaluru',
            state: 'Karnataka',
            country: 'India',
          },
        },
      ],
    },
    'city',
  );
  assert.equal(cities.length, 1);
  assert.equal(cities[0]?.label, 'Bengaluru');
  assert.equal(cities[0]?.state, 'Karnataka');

  const hoods = mapPhotonFeatures(
    {
      features: [
        {
          properties: {
            osm_type: 'N',
            osm_id: 442134548,
            name: 'KR Puram',
            county: 'Bangalore East',
            state: 'Karnataka',
            country: 'India',
          },
        },
        {
          properties: {
            osm_type: 'N',
            osm_id: 999,
            name: 'Flat 12, Main Road',
            state: 'Karnataka',
            country: 'India',
          },
        },
      ],
    },
    'neighbourhood',
  );
  assert.equal(hoods.length, 1);
  assert.equal(hoods[0]?.neighbourhood, 'KR Puram');
  assert.equal(hoods[0]?.city, 'Bengaluru');
  assert.equal(hoods[0]?.state, 'Karnataka');
});

test('mapNominatimResults maps state, city, and neighbourhood responses cleanly', () => {
  const states = mapNominatimResults(
    [
      {
        place_id: 1,
        addresstype: 'state',
        name: 'Karnataka',
        address: { state: 'Karnataka', country: 'India' },
      },
      {
        place_id: 2,
        addresstype: 'city',
        name: 'Karnataka Nagar',
        address: { city: 'Karnataka Nagar', state: 'Karnataka', country: 'India' },
      },
    ],
    'state',
  );
  assert.equal(states.length, 1);
  assert.equal(states[0]?.label, 'Karnataka');

  const cities = mapNominatimResults(
    [
      {
        place_id: 3,
        addresstype: 'city',
        name: 'Bengaluru',
        address: { city: 'Bengaluru', state: 'Karnataka', country: 'India' },
      },
    ],
    'city',
  );
  assert.equal(cities[0]?.label, 'Bengaluru');
  assert.equal(cities[0]?.state, 'Karnataka');

  const hoods = mapNominatimResults(
    [
      {
        place_id: 4,
        addresstype: 'suburb',
        name: 'KR Puram',
        address: { suburb: 'KR Puram', state_district: 'Bengaluru Urban', state: 'Karnataka', country: 'India' },
      },
    ],
    'neighbourhood',
  );
  assert.equal(hoods[0]?.neighbourhood, 'KR Puram');
  assert.equal(hoods[0]?.city, 'Bengaluru');
  assert.equal(hoods[0]?.state, 'Karnataka');
});
