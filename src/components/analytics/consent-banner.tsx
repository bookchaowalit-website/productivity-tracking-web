import { Button } from '@/components/ui/button'
import type { Consent } from '@/lib/browser-analytics'

// PDPA consent for browser analytics (ADR-0005 D-5). Shown only when analytics
// is configured; nothing is sent until "Allow analytics". Both choices have the
// same weight, and the choice can be changed later from "Analytics choices".
export type PanelState = 'hidden' | 'banner' | 'choices'

export function panelState(enabled: boolean, consent: Consent, reopened: boolean): PanelState {
  if (!enabled) return 'hidden'
  return consent === 'unknown' || reopened ? 'banner' : 'choices'
}

// The banner is a slim bar fixed to the bottom of the screen (2026-12-10 UX
// review: in the page flow above the content it pushed the list off the first
// screen on phones). While it shows, the page gets the same space at the
// bottom so it never hides the last item. When reopened from "Analytics
// choices" it takes focus so keyboard users land on the choices.
export function placeBanner(el: HTMLElement | null, reveal: boolean) {
  if (!el) return
  const body = el.ownerDocument.body
  body.style.paddingBottom = `${el.offsetHeight + 16}px`
  if (reveal) el.focus({ preventScroll: true })
  return () => {
    body.style.paddingBottom = ''
  }
}

export function ConsentBanner({
  onAccept,
  onDecline,
  reveal = false,
}: {
  onAccept: () => void
  onDecline: () => void
  reveal?: boolean
}) {
  return (
    <div
      ref={(el) => placeBanner(el, reveal)}
      tabIndex={-1}
      role="region"
      aria-label="Analytics consent"
      className="fixed inset-x-2 bottom-2 z-50 mx-auto flex max-w-2xl flex-col gap-2 rounded-md border border-border bg-background p-2.5 text-[13px] shadow-lg sm:flex-row sm:items-center sm:gap-4 sm:p-3 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p className="leading-snug text-foreground sm:flex-1">
        Count which features you use? Sent to PostHog (EU) only if you allow it. Never your titles, notes,
        searches, names or emails.
      </p>
      <div className="flex flex-row justify-end gap-2">
        <Button variant="outline" size="default" className="min-h-11 flex-1 sm:flex-none" onClick={onDecline}>Decline</Button>
        <Button variant="outline" size="default" className="min-h-11 flex-1 sm:flex-none" onClick={onAccept}>Allow analytics</Button>
      </div>
    </div>
  )
}

// "Analytics choices" sits in the page flow just above the footer (never
// floating over content). It asks the provider to reopen the banner through
// this window event.
export const REOPEN_EVENT = 'trackit:analytics-choices'

export function ConsentChoicesLink({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-2">
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex min-h-11 items-center rounded px-2 font-mono text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Analytics choices
      </button>
    </div>
  )
}
