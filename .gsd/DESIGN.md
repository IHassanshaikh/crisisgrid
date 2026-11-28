# CrisisGrid — Design (v0.2)

## Principles
- **One clear next action.** The response screen is five numbered steps. The step that needs the user is highlighted, and each step has at most one main button.
- **Plain words, little text.** Short sentences and verbs ("Approve 3 actions", "I've arrived"). Technical details (agents, models, tokens, raw output) sit in a collapsed "How this was worked out" section.
- **Calm and neutral.** Light surfaces, one accent blue (#1d5bb8), thin borders, no gradients or glow. Red, amber and green are used only for status.
- **Honesty on screen.** One "Drill — simulated data" tag in the header. Every AI-written text says whether AI or rules wrote it.

## Accessibility
- WCAG AA contrast or better for all text tokens (ink #15191e, ink-2 #46505c, ink-3 #5f6b78 on white).
- Status is never colour-only: every status has an icon and a word.
- Skip link, landmarks, one h1 per page, labelled forms with inline errors (`aria-invalid`, `aria-describedby`), live regions for results.
- Keyboard: visible 3 px focus ring; tabs support arrow keys; map content is also available as lists and tables.
- "AA" toggle for larger text (saved per browser); respects reduced-motion settings.
- Advisory text carries `lang` and `dir` (RTL for Urdu, Sindhi, Pashto, Shahmukhi Punjabi).
- Field app: 48–56 px touch targets, one big next-step button, GPS button instead of typing coordinates, works offline.

## Screens
- **Sign in**: form plus demo accounts.
- **Response (coordinator/auditor)**: incident list, five-step strip, step cards, map with legend. Separate tabs for Resources and Activity.
- **Field (phone)**: mission list, mission detail with a progress strip, next-step button, check-in form and offline queue.
- **Founder Studio**: district picker, then five result cards (target, partners, budget, pilot, draft email) and a Disclosure card.
