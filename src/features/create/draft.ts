import type { Draft } from '../../types/domain';

export const descriptionLimit = 500;

export function newDraft(areaId: string): Draft {
  return { areaId, description: '', category: 'Cleanup' };
}

export function validateDraft(value: Draft): string | undefined {
  if (!value.description.trim()) return 'Describe the work you did before previewing.';
  if (value.description.length > descriptionLimit) return 'Shorten your description to 500 characters.';
  if (value.before && !value.after) return 'Choose an after photo to complete the comparison.';
  if (value.before && value.after && value.before === value.after)
    return 'Choose two different photos for the comparison.';
  return undefined;
}
