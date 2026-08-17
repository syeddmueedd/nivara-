/**
 * Minimal class-name joiner.
 *
 * Deliberately dependency-free — NIVARA does not pull in `clsx` or
 * `tailwind-merge` for something this small.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
