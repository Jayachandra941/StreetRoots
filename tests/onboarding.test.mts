import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blankDetails,
  normaliseCity,
  normaliseDetails,
  toggleInterest,
  validateStep,
  type Details,
} from '../src/features/onboarding/model.ts';

const valid: Details = {
  ...blankDetails,
  fullName: '  Sam Kumar  ',
  username: 'Green_123',
  state: 'Karnataka',
  city: 'Bengaluru',
  neighbourhood: 'HSR Layout',
  interests: ['Gardening'],
};

test('onboarding validates each step independently with an optional avatar and bio', () => {
  for (const step of [0, 1, 2]) {
    assert.ok(validateStep(blankDetails, step));
    assert.equal(validateStep(valid, step), undefined);
  }
  assert.equal(normaliseDetails(valid).username, 'green_123');
  assert.equal(normaliseDetails(valid).fullName, 'Sam Kumar');
  for (const username of ['xy', 'two words', '_user', '2me', 'x'.repeat(25)]) {
    assert.ok(validateStep({ ...valid, username }, 0));
  }
  assert.ok(validateStep({ ...valid, bio: 'a'.repeat(161) }, 0));
});

test('manual area names can use local scripts and exclude address details', () => {
  assert.equal(validateStep({ ...valid, neighbourhood: 'ಇಂದಿರಾನಗರ' }, 1), undefined);
  for (const neighbourhood of ['', '1234', '#20 Example', 'Flat 45', 'Indiranagar, 560038']) {
    assert.ok(validateStep({ ...valid, neighbourhood }, 1));
  }
});

test('city aliases and whitespace normalize for cross-account discovery', () => {
  assert.equal(normaliseCity('  Bangalore  '), 'Bengaluru');
  assert.equal(normaliseCity('bENGALURU'), 'Bengaluru');
  assert.equal(normaliseCity('Mysuru'), 'Mysuru');
  assert.equal(normaliseCity('  Mysuru   Urban  ').includes('  '), false);
});

test('interests toggle without duplicates and final selection cannot be empty', () => {
  const added = toggleInterest(valid.interests, 'Cleanup');
  assert.deepEqual(added, ['Gardening', 'Cleanup']);
  assert.deepEqual(toggleInterest(added, 'Cleanup'), valid.interests);
  assert.ok(validateStep({ ...valid, interests: [] }, 2));
  assert.deepEqual(normaliseDetails({ ...valid, interests: ['Planting', 'Planting'] }).interests, [
    'Planting',
  ]);
});
