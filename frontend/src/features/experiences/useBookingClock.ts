import { useEffect, useState } from 'react'

// Update eligibility while a booking or calendar page stays open, without refetching data.
export function useBookingClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 15000)
    window.addEventListener('focus', update)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [])
  return now
}
