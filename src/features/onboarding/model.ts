export const interests = [
  'Cleanup',
  'Planting',
  'Recycling',
  'Gardening',
  'Wildlife',
  'Water conservation',
] as const;
export type Interest = (typeof interests)[number];
export type Details = {
  fullName: string;
  username: string;
  bio: string;
  avatar: string | null;
  state: string;
  city: string;
  neighbourhood: string;
  interests: Interest[];
};
export const blankDetails: Details = {
  fullName: '',
  username: '',
  bio: '',
  avatar: null,
  state: '',
  city: '',
  neighbourhood: '',
  interests: [],
};

export function normaliseCity(city: string): string {
  const cleaned = city.trim().replace(/\s+/g, ' ');
  return ['bangalore', 'bengaluru'].includes(cleaned.toLowerCase()) ? 'Bengaluru' : cleaned;
}

export const steps = ['Your profile', 'Your neighbourhood', 'Your interests'] as const;

export function normaliseDetails(input: Details): Details {
  return {
    ...input,
    fullName: input.fullName.trim(),
    username: input.username.trim().toLowerCase(),
    bio: input.bio.trim(),
    state: input.state.trim(),
    city: normaliseCity(input.city),
    neighbourhood: input.neighbourhood.trim(),
    interests: [...new Set(input.interests)],
  };
}

export function validateStep(input: Details, step: number): string | undefined {
  const draft = normaliseDetails(input);
  if (step === 0) {
    if (draft.fullName.length < 2 || draft.fullName.length > 80)
      return 'Enter a full name of 2 to 80 characters.';
    if (!/^[a-z][a-z0-9_]{2,23}$/.test(draft.username))
      return 'Start your username with a letter. Use 3–24 letters, numbers or underscores.';
    if (draft.bio.length > 160) return 'Keep your bio within 160 characters.';
    if (draft.avatar && draft.avatar.length > 180000) return 'Choose a smaller photo.';
  }
  if (step === 1) {
    for (const [label, value] of [
      ['state', draft.state],
      ['city', draft.city],
      ['neighbourhood', draft.neighbourhood],
    ] as const) {
      if (value.length < 2 || value.length > 64 || !/\p{L}/u.test(value))
        return 'Enter your ' + label + ' name.';
      if (/[#@/\\,\n]|\d{4,}|\b(flat|apt|apartment|house|unit|door|plot)\s*\d/i.test(value))
        return 'Use only area names. Leave out house numbers, addresses and postal codes.';
    }
  }
  if (
    step === 2 &&
    (!draft.interests.length || !draft.interests.every((item) => interests.includes(item)))
  ) {
    return 'Choose at least one environmental interest.';
  }
}
export function toggleInterest(values: Interest[], choice: Interest) {
  return values.includes(choice) ? values.filter((value) => value !== choice) : [...values, choice];
}
