import type { Spread } from '../utils/pagination';

export function resolveNotesTargetPage(
  spread: Spread | null | undefined,
  activePage: number | null,
  currentPage: number | null
): number {
  const visible = spread?.pages ?? [];
  if (activePage !== null && visible.includes(activePage)) {
    return activePage;
  }
  return visible[0] ?? currentPage ?? 0;
}
